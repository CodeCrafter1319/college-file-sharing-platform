const mongoose = require('mongoose');

const globalAiUsageSchema = new mongoose.Schema(
    {
        dateKey: {
            type: String,
            required: true,
            unique: true,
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

module.exports = mongoose.model('GlobalAIUsage', globalAiUsageSchema);
