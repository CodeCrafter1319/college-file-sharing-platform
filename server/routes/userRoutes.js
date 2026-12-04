const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const validator = require('validator');
const sharp = require('sharp');
const User = require('../models/User');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const File = require('../models/File');
const Activity = require('../models/Activity');
const Otp = require('../models/Otp');
const { requireAuth } = require('../middleware/auth');
const { otpLimiter } = require('../config/security');
const { sendOtpEmail } = require('../services/emailService');
const {
  upload,
  uploadThumbnailToR2,
  getThumbnailPresignedUrl,
  getObjectBufferFromR2,
  deleteFromR2,
} = require('../services/storageService');

const JWT_SECRET = process.env.JWT_SECRET || 'dev_jwt_secret_must_change_in_production_32chars!';
const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_AVATAR_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const validatePasswordStrength = (password) => {
  if (!password || typeof password !== 'string' || password.length < 8) return false;
  return /[a-z]/.test(password) && /[A-Z]/.test(password) && /[0-9]/.test(password);
};

const signUserToken = (user) =>
  jwt.sign(
    {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      avatar: user.avatar || '',
      isVerified: user.isVerified,
      tokenVersion: user.tokenVersion || 0,
    },
    JWT_SECRET,
    { expiresIn: '30d' }
  );

const formatAccountUser = async (user) => {
  const avatarUrl = user.avatarKey
    ? await getThumbnailPresignedUrl(user.avatarKey).catch(() => user.avatar || '')
    : user.avatar || '';
  return {
    id: user._id.toString(),
    _id: user._id.toString(),
    name: user.name,
    email: user.email,
    avatar: avatarUrl,
    role: user.role,
    isVerified: user.isVerified,
    isActive: user.isActive !== false,
    googleLinked: Boolean(user.googleId),
    authProvider: user.authProvider || 'local',
    notificationPreferences: user.notificationPreferences || {
      newFileUploaded: true,
      groupAnnouncements: true,
      addedToGroup: true,
      emailNotifications: false,
    },
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
};

// Helper to format file size
const formatFileSize = (bytes) => {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

// ==============================================================
// ACCOUNT MANAGEMENT ROUTES (/api/users/account/*)
// Placed BEFORE /:id to prevent Express param collision
// ==============================================================

// 1. Upload & compress profile picture to R2
router.post('/account/avatar', requireAuth, upload.single('avatar'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'Please select an image file to upload' });
    }
    if (!ALLOWED_AVATAR_MIMES.has((req.file.mimetype || '').toLowerCase())) {
      return res.status(400).json({ message: 'Only JPG, PNG, WebP, or GIF images are allowed' });
    }
    if (req.file.size > MAX_AVATAR_BYTES) {
      return res.status(400).json({ message: 'Profile picture must be 5 MB or smaller' });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    // Compress & resize to 256x256 WebP
    let webpBuffer;
    try {
      webpBuffer = await sharp(req.file.buffer, { limitInputPixels: 25_000_000 })
        .rotate()
        .resize(256, 256, { fit: 'cover' })
        .webp({ quality: 84 })
        .toBuffer();
    } catch {
      return res.status(400).json({
        message: 'Invalid or corrupted image file. Please select a valid JPG, PNG, WebP, or GIF image.',
      });
    }

    const newKey = `avatars/${user._id}-${Date.now()}.webp`;
    await uploadThumbnailToR2(webpBuffer, newKey);

    // Clean up previous avatar from R2
    if (user.avatarKey) {
      deleteFromR2(user.avatarKey).catch(() => {});
    }

    user.avatarKey = newKey;
    user.avatar = await getThumbnailPresignedUrl(newKey);
    await user.save();

    res.json({
      message: 'Profile picture updated',
      user: await formatAccountUser(user),
    });
  } catch (error) {
    console.error('Upload avatar error:', error);
    res.status(500).json({ message: error.message || 'Failed to upload profile picture' });
  }
});

// 2. Remove profile picture
router.delete('/account/avatar', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    if (user.avatarKey) {
      await deleteFromR2(user.avatarKey).catch(() => {});
    }
    user.avatarKey = '';
    user.avatar = '';
    await user.save();

    res.json({
      message: 'Profile picture removed',
      user: await formatAccountUser(user),
    });
  } catch (error) {
    console.error('Remove avatar error:', error);
    res.status(500).json({ message: 'Failed to remove profile picture' });
  }
});

