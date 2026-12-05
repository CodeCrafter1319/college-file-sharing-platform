const mongoose = require('mongoose');

const feedbackSchema = new mongoose.Schema(
  {
    referenceId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    category: {
      type: String,
      enum: ['bug', 'feature', 'general'],
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 5000,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    // Bug-specific fields
    severity: {
      type: String,
      enum: ['Low', 'Medium', 'High', 'Critical', null],
      default: null,
    },
    tryingToDo: {
      type: String,
      trim: true,
      default: '',
      maxlength: 1000,
    },
    reproductionSteps: {
      type: String,
      trim: true,
      default: '',
      maxlength: 3000,
    },
    expectedBehaviour: {
      type: String,
      trim: true,
      default: '',
      maxlength: 1500,
    },
    actualBehaviour: {
      type: String,
      trim: true,
      default: '',
      maxlength: 1500,
    },
    // Feature-specific fields
    featureProblem: {
      type: String,
      trim: true,
      default: '',
      maxlength: 2000,
    },
    featureUseCase: {
      type: String,
      trim: true,
      default: '',
      maxlength: 2000,
    },
    // Safe technical context
    browserInfo: {
      type: String,
      trim: true,
      default: '',
      maxlength: 300,
    },
    operatingSystem: {
      type: String,
      trim: true,
      default: '',
      maxlength: 120,
    },
    screenDimensions: {
      type: String,
      trim: true,
      default: '',
      maxlength: 60,
    },
    currentRoute: {
      type: String,
      trim: true,
      default: '',
      maxlength: 300,
    },
    appVersion: {
      type: String,
      trim: true,
      default: '',
      maxlength: 60,
    },
    // Private R2 screenshot reference (never publicly exposed)
    screenshotReference: {
      type: String,
      default: '',
    },
    screenshotMimeType: {
      type: String,
      default: '',
    },
    screenshotSize: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ['New', 'Under Review', 'In Progress', 'Resolved', 'Rejected'],
      default: 'New',
      index: true,
    },
    emailDeliveryStatus: {
      type: String,
      enum: ['pending', 'sent', 'failed'],
      default: 'pending',
    },
    emailError: {
      type: String,
      default: '',
    },
    emailAttempts: {
      type: Number,
      default: 0,
    },
    dedupeHash: {
      type: String,
      index: true,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Feedback', feedbackSchema);
