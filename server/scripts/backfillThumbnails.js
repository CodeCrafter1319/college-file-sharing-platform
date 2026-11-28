require('dotenv').config();
const mongoose = require('mongoose');
const File = require('../models/File');
const { processJob } = require('../workers/thumbnailWorker');

const BATCH_SIZE = 10;
const CONCURRENCY = 2;

async function runWithConcurrency(items, limit, fn) {
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = items[index++];
      await fn(current);
    }
  });
  await Promise.all(workers);
}

async function backfill() {
  const start = Date.now();
  await mongoose.connect(process.env.MONGO_URI);
  console.log('[Backfill] Connected to MongoDB');

  // Reset any interrupted 'processing' or previously 'failed' records back to 'pending' ONCE before batching
  await File.updateMany(
    {
      $or: [{ thumbnailKey: '' }, { thumbnailKey: { $exists: false } }],
      thumbnailStatus: { $in: [null, 'processing', 'failed'] },
    },
    { $set: { thumbnailStatus: 'pending' } }
  );

  let totalScanned = 0;
  let totalCompleted = 0;
  let totalNotApplicable = 0;
  let totalFailed = 0;

  while (true) {
    const batch = await File.find({
      $or: [{ thumbnailKey: '' }, { thumbnailKey: { $exists: false } }],
      thumbnailStatus: 'pending',
    })
      .select('_id originalName mimeType thumbnailStatus')
      .sort({ _id: 1 })
      .limit(BATCH_SIZE)
      .lean();

    if (batch.length === 0) break;

    await runWithConcurrency(batch, CONCURRENCY, async (item) => {
      totalScanned += 1;
      await processJob({ fileId: item._id, attempt: 2 }); // single pass in backfill
      const updated = await File.findById(item._id).select('thumbnailStatus thumbnailError').lean();
      if (updated?.thumbnailStatus === 'completed') {
        totalCompleted += 1;
        console.log(`  [OK] ${item.originalName}`);
      } else if (updated?.thumbnailStatus === 'not_applicable') {
        totalNotApplicable += 1;
        console.log(`  [SKIP - unsupported format] ${item.originalName}`);
      } else {
        totalFailed += 1;
        console.log(`  [FAIL] ${item.originalName}: ${updated?.thumbnailError || 'unknown error'}`);
      }
    });
  }

  const elapsedSec = ((Date.now() - start) / 1000).toFixed(2);
  console.log(`\n[Backfill Complete] Time: ${elapsedSec}s | Scanned: ${totalScanned} | Completed: ${totalCompleted} | Skipped: ${totalNotApplicable} | Failed: ${totalFailed}`);
  await mongoose.disconnect();
  process.exit(0);
}

backfill().catch((err) => {
  console.error('[Backfill Error]', err);
  process.exit(1);
});