// 2b. Authenticated raw avatar stream fallback (for IndexedDB Blob caching when R2 CORS blocks JS fetch)
router.get('/avatar/:targetUserId', requireAuth, async (req, res) => {
  try {
    const targetUser = await User.findById(req.params.targetUserId).select('avatarKey avatar').lean();
    if (!targetUser || !targetUser.avatarKey) {
      return res.status(404).json({ message: 'Avatar not found' });
    }
    const buffer = await getObjectBufferFromR2(targetUser.avatarKey, 512 * 1024);
    if (!buffer) {
      return res.status(404).json({ message: 'Avatar object missing' });
    }
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.send(buffer);
  } catch (error) {
    console.error('Raw avatar error:', error);
    return res.status(500).json({ message: 'Failed to load avatar' });
  }
});

// 3. Request Email Change (Reuses existing OTP system)
router.post('/account/change-email/request', requireAuth, otpLimiter, async (req, res) => {
  try {
    const { newEmail } = req.body;
    if (!newEmail || typeof newEmail !== 'string' || !validator.isEmail(newEmail.trim())) {
      return res.status(400).json({ message: 'Please enter a valid email address' });
    }

    const normalizedNewEmail = newEmail.toLowerCase().trim();
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    if (user.email === normalizedNewEmail) {
      return res.status(400).json({ message: 'New email must be different from your current email' });
    }

    const existing = await User.findOne({ email: normalizedNewEmail }).lean();
    if (existing) {
      return res.status(400).json({ message: 'This email address is already registered to another account' });
    }

    const otp = crypto.randomInt(100000, 999999).toString();
    await Otp.deleteMany({ email: normalizedNewEmail, purpose: 'email_change' });
    await Otp.create({
      email: normalizedNewEmail,
      otp,
      purpose: 'email_change',
    });

    await sendOtpEmail(normalizedNewEmail, otp);

    res.json({
      message: `A 6-digit verification code has been sent to ${normalizedNewEmail}.`,
      email: normalizedNewEmail,
    });
  } catch (error) {
    console.error('Change email request error:', error);
    res.status(500).json({ message: 'Failed to send verification code' });
  }
});

// 4. Verify Email Change OTP & Update Email
router.post('/account/change-email/verify', requireAuth, otpLimiter, async (req, res) => {
  try {
    const { newEmail, otp } = req.body;
    if (!newEmail || !otp) {
      return res.status(400).json({ message: 'New email and verification code are required' });
    }

    const normalizedNewEmail = newEmail.toLowerCase().trim();
    const enteredOtp = String(otp).trim();

    const otpRecord = await Otp.findOne({
      email: normalizedNewEmail,
      otp: enteredOtp,
      purpose: 'email_change',
    });

    if (!otpRecord) {
      return res.status(400).json({ message: 'Invalid or expired verification code' });
    }

    const existing = await User.findOne({ email: normalizedNewEmail, _id: { $ne: req.user.id } }).lean();
    if (existing) {
      return res.status(400).json({ message: 'This email address is already in use' });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    user.email = normalizedNewEmail;
    user.isVerified = true;
    await user.save();

    await Otp.deleteMany({ email: normalizedNewEmail, purpose: 'email_change' });

    const token = signUserToken(user);
    res.json({
      message: 'Email address updated and verified successfully',
      token,
      user: await formatAccountUser(user),
    });
  } catch (error) {
    console.error('Verify email change error:', error);
    res.status(500).json({ message: 'Failed to verify new email address' });
  }
});

// 5. Change Password (verifies current password + hashes new password with bcrypt)
router.put('/account/password', requireAuth, async (req, res) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body;
    if (!currentPassword || !newPassword || !confirmPassword) {
      return res.status(400).json({ message: 'All password fields are required' });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ message: 'New password and confirmation do not match' });
    }
    if (!validatePasswordStrength(newPassword)) {
      return res.status(400).json({
        message: 'New password must be at least 8 characters with uppercase, lowercase, and a number',
      });
    }

    const user = await User.findById(req.user.id).select('+password');
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (!user.password) {
      return res.status(400).json({ message: 'No local password is set for this account' });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Current password is incorrect' });
    }

    user.password = await bcrypt.hash(newPassword, 12);
    await user.save();

    res.json({ message: 'Password updated successfully' });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ message: 'Failed to update password' });
  }
});

// 6. Logout From All Devices (increments tokenVersion)
router.post('/account/logout-all', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    res.json({ message: 'Signed out from all devices successfully' });
  } catch (error) {
    console.error('Logout all error:', error);
    res.status(500).json({ message: 'Failed to invalidate active sessions' });
  }
});

// 7. Update Notification Preferences
router.put('/account/notifications', requireAuth, async (req, res) => {
  try {
    const { newFileUploaded, groupAnnouncements, addedToGroup, emailNotifications } = req.body;
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    user.notificationPreferences = {
      newFileUploaded: Boolean(newFileUploaded),
      groupAnnouncements: Boolean(groupAnnouncements),
      addedToGroup: Boolean(addedToGroup),
      emailNotifications: Boolean(emailNotifications),
    };
    await user.save();

    res.json({
      message: 'Notification preferences saved',
      user: await formatAccountUser(user),
    });
  } catch (error) {
    console.error('Update notifications error:', error);
    res.status(500).json({ message: 'Failed to update notification preferences' });
  }
});

