const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Name is required'],
    trim: true,
    minlength: [2, 'Name must be at least 2 characters'],
    maxlength: [60, 'Name cannot exceed 60 characters'],
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    trim: true,
    match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address'],
  },
  password: {
    type: String,
    required: [
      function () {
        return this.authProvider !== 'google';
      },
      'Password is required',
    ],
    select: false, // Security: Never return password hash in queries by default
  },
  googleId: {
    type: String,
    unique: true,
    sparse: true,
    default: undefined,
  },
  authProvider: {
    type: String,
    enum: ['local', 'google'],
    default: 'local',
  },
  avatar: {
    type: String,
    default: '',
  },
  avatarKey: {
    type: String,
    default: '',
  },
  rollNumber: {
    type: String,
    trim: true,
    default: '',
  },
  rollNo: {
    type: String,
    trim: true,
    default: '',
  },
  department: {
    type: String,
    trim: true,
    default: '',
  },
  semester: {
    type: String,
    trim: true,
    default: '',
  },
  division: {
    type: String,
    trim: true,
    default: '',
  },
  batch: {
    type: String,
    trim: true,
    default: '',
  },
  role: {
    type: String,
    enum: ['user', 'admin'],
    default: 'user',
  },
  isVerified: {
    type: Boolean,
    default: false,
  },
  isActive: {
    type: Boolean,
    default: true,
  },
  tokenVersion: {
    type: Number,
    default: 0,
  },
  notificationPreferences: {
    newFileUploaded: { type: Boolean, default: true },
    groupAnnouncements: { type: Boolean, default: true },
    addedToGroup: { type: Boolean, default: true },
    emailNotifications: { type: Boolean, default: false },
  },
  lastLogin: {
    type: Date,
  },
}, {
  timestamps: true,
});

module.exports = mongoose.model('User', userSchema);
