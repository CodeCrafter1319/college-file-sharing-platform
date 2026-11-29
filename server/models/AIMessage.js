const mongoose = require('mongoose');

const aiMessageSchema = new mongoose.Schema(
    {
        conversationId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'AIConversation',
            required: true,
            index: true,
        },
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
            index: true,
        },
        sender: {
            type: String,
            enum: ['user', 'assistant'],
            required: true,
        },
        message: {
            type: String,
            required: true,
        },
        answerMode: {
            type: String,
            enum: ['document_only', 'document_plus_general'],
            default: 'document_only',
        },
        sourceReferences: [
            {
                pageNumber: { type: Number, default: 1 },
                sectionTitle: { type: String, default: '' },
                excerpt: { type: String, default: '' },
            },
        ],
        tokenUsage: {
            inputTokens: { type: Number, default: 0 },
            outputTokens: { type: Number, default: 0 },
            totalTokens: { type: Number, default: 0 },
        },
        estimatedCostUsd: {
            type: Number,
            default: 0,
        },
    },
    { timestamps: true }
);

aiMessageSchema.index({ conversationId: 1, createdAt: 1 });

module.exports = mongoose.model('AIMessage', aiMessageSchema);