// 8. Safe Delete Account (preserves shared group content & transfers ownership)
router.delete('/account', requireAuth, async (req, res) => {
  try {
    const { password } = req.body || {};
    if (!password) {
      return res.status(400).json({ message: 'Password confirmation is required to delete your account' });
    }

    const user = await User.findById(req.user.id).select('+password');
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (!user.password) {
      return res.status(400).json({ message: 'Password confirmation is unavailable for this account.' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Incorrect password. Account deletion cancelled.' });
    }

    // Handle groups owned by this user safely
    const ownedGroups = await Group.find({ createdBy: user._id });
    for (const group of ownedGroups) {
      const otherMembers = await GroupMember.find({
        groupId: group._id,
        userId: { $ne: user._id },
      }).sort({ role: 1, joinedAt: 1 }); // 'admin' sorts before 'member'

      if (otherMembers.length > 0) {
        // Transfer ownership to next admin or earliest member, preserving all shared files
        const successor = otherMembers[0];
        group.createdBy = successor.userId;
        await group.save();
        if (successor.role !== 'admin') {
          successor.role = 'admin';
          await successor.save();
        }
      } else {
        // Sole member: clean up this personal group and its R2 files
        const groupFiles = await File.find({ groupId: group._id }).lean();
        for (const gf of groupFiles) {
          if (gf.storageKey) await deleteFromR2(gf.storageKey).catch(() => {});
          if (gf.thumbnailKey) await deleteFromR2(gf.thumbnailKey).catch(() => {});
        }
        await File.deleteMany({ groupId: group._id });
        await Activity.deleteMany({ groupId: group._id });
        await GroupMember.deleteMany({ groupId: group._id });
        await Group.deleteOne({ _id: group._id });
      }
    }

    // Remove user's remaining group memberships (preserving shared files uploaded to other groups)
    await GroupMember.deleteMany({ userId: user._id });
    await Otp.deleteMany({ email: user.email });

    if (user.avatarKey) {
      await deleteFromR2(user.avatarKey).catch(() => {});
    }

    await User.deleteOne({ _id: user._id });

    res.json({ success: true, message: 'Your account has been permanently deleted.' });
  } catch (error) {
    console.error('Delete account error:', error);
    res.status(500).json({ message: 'Failed to delete account' });
  }
});

// GET /api/users/:id - User profile and their files within common groups only
router.get('/:id', requireAuth, async (req, res) => {
  try {
    const targetUserId = req.params.id;
    const targetUser = await User.findById(targetUserId).select('name email avatar createdAt').lean();

    if (!targetUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Find groups of caller
    const callerMemberships = await GroupMember.find({ userId: req.user.id });
    const callerGroupIds = callerMemberships.map((m) => m.groupId.toString());

    // Find groups of target user
    const targetMemberships = await GroupMember.find({ userId: targetUserId });
    const targetGroupIds = targetMemberships.map((m) => m.groupId.toString());

    // Calculate common groups
    const commonGroupIds = targetGroupIds.filter((id) => callerGroupIds.includes(id));

    // If viewing someone with whom you share no groups (and not viewing self)
    const isSelf = req.user.id === targetUserId;
    if (!isSelf && commonGroupIds.length === 0) {
      return res.status(403).json({
        message: 'You can only view profiles and uploads of members within your common groups',
      });
    }

    // Fetch common group details
    const commonGroups = await Group.find({ _id: { $in: commonGroupIds } })
      .select('name description inviteCode')
      .lean();

    // Query files uploaded by target user ONLY in common groups
    const files = await File.find({
      uploadedBy: targetUserId,
      groupId: { $in: commonGroupIds },
    })
      .populate('groupId', 'name inviteCode')
      .sort({ createdAt: -1 })
      .lean();

    const formattedFiles = files.map((f) => {
      const callerGroupMembership = callerMemberships.find(
        (m) => m.groupId.toString() === f.groupId?._id?.toString()
      );
      const isCallerAdmin = callerGroupMembership?.role === 'admin';

      return {
        ...f,
        id: f._id,
        size: formatFileSize(f.fileSize),
        canDelete: isSelf || isCallerAdmin,
      };
    });

    res.json({
      user: {
        ...targetUser,
        id: targetUser._id,
      },
      commonGroups,
      files: formattedFiles,
      isSelf,
    });
  } catch (error) {
    console.error('Fetch user profile error:', error);
    res.status(500).json({ message: error.message || 'Failed to fetch user profile' });
  }
});

module.exports = router;
