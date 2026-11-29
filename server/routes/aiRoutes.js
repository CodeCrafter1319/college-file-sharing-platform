const express = require('express');
const mongoose = require('mongoose');
const { requireAuth } = require('../middleware/auth');

const File = require('../models/File');
const GroupMember = require('../models/GroupMember');
const DocumentAnalysis = require('../models/DocumentAnalysis');
const AnalysisJob = require('../models/AnalysisJob');
const AIConversation = require('../models/AIConversation');
const AIMessage = require('../models/AIMessage');

const { getAIProvider } = require('../services/aiProvider');
const { isSupportedAIFile } = require('../services/documentExtractor');
const { retrieveRelevantChunks } = require('../services/ragService');
const { notifyAIWorker } = require('../services/aiQueue');
const {
    assertAIEnabled,
    checkAndReserveUsage,
    recordTokenUsage,
    getUserUsageSummary,
} = require('../services/aiUsageService');

const router = express.Router();
router.use(requireAuth);

const PROMPT_VERSION = 'v1';
const MAX_CHAT_CONCURRENCY = Math.max(1, parseInt(process.env.AI_CHAT_CONCURRENCY || '6', 10));

class Semaphore {
    constructor(max) {
        this.max = max;
        this.current = 0;
        this.queue = [];
    }
    acquire() {
        if (this.current < this.max) {
            this.current += 1;
            return Promise.resolve();
        }
        return new Promise((resolve) => this.queue.push(resolve));
    }
    release() {
        this.current = Math.max(0, this.current - 1);
        if (this.queue.length > 0 && this.current < this.max) {
            this.current += 1;
            const next = this.queue.shift();
            next();
        }
    }
}

const chatSemaphore = new Semaphore(MAX_CHAT_CONCURRENCY);

function getAnalysisIdentity(file) {
    const provider = getAIProvider();
    const providerName = provider.providerName;
    const modelName = provider.defaultModel;
    const fileVersion = `${file.storageKey}:${file.fileSize}`;
    const analysisKey = `${file._id}:${fileVersion}:${providerName}:${modelName}:${PROMPT_VERSION}`;
    return { provider, providerName, modelName, fileVersion, analysisKey };
}

async function getFileAndVerifyAccess(fileId, user) {
    if (!mongoose.Types.ObjectId.isValid(fileId)) {
        const err = new Error('Invalid file ID');
        err.status = 400;
        throw err;
    }

    const file = await File.findById(fileId).populate('groupId', 'name');
    if (!file) {
        const err = new Error('File not found');
        err.status = 404;
        throw err;
    }

    const groupId = file.groupId?._id || file.groupId;
    if (user.role !== 'admin') {
        const isMember = await GroupMember.exists({ userId: user.id, groupId });
        if (!isMember) {
            const err = new Error('You do not have permission to access this file');
            err.status = 403;
            throw err;
        }
    }

    return {
        file,
        groupId,
        groupName: file.groupId?.name || 'Group',
    };
}

function formatFileMeta(file, groupName) {
    return {
        _id: file._id,
        originalName: file.originalName,
        fileSize: file.fileSize,
        mimeType: file.mimeType,
        groupId: file.groupId?._id || file.groupId,
        groupName,
        createdAt: file.createdAt,
    };
}

// GET /api/ai/usage
router.get('/usage', async (req, res) => {
    try {
        const summary = await getUserUsageSummary(req.user.id);
        return res.json(summary);
    } catch (err) {
        return res.status(err.status || 500).json({ message: err.message || 'Failed to fetch AI usage' });
    }
});

