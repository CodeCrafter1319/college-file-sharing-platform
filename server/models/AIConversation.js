const mongoose = require('mongoose');

const aiConversationSchema = new mongoose.Schema(
    {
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
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
            index: true,
        },
        title: {
            type: String,
            required: true,
            trim: true,
            default: 'New Study Chat',
        },
        answerMode: {
            type: String,
            enum: ['document_only', 'document_plus_general'],
            default: 'document_only',
        },
        rollingSummary: {
            type: String,
            default: '',
        },
        summarizedUpToCount: {
            type: Number,
            default: 0,
        },
        messageCount: {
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
        lastMessageAt: {
            type: Date,
            default: Date.now,
        },
    },
    { timestamps: true }
);

aiConversationSchema.index({ fileId: 1, userId: 1, lastMessageAt: -1 });

module.exports = mongoose.model('AIConversation', aiConversationSchema);
