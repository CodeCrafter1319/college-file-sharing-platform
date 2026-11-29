const mongoose = require('mongoose');

const analysisJobSchema = new mongoose.Schema(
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
        },
        analysisId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'DocumentAnalysis',
            required: true,
        },
        requestedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },
        status: {
            type: String,
            enum: ['queued', 'extracting', 'analyzing', 'completed', 'failed'],
            default: 'queued',
            index: true,
        },
        progressStage: {
            type: String,
            default: 'Queued for analysis',
        },
        attempts: {
            type: Number,
            default: 0,
        },
        maxAttempts: {
            type: Number,
            default: 3,
        },
        workerId: {
            type: String,
            default: null,
        },
        startedAt: {
            type: Date,
            default: null,
        },
        nextRunAt: {
            type: Date,
            default: null,
        },
        completedAt: {
            type: Date,
            default: null,
        },
        error: {
            type: String,
            default: null,
        },
    },
    { timestamps: true }
);

module.exports = mongoose.model('AnalysisJob', analysisJobSchema);
