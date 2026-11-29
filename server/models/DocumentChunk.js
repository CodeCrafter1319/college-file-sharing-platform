const mongoose = require('mongoose');

const documentChunkSchema = new mongoose.Schema(
    {
        analysisId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'DocumentAnalysis',
            required: true,
            index: true,
        },
        fileId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'File',
            required: true,
            index: true,
        },
        chunkIndex: {
            type: Number,
            required: true,
        },
        pageNumber: {
            type: Number,
            default: 1,
        },
        sectionTitle: {
            type: String,
            default: '',
        },
        content: {
            type: String,
            required: true,
        },
    },
    { timestamps: true }
);

documentChunkSchema.index({ analysisId: 1, chunkIndex: 1 }, { unique: true });
documentChunkSchema.index({ content: 'text', sectionTitle: 'text' });

module.exports = mongoose.model('DocumentChunk', documentChunkSchema);
