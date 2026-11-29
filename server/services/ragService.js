const DocumentChunk = require('../models/DocumentChunk');

function extractPageNumbersFromQuery(query = '') {
    const pages = new Set();
    const regex = /\b(?:page|pg|p\.|slide)\s*(\d+)\b/gi;
    let match;
    while ((match = regex.exec(query)) !== null) {
        const num = parseInt(match[1], 10);
        if (Number.isFinite(num) && num > 0) {
            pages.add(num);
        }
    }
    return [...pages];
}

function extractChapterHints(query = '') {
    const hints = [];
    const regex = /\b(?:chapter|unit|module|section)\s+([a-z0-9]+)\b/gi;
    let match;
    while ((match = regex.exec(query)) !== null) {
        hints.push(match[0]);
    }
    return hints;
}

async function retrieveRelevantChunks(analysisId, query, limit = 6) {
    if (!analysisId) return [];

    const collected = new Map();
    const addChunk = (chunk) => {
        if (!chunk) return;
        const key = String(chunk.chunkIndex);
        if (!collected.has(key)) {
            collected.set(key, chunk);
        }
    };

    // 1. Direct page / slide reference lookup
    const referencedPages = extractPageNumbersFromQuery(query);
    if (referencedPages.length > 0) {
        const pageChunks = await DocumentChunk.find({
            analysisId,
            pageNumber: { $in: referencedPages },
        })
            .sort({ chunkIndex: 1 })
            .limit(limit)
            .lean();
        pageChunks.forEach(addChunk);
    }

    // 2. Direct chapter / unit / section title hint lookup
    const chapterHints = extractChapterHints(query);
    if (chapterHints.length > 0 && collected.size < limit) {
        const pattern = chapterHints.map((h) => h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
        const chapterChunks = await DocumentChunk.find({
            analysisId,
            $or: [
                { sectionTitle: { $regex: pattern, $options: 'i' } },
                { content: { $regex: pattern, $options: 'i' } },
            ],
        })
            .sort({ chunkIndex: 1 })
            .limit(limit)
            .lean();
        chapterChunks.forEach(addChunk);
    }

    // 3. MongoDB full-text search
    if (collected.size < limit && query && query.trim().length > 2) {
        try {
            const textChunks = await DocumentChunk.find(
                { analysisId, $text: { $search: query } },
                { score: { $meta: 'textScore' } }
            )
                .sort({ score: { $meta: 'textScore' } })
                .limit(limit)
                .lean();
            textChunks.forEach(addChunk);
        } catch {
            // Ignore text search syntax edge cases
        }
    }

    // 4. Fallback to representative chunks across the document if still short
    if (collected.size < Math.min(3, limit)) {
        const fallbackChunks = await DocumentChunk.find({ analysisId })
            .sort({ chunkIndex: 1 })
            .limit(limit)
            .lean();
        fallbackChunks.forEach(addChunk);
    }

    return [...collected.values()].slice(0, limit);
}

module.exports = {
    retrieveRelevantChunks,
};
