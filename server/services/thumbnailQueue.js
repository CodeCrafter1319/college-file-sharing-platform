const path = require('path');
const { fork } = require('child_process');

let workerProcess = null;

function getWorker() {
  if (workerProcess && workerProcess.connected) {
    return workerProcess;
  }

  const workerPath = path.join(__dirname, '..', 'workers', 'thumbnailWorker.js');
  workerProcess = fork(workerPath, [], {
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
  });

  workerProcess.on('exit', (code) => {
    if (code !== 0) {
      console.warn(`[ThumbnailQueue] Worker exited with code ${code}. Will respawn on next job.`);
    }
    workerProcess = null;
  });

  workerProcess.on('error', (err) => {
    console.error('[ThumbnailQueue] Worker error:', err.message);
    workerProcess = null;
  });

  return workerProcess;
}

/**
 * Enqueue a background thumbnail job asynchronously without blocking Express.
 */
function enqueueThumbnailJob(fileId) {
  if (!fileId) return;
  try {
    const worker = getWorker();
    worker.send({ type: 'enqueue', fileId: String(fileId) });
  } catch (err) {
    console.error('[ThumbnailQueue] Failed to enqueue job:', err.message);
  }
}

module.exports = { enqueueThumbnailJob };