// POST /api/ai/analyze/:fileId
router.post('/analyze/:fileId', async (req, res) => {
    try {
        const { file, groupId, groupName } = await getFileAndVerifyAccess(req.params.fileId, req.user);

        if (!isSupportedAIFile(file.originalName, file.mimeType)) {
            return res.status(400).json({ message: 'This file format is not supported for AI analysis.' });
        }

        const { providerName, modelName, fileVersion, analysisKey } = getAnalysisIdentity(file);
        const existingAnalysis = await DocumentAnalysis.findOne({ analysisKey });

        if (existingAnalysis && existingAnalysis.status === 'completed') {
            return res.status(200).json({
                cached: true,
                status: 'completed',
                progressStage: 'Analysis ready',
                provider: providerName,
                model: modelName,
                file: formatFileMeta(file, groupName),
                analysis: existingAnalysis.analysis,
                totalPages: existingAnalysis.totalPages,
                chunkCount: existingAnalysis.chunkCount,
                ocrUsed: existingAnalysis.ocrUsed,
                completedAt: existingAnalysis.completedAt,
            });
        }

        const wantRetry = Boolean(req.body?.retry);

        if (existingAnalysis && existingAnalysis.status === 'failed' && wantRetry) {
            assertAIEnabled();
            await checkAndReserveUsage(req.user.id, 'analysis');
            await Promise.all([
                DocumentAnalysis.updateOne(
                    { _id: existingAnalysis._id },
                    { $set: { status: 'queued', errorMessage: null } }
                ),
                AnalysisJob.findOneAndUpdate(
                    { analysisKey },
                    {
                        $set: {
                            status: 'queued',
                            progressStage: 'Queued for retry',
                            attempts: 0,
                            nextRunAt: null,
                            error: null,
                            completedAt: null,
                        },
                    },
                    { upsert: true, new: true }
                ),
            ]);
            notifyAIWorker();
            return res.status(202).json({
                cached: false,
                status: 'queued',
                progressStage: 'Queued for retry',
                provider: providerName,
                model: modelName,
                file: formatFileMeta(file, groupName),
            });
        }

        if (existingAnalysis) {
            const existingJob = await AnalysisJob.findOne({ analysisKey }).lean();
            return res.status(existingAnalysis.status === 'failed' ? 200 : 202).json({
                cached: false,
                status: existingAnalysis.status,
                progressStage: existingJob?.progressStage || 'Processing document',
                errorMessage: existingAnalysis.errorMessage || existingJob?.error || null,
                jobId: existingJob?._id || null,
                provider: providerName,
                model: modelName,
                file: formatFileMeta(file, groupName),
            });
        }

        assertAIEnabled();
        await checkAndReserveUsage(req.user.id, 'analysis');

        let analysisDoc;
        try {
            analysisDoc = await DocumentAnalysis.findOneAndUpdate(
                { analysisKey },
                {
                    $setOnInsert: {
                        analysisKey,
                        fileId: file._id,
                        groupId,
                        fileVersion,
                        provider: providerName,
                        model: modelName,
                        promptVersion: PROMPT_VERSION,
                        status: 'queued',
                        createdBy: req.user.id,
                    },
                },
                { upsert: true, new: true }
            );
        } catch (err) {
            if (err?.code === 11000) {
                analysisDoc = await DocumentAnalysis.findOne({ analysisKey });
            } else {
                throw err;
            }
        }

        let jobDoc;
        try {
            jobDoc = await AnalysisJob.findOneAndUpdate(
                { analysisKey },
                {
                    $setOnInsert: {
                        analysisKey,
                        fileId: file._id,
                        groupId,
                        analysisId: analysisDoc._id,
                        requestedBy: req.user.id,
                        status: 'queued',
                        progressStage: 'Queued for analysis',
                    },
                },
                { upsert: true, new: true }
            );
        } catch (err) {
            if (err?.code === 11000) {
                jobDoc = await AnalysisJob.findOne({ analysisKey });
            } else {
                throw err;
            }
        }

        notifyAIWorker();

        return res.status(202).json({
            cached: false,
            status: jobDoc?.status || 'queued',
            progressStage: jobDoc?.progressStage || 'Queued for analysis',
            jobId: jobDoc?._id || null,
            provider: providerName,
            model: modelName,
            file: formatFileMeta(file, groupName),
        });
    } catch (err) {
        const status = err.status || 500;
        return res.status(status).json({ message: err.message || 'Failed to start AI analysis' });
    }
});

