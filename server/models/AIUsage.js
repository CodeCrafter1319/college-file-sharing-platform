const mongoose = require('mongoose');

const aiUsageSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },
        dateKey: {
            type: String,
            required: true,
        },
        requestCount: {
            type: Number,
            default: 0,
        },
        analysisRequests: {
            type: Number,
            default: 0,
        },
        chatRequests: {
            type: Number,
            default: 0,
        },
        inputTokens: {
            type: Number,
            default: 0,
        },
        outputTokens: {
            type: Number,
            default: 0,
        },
        totalTokens: {
            type: Number,
            default: 0,
        },
        estimatedCostUsd: {
            type: Number,
            default: 0,
        },
    },
    { timestamps: true }
);

aiUsageSchema.index({ userId: 1, dateKey: 1 }, { unique: true });

module.exports = mongoose.model('AIUsage', aiUsageSchema);
