const mongoose = require('mongoose');

const documentAnalysisSchema = new mongoose.Schema(
    {
        analysisKey: {
            type: String,
            required: true,
            unique: true,
            index: true,
        },
        fileId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'File',
            required: true,
            index: true,
        },
        groupId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Group',
            required: true,
            index: true,
        },
        fileVersion: {
            type: String,
            required: true,
        },
        provider: {
            type: String,
            required: true,
            default: 'gemini',
        },
        model: {
            type: String,
            required: true,
        },
        promptVersion: {
            type: String,
            required: true,
            default: 'v1',
        },
        status: {
            type: String,
            enum: ['queued', 'extracting', 'analyzing', 'completed', 'failed'],
            default: 'queued',
            index: true,
        },
        extractedTextKey: {
            type: String,
            default: null,
        },
        totalPages: {
            type: Number,
            default: 0,
        },
        chunkCount: {
            type: Number,
            default: 0,
        },
        ocrUsed: {
            type: Boolean,
            default: false,
        },
        analysis: {
            type: mongoose.Schema.Types.Mixed,
            default: null,
        },
        tokenUsage: {
            inputTokens: { type: Number, default: 0 },
            outputTokens: { type: Number, default: 0 },
            totalTokens: { type: Number, default: 0 },
        },
        estimatedCostUsd: {
            type: Number,
            default: 0,
        },
        errorMessage: {
            type: String,
            default: null,
        },
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            default: null,
        },
        completedAt: {
            type: Date,
            default: null,
        },
    },
    { timestamps: true }
);

module.exports = mongoose.model('DocumentAnalysis', documentAnalysisSchema);
