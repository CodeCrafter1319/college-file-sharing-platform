const path = require('path');
const { fork } = require('child_process');

let workerProcess = null;
let restartTimer = null;
let shuttingDown = false;

function startAIWorker() {
    if (workerProcess || shuttingDown) return workerProcess;

    const workerPath = path.join(__dirname, '..', 'workers', 'aiAnalysisWorker.js');
    workerProcess = fork(workerPath, [], {
        env: process.env,
        stdio: 'inherit',
    });

    workerProcess.on('exit', (code, signal) => {
        console.warn(`[AI Queue] Worker exited (code=${code}, signal=${signal})`);
        workerProcess = null;
        if (!shuttingDown) {
            clearTimeout(restartTimer);
            restartTimer = setTimeout(() => {
                startAIWorker();
            }, 3000);
        }
    });

    workerProcess.on('error', (err) => {
        console.error('[AI Queue] Worker process error:', err.message);
    });

    return workerProcess;
}

function notifyAIWorker() {
    if (!workerProcess) {
        startAIWorker();
    }
    if (workerProcess && workerProcess.connected) {
        try {
            workerProcess.send({ type: 'wakeup' });
        } catch {
            // Worker will pick up on next poll
        }
    }
}

function stopAIWorker() {
    shuttingDown = true;
    clearTimeout(restartTimer);
    if (workerProcess) {
        workerProcess.kill('SIGTERM');
        workerProcess = null;
    }
}

module.exports = {
    startAIWorker,
    notifyAIWorker,
    stopAIWorker,
};