// GET /api/ai/analysis/:fileId/status
router.get('/analysis/:fileId/status', async (req, res) => {
    try {
        const { file, groupName } = await getFileAndVerifyAccess(req.params.fileId, req.user);
        const { providerName, modelName, analysisKey } = getAnalysisIdentity(file);

        const [analysisDoc, jobDoc] = await Promise.all([
            DocumentAnalysis.findOne({ analysisKey }).lean(),
            AnalysisJob.findOne({ analysisKey }).lean(),
        ]);

        return res.json({
            file: formatFileMeta(file, groupName),
            provider: providerName,
            model: modelName,
            status: analysisDoc?.status || 'not_started',
            progressStage: jobDoc?.progressStage || (analysisDoc?.status === 'completed' ? 'Analysis ready' : 'Not started'),
            errorMessage: analysisDoc?.errorMessage || jobDoc?.error || null,
            analysis: analysisDoc?.status === 'completed' ? analysisDoc.analysis : null,
            totalPages: analysisDoc?.totalPages || 0,
            chunkCount: analysisDoc?.chunkCount || 0,
            ocrUsed: Boolean(analysisDoc?.ocrUsed),
            completedAt: analysisDoc?.completedAt || null,
        });
    } catch (err) {
        return res.status(err.status || 500).json({ message: err.message || 'Failed to check analysis status' });
    }
});

// GET /api/ai/conversations?fileId=...
router.get('/conversations', async (req, res) => {
    try {
        const { fileId } = req.query;
        if (!fileId) {
            return res.status(400).json({ message: 'fileId query parameter is required' });
        }
        await getFileAndVerifyAccess(fileId, req.user);

        const conversations = await AIConversation.find({
            fileId,
            userId: req.user.id,
        })
            .sort({ lastMessageAt: -1 })
            .lean();

        return res.json({ conversations });
    } catch (err) {
        return res.status(err.status || 500).json({ message: err.message || 'Failed to load conversations' });
    }
});

// POST /api/ai/conversations
router.post('/conversations', async (req, res) => {
    try {
        const { fileId, title, answerMode } = req.body || {};
        if (!fileId) {
            return res.status(400).json({ message: 'fileId is required' });
        }
        const { file, groupId } = await getFileAndVerifyAccess(fileId, req.user);

        const conversation = await AIConversation.create({
            fileId: file._id,
            groupId,
            userId: req.user.id,
            title: (title || 'New Study Chat').trim().slice(0, 100),
            answerMode: answerMode === 'document_plus_general' ? 'document_plus_general' : 'document_only',
        });

        return res.status(201).json({ conversation });
    } catch (err) {
        return res.status(err.status || 500).json({ message: err.message || 'Failed to create conversation' });
    }
});

// PATCH /api/ai/conversations/:conversationId
router.patch('/conversations/:conversationId', async (req, res) => {
    try {
        const { conversationId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(conversationId)) {
            return res.status(400).json({ message: 'Invalid conversation ID' });
        }

        const conversation = await AIConversation.findById(conversationId);
        if (!conversation) {
            return res.status(404).json({ message: 'Conversation not found' });
        }
        if (String(conversation.userId) !== String(req.user.id)) {
            return res.status(403).json({ message: 'Forbidden: you do not own this conversation' });
        }

        if (typeof req.body?.title === 'string' && req.body.title.trim()) {
            conversation.title = req.body.title.trim().slice(0, 100);
        }
        if (req.body?.answerMode === 'document_only' || req.body?.answerMode === 'document_plus_general') {
            conversation.answerMode = req.body.answerMode;
        }
        await conversation.save();

        return res.json({ conversation });
    } catch (err) {
        return res.status(err.status || 500).json({ message: err.message || 'Failed to update conversation' });
    }
});

// DELETE /api/ai/conversations/:conversationId
router.delete('/conversations/:conversationId', async (req, res) => {
    try {
        const { conversationId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(conversationId)) {
            return res.status(400).json({ message: 'Invalid conversation ID' });
        }

        const conversation = await AIConversation.findById(conversationId);
        if (!conversation) {
            return res.status(404).json({ message: 'Conversation not found' });
        }
        if (String(conversation.userId) !== String(req.user.id)) {
            return res.status(403).json({ message: 'Forbidden: you do not own this conversation' });
        }

        await Promise.all([
            AIMessage.deleteMany({ conversationId: conversation._id }),
            AIConversation.deleteOne({ _id: conversation._id }),
        ]);

        return res.json({ message: 'Conversation deleted' });
    } catch (err) {
        return res.status(err.status || 500).json({ message: err.message || 'Failed to delete conversation' });
    }
});

