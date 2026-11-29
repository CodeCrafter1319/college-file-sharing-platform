require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const crypto = require('crypto');

const File = require('../models/File');
const DocumentAnalysis = require('../models/DocumentAnalysis');
const DocumentChunk = require('../models/DocumentChunk');
const AnalysisJob = require('../models/AnalysisJob');
const { getObjectBufferFromR2, uploadToR2 } = require('../services/storageService');
const { getAIProvider } = require('../services/aiProvider');
const { extractDocument, chunkDocumentPages } = require('../services/documentExtractor');
const { assertAIEnabled, checkLimitsOnly, recordTokenUsage } = require('../services/aiUsageService');

const WORKER_ID = `ai-worker-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;
const MAX_CONCURRENCY = Math.max(1, parseInt(process.env.AI_WORKER_CONCURRENCY || '2', 10));
const POLL_INTERVAL_MS = 4000;

let activeCount = 0;
let isShuttingDown = false;
let pollTimer = null;

function isTransientError(err) {
    const msg = String(err?.message || '').toLowerCase();
    const status = err?.status || err?.code;
    return (
        status === 429 ||
        status === 503 ||
        status === 502 ||
        status === 504 ||
        msg.includes('503') ||
        msg.includes('429') ||
        msg.includes('unavailable') ||
        msg.includes('rate limit') ||
        msg.includes('timeout') ||
        msg.includes('econnreset')
    );
}

async function processJob(job) {
    try {
        const [file, analysis] = await Promise.all([
            File.findById(job.fileId),
            DocumentAnalysis.findById(job.analysisId),
        ]);

        if (!file || !analysis) {
            throw new Error('File or DocumentAnalysis record not found');
        }

        await DocumentAnalysis.updateOne(
            { _id: analysis._id },
            { $set: { status: 'extracting', errorMessage: null } }
        );

        const provider = getAIProvider(analysis.provider || 'gemini');

        // 1. Download file once from R2
        const fileBuffer = await getObjectBufferFromR2(file.storageKey, 100 * 1024 * 1024);

        // 2. Extract text & structure (with OCR fallback for scanned PDFs)
        const extracted = await extractDocument(fileBuffer, file.originalName, file.mimeType, provider);

        // 3. Chunk for RAG retrieval
        const chunks = chunkDocumentPages(extracted.pages);

        // 4. Store full extracted JSON in R2 (never store large payloads in MongoDB)
        const extractedTextKey = `ai-extracted/${file._id}/${analysis._id}.json`;
        const payloadBuffer = Buffer.from(
            JSON.stringify({
                fileId: String(file._id),
                fileName: file.originalName,
                totalPages: extracted.totalPages,
                ocrUsed: extracted.ocrUsed,
                pages: extracted.pages,
            }),
            'utf8'
        );
        await uploadToR2(payloadBuffer, extractedTextKey, 'application/json');

        // 5. Persist searchable chunks in MongoDB
        await DocumentChunk.deleteMany({ analysisId: analysis._id });
        if (chunks.length > 0) {
            await DocumentChunk.insertMany(
                chunks.map((c) => ({
                    analysisId: analysis._id,
                    fileId: file._id,
                    chunkIndex: c.chunkIndex,
                    pageNumber: c.pageNumber,
                    sectionTitle: c.sectionTitle,
                    content: c.content,
                })),
                { ordered: false }
            );
        }

        // 6. Move to AI analysis phase
        await Promise.all([
            AnalysisJob.updateOne(
                { _id: job._id },
                { $set: { status: 'analyzing', progressStage: 'Generating AI study analysis' } }
            ),
            DocumentAnalysis.updateOne(
                { _id: analysis._id },
                {
                    $set: {
                        status: 'analyzing',
                        extractedTextKey,
                        totalPages: extracted.totalPages,
                        chunkCount: chunks.length,
                        ocrUsed: extracted.ocrUsed,
                    },
                }
            ),
        ]);

        // Enforce kill switch & global/user token limits before calling external AI
        assertAIEnabled();
        await checkLimitsOnly(job.requestedBy);

        // 7. Call AI provider for structured analysis
        const aiResult = await provider.generateStructuredAnalysis({
            fileName: file.originalName,
            extractedText: extracted.fullText,
            totalPages: extracted.totalPages,
            model: analysis.model,
        });

        await recordTokenUsage(job.requestedBy, aiResult.usage);

        // 8. Save completed shared analysis
        const completedAt = new Date();
        await Promise.all([
            DocumentAnalysis.updateOne(
                { _id: analysis._id },
                {
                    $set: {
                        status: 'completed',
                        analysis: aiResult.analysis,
                        tokenUsage: {
                            inputTokens: aiResult.usage?.inputTokens || 0,
                            outputTokens: aiResult.usage?.outputTokens || 0,
                            totalTokens: aiResult.usage?.totalTokens || 0,
                        },
                        estimatedCostUsd: aiResult.usage?.estimatedCostUsd || 0,
                        errorMessage: null,
                        completedAt,
                    },
                }
            ),
            AnalysisJob.updateOne(
                { _id: job._id },
                {
                    $set: {
                        status: 'completed',
                        progressStage: 'Analysis ready',
                        completedAt,
                        error: null,
                    },
                }
            ),
        ]);

        console.log(`[AI Worker] Completed analysis for ${file.originalName} (${chunks.length} chunks)`);
    } catch (err) {
        const message = err?.message || 'Document analysis failed';
        console.error(`[AI Worker] Job ${job._id} error:`, message);

        const canRetry = job.attempts < (job.maxAttempts || 3) && isTransientError(err);
        if (canRetry) {
            const isRateLimit = err?.statusCode === 429 || err?.status === 429 || message.includes('429') || message.toLowerCase().includes('rate limit');
            const backoffMs = isRateLimit ? 30_000 * job.attempts : 5_000 * job.attempts;
            await Promise.all([
                AnalysisJob.updateOne(
                    { _id: job._id },
                    {
                        $set: {
                            status: 'queued',
                            nextRunAt: new Date(Date.now() + backoffMs),
                            progressStage: isRateLimit
                                ? 'Rate limit reached — queued for automatic retry'
                                : 'Retrying after transient AI/network error',
                            error: message,
                        },
                    }
                ),
                DocumentAnalysis.updateOne(
                    { _id: job.analysisId },
                    { $set: { status: 'queued', errorMessage: null } }
                ),
            ]);
        } else {
            await Promise.all([
                AnalysisJob.updateOne(
                    { _id: job._id },
                    {
                        $set: {
                            status: 'failed',
                            progressStage: 'Analysis failed',
                            error: message,
                            completedAt: new Date(),
                        },
                    }
                ),
                DocumentAnalysis.updateOne(
                    { _id: job.analysisId },
                    {
                        $set: {
                            status: 'failed',
                            errorMessage: message,
                        },
                    }
                ),
            ]);
        }
    }
}

async function claimNextJob() {
    const now = new Date();
    return AnalysisJob.findOneAndUpdate(
        {
            status: 'queued',
            $or: [{ nextRunAt: null }, { nextRunAt: { $lte: now } }],
        },
        {
            $set: {
                status: 'extracting',
                progressStage: 'Downloading & extracting document text',
                workerId: WORKER_ID,
                startedAt: now,
                nextRunAt: null,
                error: null,
            },
            $inc: { attempts: 1 },
        },
        { sort: { createdAt: 1 }, new: true }
    );
}

async function pumpQueue() {
    if (isShuttingDown) return;
    while (activeCount < MAX_CONCURRENCY && !isShuttingDown) {
        const job = await claimNextJob();
        if (!job) break;

        activeCount += 1;
        processJob(job)
            .catch((err) => console.error('[AI Worker] Unhandled job error:', err))
            .finally(() => {
                activeCount = Math.max(0, activeCount - 1);
                if (!isShuttingDown) {
                    setImmediate(() => pumpQueue().catch(() => {}));
                }
            });
    }
}

async function recoverStaleJobs() {
    const staleThreshold = new Date(Date.now() - 2 * 60 * 1000);
    const res = await AnalysisJob.updateMany(
        {
            status: { $in: ['extracting', 'analyzing'] },
            startedAt: { $lt: staleThreshold },
        },
        {
            $set: {
                status: 'queued',
                progressStage: 'Recovered after worker restart',
                workerId: null,
            },
        }
    );
    if (res.modifiedCount > 0) {
        console.log(`[AI Worker] Recovered ${res.modifiedCount} stale analysis job(s)`);
    }
}

async function start() {
    await mongoose.connect(process.env.MONGO_URI);
    console.log(`[AI Worker] Connected to MongoDB (${WORKER_ID}, concurrency=${MAX_CONCURRENCY})`);

    await recoverStaleJobs();
    await pumpQueue();

    pollTimer = setInterval(() => {
        pumpQueue().catch((err) => console.error('[AI Worker] Poll error:', err.message));
    }, POLL_INTERVAL_MS);

    process.on('message', (msg) => {
        if (msg && msg.type === 'wakeup') {
            pumpQueue().catch((err) => console.error('[AI Worker] Wakeup error:', err.message));
        }
    });

    const shutdown = async () => {
        if (isShuttingDown) return;
        isShuttingDown = true;
        if (pollTimer) clearInterval(pollTimer);
        await mongoose.disconnect().catch(() => {});
        process.exit(0);
    };

    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
}

start().catch((err) => {
    console.error('[AI Worker] Startup failed:', err);
    process.exit(1);
});
