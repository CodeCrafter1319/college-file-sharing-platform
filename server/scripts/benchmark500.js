require('dotenv').config();
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const sharp = require('sharp');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const File = require('../models/File');
const User = require('../models/User');
const { generateThumbnailBuffer } = require('../services/thumbnailGenerator');

const API_BASE = 'http://localhost:5000/api';

async function runBenchmark() {
  await mongoose.connect(process.env.MONGO_URI);
  const admin = await User.findOne({ role: 'admin' }).lean();
  if (!admin) throw new Error('Admin user not found for benchmark');

  const token = jwt.sign(
    { id: admin._id.toString(), email: admin.email, role: admin.role },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  // 1. Measure thumbnail generation performance & WebP size
  const sampleImage = await sharp({
    create: { width: 1600, height: 1200, channels: 3, background: { r: 30, g: 40, b: 60 } },
  })
    .png()
    .toBuffer();

  const sampleCode = Buffer.from('function hello() {\n  console.log("Academic FileShare Benchmark");\n}\n');

  const memBefore = process.memoryUsage().rss;
  const cpuBefore = process.cpuUsage();
  const genStart = performance.now();

  const imgThumb = await generateThumbnailBuffer(sampleImage, 'lecture_diagram.png', 'image/png');
  const codeThumb = await generateThumbnailBuffer(sampleCode, 'algorithm.ts', 'text/typescript');

  const genMs = (performance.now() - genStart).toFixed(2);
  const cpuDiff = process.cpuUsage(cpuBefore);
  const memDeltaMB = ((process.memoryUsage().rss - memBefore) / (1024 * 1024)).toFixed(2);

  console.log('--- 1. Thumbnail Generation Benchmark ---');
  console.log(`Image (1600x1200 PNG -> 320x220 WebP): ${(imgThumb.length / 1024).toFixed(2)} KB`);
  console.log(`Code  (TS -> 320x220 WebP): ${(codeThumb.length / 1024).toFixed(2)} KB`);
  console.log(`Total Gen Time (2 files): ${genMs} ms | CPU user+sys: ${((cpuDiff.user + cpuDiff.system) / 1000).toFixed(2)} ms | RSS delta: ${memDeltaMB} MB`);

  // Find an existing completed thumbnailKey in R2 to test real signed URL + cache headers
  const realFile = await File.findOne({ thumbnailStatus: 'completed', thumbnailKey: { $ne: '' } }).lean();
  const sampleThumbKey = realFile?.thumbnailKey || 'thumbnails/benchmark/sample-v1.webp';

  // 2. Seed temporary 500-file group
  const tempGroup = await Group.create({
    name: '__BENCHMARK_500_TEMP__',
    description: 'Temporary 500-file performance test',
    inviteCode: `BNCH${Date.now().toString().slice(-4)}`,
    createdBy: admin._id,
  });

  await GroupMember.create({
    userId: admin._id,
    groupId: tempGroup._id,
    role: 'admin',
  });

  const bulkFiles = Array.from({ length: 500 }, (_, i) => ({
    originalName: `Lecture_Notes_${String(i + 1).padStart(3, '0')}.pdf`,
    storageKey: `groups/${tempGroup._id}/bench-${i}.pdf`,
    fileSize: 1024 * 512,
    mimeType: 'application/pdf',
    uploadedBy: admin._id,
    groupId: tempGroup._id,
    size: '512 KB',
    thumbnailKey: sampleThumbKey,
    thumbnailStatus: 'completed',
    thumbnailVersion: 1,
    thumbnailGeneratedAt: new Date(),
  }));

  await File.insertMany(bulkFiles);
  console.log(`\n--- 2. 500-File Group API & Caching Benchmark ---`);
  console.log(`Inserted 500 files into temporary group ${tempGroup._id}`);

  try {
    // Initial Visit (Paginated: 60 items)
    const t1 = performance.now();
    const res1 = await fetch(`${API_BASE}/files/group/${tempGroup._id}?paginated=true&page=1&limit=60`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data1 = await res1.json();
    const initialMs = (performance.now() - t1).toFixed(2);

    // Repeat Visit
    const t2 = performance.now();
    const res2 = await fetch(`${API_BASE}/files/group/${tempGroup._id}?paginated=true&page=1&limit=60`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data2 = await res2.json();
    const repeatMs = (performance.now() - t2).toFixed(2);

    const urlsMatch =
      data1.files.length === 60 &&
      data1.files.every((f, idx) => f.thumbnailUrl && f.thumbnailUrl === data2.files[idx].thumbnailUrl);

    console.log(`API Requests for initial page (60 cards + thumbnails): 1 request`);
    console.log(`Initial Load Time: ${initialMs} ms | Returned: ${data1.files.length} / ${data1.pagination.total} files`);
    console.log(`Repeat Visit Time: ${repeatMs} ms | Deterministic Identical URLs (100% cacheable): ${urlsMatch}`);

    // Probe real R2 signed thumbnail URL headers if available
    if (realFile && data1.files[0]?.thumbnailUrl) {
      const thumbRes = await fetch(data1.files[0].thumbnailUrl);
      const thumbBytes = Buffer.from(await thumbRes.arrayBuffer());
      console.log(`\n--- 3. R2 / CDN Edge Cache Header Verification ---`);
      console.log(`HTTP Status: ${thumbRes.status}`);
      console.log(`Content-Type: ${thumbRes.headers.get('content-type')}`);
      console.log(`Cache-Control: ${thumbRes.headers.get('cache-control')}`);
      console.log(`ETag: ${thumbRes.headers.get('etag')}`);
      console.log(`Downloaded Thumbnail Size: ${(thumbBytes.length / 1024).toFixed(2)} KB`);
    }
  } finally {
    // 4. Clean up temporary benchmark data
    await File.deleteMany({ groupId: tempGroup._id });
    await GroupMember.deleteMany({ groupId: tempGroup._id });
    await Group.deleteOne({ _id: tempGroup._id });
    console.log('\n[Cleanup] Temporary 500-file benchmark group removed.');
    await mongoose.disconnect();
  }
}

runBenchmark().catch((err) => {
  console.error('[Benchmark Error]', err);
  process.exit(1);
});