// GET /api/ai/conversations/:conversationId/messages
router.get('/conversations/:conversationId/messages', async (req, res) => {
    try {
        const { conversationId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(conversationId)) {
            return res.status(400).json({ message: 'Invalid conversation ID' });
        }

        const conversation = await AIConversation.findById(conversationId).lean();
        if (!conversation) {
            return res.status(404).json({ message: 'Conversation not found' });
        }
        if (String(conversation.userId) !== String(req.user.id)) {
            return res.status(403).json({ message: 'Forbidden: you do not own this conversation' });
        }

        const messages = await AIMessage.find({ conversationId }).sort({ createdAt: 1 }).lean();
        return res.json({ conversation, messages });
    } catch (err) {
        return res.status(err.status || 500).json({ message: err.message || 'Failed to load messages' });
    }
});

// POST /api/ai/conversations/:conversationId/messages (SSE Streaming)
router.post('/conversations/:conversationId/messages', async (req, res) => {
    let semaphoreAcquired = false;

    try {
        const { conversationId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(conversationId)) {
            return res.status(400).json({ message: 'Invalid conversation ID' });
        }

        const userText = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
        if (!userText) {
            return res.status(400).json({ message: 'Message cannot be empty' });
        }

        const conversation = await AIConversation.findById(conversationId);
        if (!conversation) {
            return res.status(404).json({ message: 'Conversation not found' });
        }
        if (String(conversation.userId) !== String(req.user.id)) {
            return res.status(403).json({ message: 'Forbidden: you do not own this conversation' });
        }

        const { file } = await getFileAndVerifyAccess(conversation.fileId, req.user);
        const { provider, modelName, analysisKey } = getAnalysisIdentity(file);

        const analysisDoc = await DocumentAnalysis.findOne({ analysisKey }).lean();
        if (!analysisDoc || analysisDoc.status !== 'completed') {
            return res.status(409).json({
                message: 'Document analysis is not complete yet. Please wait for the analysis to finish.',
            });
        }

        assertAIEnabled();
        await checkAndReserveUsage(req.user.id, 'chat');

        const activeMode =
            req.body?.answerMode === 'document_plus_general' || req.body?.answerMode === 'document_only'
                ? req.body.answerMode
                : conversation.answerMode;

        if (activeMode !== conversation.answerMode) {
            conversation.answerMode = activeMode;
        }

        // Save user message immediately
        const userMessage = await AIMessage.create({
            conversationId: conversation._id,
            userId: req.user.id,
            sender: 'user',
            message: userText,
            answerMode: activeMode,
        });

        if (conversation.title === 'New Study Chat' && conversation.messageCount === 0) {
            conversation.title = userText.slice(0, 60) + (userText.length > 60 ? '...' : '');
        }

        // Retrieve relevant document chunks + recent conversation history
        const [relevantChunks, recentMessages] = await Promise.all([
            retrieveRelevantChunks(analysisDoc._id, userText, 6),
            AIMessage.find({ conversationId: conversation._id, _id: { $ne: userMessage._id } })
                .sort({ createdAt: -1 })
                .limit(8)
                .lean(),
        ]);

        const orderedHistory = recentMessages.reverse();
        const sourceReferences = [];
        const seenPages = new Set();
        for (const chunk of relevantChunks) {
            const key = `${chunk.pageNumber}:${chunk.sectionTitle}`;
            if (!seenPages.has(key)) {
                seenPages.add(key);
                sourceReferences.push({
                    pageNumber: chunk.pageNumber || 1,
                    sectionTitle: chunk.sectionTitle || '',
                    excerpt: chunk.content.slice(0, 140),
                });
            }
        }

        const contextBlock = relevantChunks
            .map(
                (c) =>
                    `[Page ${c.pageNumber}${c.sectionTitle ? ` | ${c.sectionTitle}` : ''}]\n${c.content}`
            )
            .join('\n\n---\n\n');

        const overviewSummary = analysisDoc.analysis?.overview?.summary || '';
        const modeInstruction =
            activeMode === 'document_only'
                ? `STRICT DOCUMENT-ONLY MODE:
- Answer ONLY using the provided document excerpts and document summary below.
- Cite page/section references like [Page X] whenever possible.
- If the answer is not present in the document excerpts, explicitly state: "This is not covered in the uploaded document." Do NOT invent facts.`
                : `DOCUMENT + GENERAL KNOWLEDGE MODE:
- Base your answer primarily on the uploaded document excerpts and cite [Page X] where applicable.
- You may supplement with general academic knowledge to clarify concepts or give extra examples, clearly distinguishing what comes from the document vs. general background knowledge.`;

        const systemInstruction = `You are FileShare AI, a clear, accurate academic study assistant helping a student study "${file.originalName}".
${modeInstruction}
${overviewSummary ? `\nDOCUMENT SUMMARY:\n${overviewSummary}` : ''}
${conversation.rollingSummary ? `\nEARLIER CONVERSATION SUMMARY:\n${conversation.rollingSummary}` : ''}

RELEVANT DOCUMENT EXCERPTS:
${contextBlock}

Format answers cleanly in GitHub-flavored Markdown (headings, bullet points, tables, and code blocks when appropriate).`;

        const contents = [
            ...orderedHistory.map((m) => ({
                role: m.sender === 'assistant' ? 'model' : 'user',
                parts: [{ text: m.message }],
            })),
            {
                role: 'user',
                parts: [{ text: userText }],
            },
        ];

        // Start SSE stream
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.flushHeaders?.();

        const sendEvent = (event, data) => {
            if (!res.writableEnded) {
                res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
            }
        };

        await chatSemaphore.acquire();
        semaphoreAcquired = true;

        const result = await provider.streamChatResponse({
            systemInstruction,
            contents,
            model: modelName,
            onChunk: (chunkText) => {
                sendEvent('chunk', { text: chunkText });
            },
        });

        chatSemaphore.release();
        semaphoreAcquired = false;

        const assistantText = result.fullText?.trim() || 'I could not generate a response. Please try again.';
        const assistantMessage = await AIMessage.create({
            conversationId: conversation._id,
            userId: req.user.id,
            sender: 'assistant',
            message: assistantText,
            answerMode: activeMode,
            sourceReferences,
            tokenUsage: result.usage || {},
            estimatedCostUsd: result.usage?.estimatedCostUsd || 0,
        });

        conversation.messageCount += 2;
        conversation.totalTokens += result.usage?.totalTokens || 0;
        conversation.estimatedCostUsd += result.usage?.estimatedCostUsd || 0;
        conversation.lastMessageAt = new Date();
        await conversation.save();

        await recordTokenUsage(req.user.id, result.usage);

        sendEvent('done', {
            userMessage,
            assistantMessage,
            conversation: {
                _id: conversation._id,
                title: conversation.title,
                answerMode: conversation.answerMode,
                messageCount: conversation.messageCount,
                lastMessageAt: conversation.lastMessageAt,
            },
        });
        res.end();

        // Background rolling summary update for long conversations
        if (conversation.messageCount - conversation.summarizedUpToCount >= 12) {
            setImmediate(async () => {
                try {
                    const msgsToSummarize = await AIMessage.find({ conversationId: conversation._id })
                        .sort({ createdAt: 1 })
                        .skip(conversation.summarizedUpToCount)
                        .limit(10)
                        .lean();
                    if (msgsToSummarize.length > 0) {
                        const sumRes = await provider.summarizeConversation({
                            existingSummary: conversation.rollingSummary,
                            messagesToSummarize: msgsToSummarize,
                            model: modelName,
                        });
                        if (sumRes?.summary) {
                            await AIConversation.updateOne(
                                { _id: conversation._id },
                                {
                                    $set: {
                                        rollingSummary: sumRes.summary,
                                        summarizedUpToCount: conversation.summarizedUpToCount + msgsToSummarize.length,
                                    },
                                }
                            );
                        }
                    }
                } catch {
                    // Non-critical background summary
                }
            });
        }
    } catch (err) {
        if (semaphoreAcquired) {
            chatSemaphore.release();
        }
        const message = err.message || 'Failed to generate AI response';
        if (res.headersSent) {
            if (!res.writableEnded) {
                res.write(`event: error\ndata: ${JSON.stringify({ message })}\n\n`);
                res.end();
            }
        } else {
            res.status(err.status || 500).json({ message });
        }
    }
});

module.exports = router;
