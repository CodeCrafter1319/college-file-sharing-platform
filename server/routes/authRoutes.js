const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const validator = require('validator');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const User = require('../models/User');
const Otp = require('../models/Otp');
const { requireAuth } = require('../middleware/auth');
const { authLimiter, otpLimiter } = require('../config/security');
const { sendOtpEmail } = require('../services/emailService');
const { getThumbnailPresignedUrl } = require('../services/storageService');
const { verifyGoogleIdToken } = require('../services/googleAuthService');

const JWT_SECRET = process.env.JWT_SECRET || 'dev_jwt_secret_must_change_in_production_32chars!';

// Helper: Generate JWT token
const generateToken = (user) => {
  return jwt.sign(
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
    { expiresIn: '90d' }
  );
};

// Helper: Secure 6-digit OTP generator
const generateOtpCode = () => {
  return crypto.randomInt(100000, 999999).toString();
};

// Helper: Password strength validator (Requirement 16)
const validatePasswordStrength = (password) => {
  if (!password || typeof password !== 'string') return false;
  if (password.length < 8) return false;
  // Must contain at least one lowercase, one uppercase, and one digit
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /[0-9]/.test(password);
  return hasLower && hasUpper && hasDigit;
};

// ==============================================================
// 1. REGISTER USER WITH EMAIL VERIFICATION (Requirements 4, 6, 16)
// ==============================================================
router.post('/register', authLimiter, async (req, res) => {
  try {
    const {
      name,
      fullName,
      email,
      password,
      avatar,
      rollNumber,
      rollNo,
      department,
      semester,
      division,
      batch,
    } = req.body;

    const rawName = String(name || fullName || '').trim();
    const actualRoll = String(rollNumber || rollNo || '').trim();
    const actualDept = String(department || '').trim();
    const actualSem = String(semester || '').trim();
    const actualDiv = String(division || '').trim();
    const actualBatch = String(batch || '').trim();

    // Form sanitization and validation
    if (!rawName || rawName.length < 2) {
      return res.status(400).json({ message: 'Full name is required (minimum 2 characters)' });
    }

    if (!email || typeof email !== 'string' || !validator.isEmail(email.trim())) {
      return res.status(400).json({ message: 'A valid email address is required' });
    }

    if (!validatePasswordStrength(password)) {
      return res.status(400).json({
        message: 'Password must be at least 8 characters long and contain at least one uppercase letter, one lowercase letter, and one number',
      });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const sanitizedName = rawName.slice(0, 60);

    // Check if user already exists
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      if (existingUser.isVerified) {
        return res.status(400).json({ message: 'An account with this email already exists. Please sign in.' });
      }
      // If user registered earlier but didn't verify, update their details and re-send OTP
      const hashedPassword = await bcrypt.hash(password, 12);
      existingUser.name = sanitizedName;
      existingUser.password = hashedPassword;
      if (avatar) existingUser.avatar = String(avatar).trim();
      if (actualRoll) {
        existingUser.rollNumber = actualRoll;
        existingUser.rollNo = actualRoll;
      }
      if (actualDept) existingUser.department = actualDept;
      if (actualSem) existingUser.semester = actualSem;
      if (actualDiv) existingUser.division = actualDiv;
      if (actualBatch) existingUser.batch = actualBatch;
      await existingUser.save();
    } else {
      // Hash password with 12 rounds (Requirement 16)
      const hashedPassword = await bcrypt.hash(password, 12);

      await User.create({
        name: sanitizedName,
        email: normalizedEmail,
        password: hashedPassword,
        avatar: avatar ? String(avatar).trim() : '',
        role: 'user', // Strict: User cannot elevate their own role
        isVerified: false,
        rollNumber: actualRoll,
        rollNo: actualRoll,
        department: actualDept,
        semester: actualSem,
        division: actualDiv,
        batch: actualBatch,
      });
    }

    // Generate and send 6-digit verification code
    const otp = generateOtpCode();
    await Otp.deleteMany({ email: normalizedEmail, purpose: 'registration' });
    await Otp.create({
      email: normalizedEmail,
      otp,
      purpose: 'registration',
    });

    await sendOtpEmail(normalizedEmail, otp);

    res.status(201).json({
      message: `A 6-digit verification code has been sent to ${normalizedEmail}.`,
      email: normalizedEmail,
      requiresVerification: true,
      // For smooth local testing without SMTP configured, include dev code
      devOtp: process.env.NODE_ENV !== 'production' ? otp : undefined,
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ message: 'Server error during registration. Please try again.' });
  }
});

// ==============================================================
// 2. VERIFY REGISTRATION OTP (Requirement 4)
// ==============================================================
router.post('/verify-registration', otpLimiter, async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return res.status(400).json({ message: 'Email and verification code are required' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const enteredOtp = String(otp).trim();

    const otpRecord = await Otp.findOne({
      email: normalizedEmail,
      otp: enteredOtp,
      purpose: 'registration',
    });

    if (!otpRecord) {
      return res.status(400).json({ message: 'Invalid or expired verification code. Please request a new code.' });
    }

    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(404).json({ message: 'User record not found. Please register again.' });
    }

    user.isVerified = true;
    user.lastLogin = new Date();
    await user.save();

    // Clean up OTP record
    await Otp.deleteMany({ email: normalizedEmail, purpose: 'registration' });

    const token = generateToken(user);

    res.json({
      message: 'Account verified successfully!',
      token,
      user: {
        id: user._id.toString(),
        _id: user._id.toString(),
        name: user.name,
        email: user.email,
        avatar: user.avatar,
        role: user.role,
        isVerified: user.isVerified,
        createdAt: user.createdAt,
        rollNumber: user.rollNumber || user.rollNo || '',
        rollNo: user.rollNo || user.rollNumber || '',
        department: user.department || '',
        semester: user.semester || '',
        division: user.division || '',
        batch: user.batch || '',
      },
    });
  } catch (error) {
    console.error('Verify registration error:', error);
    res.status(500).json({ message: 'Server error during verification. Please try again.' });
  }
});

// ==============================================================
// 3. RESEND OTP (Requirement 4 & 8)
// ==============================================================
router.post('/resend-otp', otpLimiter, async (req, res) => {
  try {
    const { email, purpose = 'registration' } = req.body;

    if (!email || !validator.isEmail(email.trim())) {
      return res.status(400).json({ message: 'A valid email address is required' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      return res.status(404).json({ message: 'No account found with this email' });
    }

    const otp = generateOtpCode();
    await Otp.deleteMany({ email: normalizedEmail, purpose });
    await Otp.create({
      email: normalizedEmail,
      otp,
      purpose,
    });

    await sendOtpEmail(normalizedEmail, otp);

    res.json({
      message: `A new 6-digit verification code has been sent to ${normalizedEmail}.`,
      email: normalizedEmail,
      devOtp: process.env.NODE_ENV !== 'production' ? otp : undefined,
    });
  } catch (error) {
    console.error('Resend OTP error:', error);
    res.status(500).json({ message: 'Failed to resend verification code' });
  }
});

// ==============================================================
// 4. USER SIGN IN (Requirement 4, 8, 16)
// ==============================================================
router.post('/login', authLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Explicitly select password hash for verification (not exposed by default)
    const user = await User.findOne({ email: normalizedEmail }).select('+password');

    // Generic error message to prevent account enumeration
    if (!user) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    if (user.isActive === false) {
      return res.status(403).json({ message: 'This account has been deactivated. Please contact support.' });
    }

    if (!user.password) {
      return res.status(401).json({ message: 'This account uses Sign in with Google. Please continue with Google.' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    // If account has not completed email verification yet
    if (user.isVerified === false) {
      const otp = generateOtpCode();
      await Otp.deleteMany({ email: normalizedEmail, purpose: 'registration' });
      await Otp.create({
        email: normalizedEmail,
        otp,
        purpose: 'registration',
      });
      await sendOtpEmail(normalizedEmail, otp);

      return res.status(403).json({
        requiresVerification: true,
        email: user.email,
        message: 'Please verify your email address to sign in. A new verification code has been sent.',
        devOtp: process.env.NODE_ENV !== 'production' ? otp : undefined,
      });
    }

    user.lastLogin = new Date();
    await user.save();

    const token = generateToken(user);
    const avatarUrl = user.avatarKey
      ? await getThumbnailPresignedUrl(user.avatarKey).catch(() => user.avatar)
      : user.avatar || '';

    res.json({
      message: 'Signed in successfully',
      token,
      user: {
        id: user._id.toString(),
        _id: user._id.toString(),
        name: user.name,
        email: user.email,
        avatar: avatarUrl,
        role: user.role,
        isVerified: user.isVerified,
        createdAt: user.createdAt,
        rollNumber: user.rollNumber || user.rollNo || '',
        rollNo: user.rollNo || user.rollNumber || '',
        department: user.department || '',
        semester: user.semester || '',
        division: user.division || '',
        batch: user.batch || '',
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Server error during sign in. Please try again.' });
  }
});

// ==============================================================
// 5. FORGOT PASSWORD (OTP Request)
// ==============================================================
router.post('/forgot-password', otpLimiter, async (req, res) => {
  try {
    const { email } = req.body;

    if (!email || !validator.isEmail(email.trim())) {
      return res.status(400).json({ message: 'Please provide a valid email address' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });

    // For security, always respond with a generic success message to prevent user enumeration
    if (user && user.isActive !== false) {
      const otp = generateOtpCode();
      await Otp.deleteMany({ email: normalizedEmail, purpose: 'password_reset' });
      await Otp.create({
        email: normalizedEmail,
        otp,
        purpose: 'password_reset',
      });
      await sendOtpEmail(normalizedEmail, otp);

      return res.json({
        message: `If an account exists for ${normalizedEmail}, a password reset code has been sent.`,
        email: normalizedEmail,
        devOtp: process.env.NODE_ENV !== 'production' ? otp : undefined,
      });
    }

    res.json({
      message: `If an account exists for ${normalizedEmail}, a password reset code has been sent.`,
      email: normalizedEmail,
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ message: 'Failed to process password reset request' });
  }
});

// ==============================================================
// 6. RESET PASSWORD WITH OTP
// ==============================================================
router.post('/reset-password', authLimiter, async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;

    if (!email || !otp || !newPassword) {
      return res.status(400).json({ message: 'Email, verification code, and new password are required' });
    }

    if (!validatePasswordStrength(newPassword)) {
      return res.status(400).json({
        message: 'New password must be at least 8 characters long and contain an uppercase letter, lowercase letter, and number',
      });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const enteredOtp = String(otp).trim();

    const otpRecord = await Otp.findOne({
      email: normalizedEmail,
      otp: enteredOtp,
      purpose: 'password_reset',
    });

    if (!otpRecord) {
      return res.status(400).json({ message: 'Invalid or expired password reset code' });
    }

    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    user.password = await bcrypt.hash(newPassword, 12);
    user.isVerified = true;
    await user.save();

    await Otp.deleteMany({ email: normalizedEmail, purpose: 'password_reset' });

    res.json({ message: 'Password has been reset successfully. You can now sign in with your new password.' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ message: 'Server error during password reset' });
  }
});

// ==============================================================
// 7. GET CURRENT AUTHENTICATED USER
// ==============================================================
router.get('/me', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).lean();
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const avatarUrl = user.avatarKey
      ? await getThumbnailPresignedUrl(user.avatarKey).catch(() => user.avatar)
      : user.avatar || '';

    res.json({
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
      token: generateToken(user),
      notificationPreferences: user.notificationPreferences || {
        newFileUploaded: true,
        groupAnnouncements: true,
        addedToGroup: true,
        emailNotifications: false,
      },
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    });
  } catch (error) {
    console.error('Fetch me error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// ==============================================================
// 8. UPDATE USER PROFILE (Requirement 3, 5: users access own data only)
// ==============================================================
router.put('/profile', requireAuth, async (req, res) => {
  try {
    const { name, avatar, password } = req.body;
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 60) {
        return res.status(400).json({ message: 'Full name must be between 2 and 60 characters' });
      }
      user.name = name.trim();
    }

    if (avatar !== undefined) {
      user.avatar = String(avatar).trim();
    }

    if (password) {
      if (!validatePasswordStrength(password)) {
        return res.status(400).json({
          message: 'New password must be at least 8 characters long and contain uppercase, lowercase, and numbers',
        });
      }
      user.password = await bcrypt.hash(password, 12);
    }

    // Role, email, and id cannot be changed here (prevents privilege escalation)
    await user.save();

    const token = generateToken(user);
    const avatarUrl = user.avatarKey
      ? await getThumbnailPresignedUrl(user.avatarKey).catch(() => user.avatar)
      : user.avatar || '';

    res.json({
      message: 'Profile updated successfully',
      token,
      user: {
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
        rollNumber: user.rollNumber || user.rollNo || '',
        rollNo: user.rollNo || user.rollNumber || '',
        department: user.department || '',
        semester: user.semester || '',
        division: user.division || '',
        batch: user.batch || '',
      },
    });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ message: error.message || 'Failed to update profile' });
  }
});

// ==============================================================
// 9. GOOGLE OAUTH SIGN UP (Reuses Existing OTP Verification Flow)
// ==============================================================
router.post('/google/signup', authLimiter, async (req, res) => {
  try {
    const { idToken } = req.body || {};
    const { googleId, email, name, avatar } = await verifyGoogleIdToken(idToken);

    const [existingByGoogle, existingByEmail] = await Promise.all([
      User.findOne({ googleId }),
      User.findOne({ email }),
    ]);

    if (existingByGoogle) {
      if (existingByGoogle.isVerified) {
        return res.status(409).json({
          message: 'This Google account is already registered. Please sign in with Google.',
        });
      }

      const existingWithPw = await User.findById(existingByGoogle._id).select('+password').lean();
      if (!existingWithPw?.password) {
        return res.status(200).json({
          requiresPasswordSetup: true,
          email: existingByGoogle.email,
          name,
          avatar,
          message: 'Please set a password for your account before verifying your email.',
        });
      }

      // Unverified Google signup retrying: update basic profile and re-trigger existing OTP flow
      existingByGoogle.name = name;
      if (avatar && !existingByGoogle.avatar) existingByGoogle.avatar = avatar;
      await existingByGoogle.save();

      const otp = generateOtpCode();
      await Otp.deleteMany({ email: existingByGoogle.email, purpose: 'registration' });
      await Otp.create({
        email: existingByGoogle.email,
        otp,
        purpose: 'registration',
      });
      await sendOtpEmail(existingByGoogle.email, otp);

      return res.status(200).json({
        message: `A 6-digit verification code has been sent to ${existingByGoogle.email}.`,
        email: existingByGoogle.email,
        requiresVerification: true,
        devOtp: process.env.NODE_ENV !== 'production' ? otp : undefined,
      });
    }

    // Prevent unsafe automatic linking when a local account already owns this email
    if (existingByEmail) {
      return res.status(409).json({
        message: 'An account with this email already exists. Please sign in with your email and password first.',
      });
    }

    // New Google user -> require password setup before storing account and sending OTP
    return res.status(200).json({
      requiresPasswordSetup: true,
      email,
      name,
      avatar,
      message: 'Please set a password for your FileShare account to continue.',
    });
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error('Google signup error:', error);
    return res.status(500).json({ message: 'Server error during Google sign up. Please try again.' });
  }
});

// ==============================================================
// 9b. COMPLETE GOOGLE SIGNUP WITH PASSWORD -> TRIGGER EXISTING OTP
// ==============================================================
router.post('/google/complete-signup', authLimiter, async (req, res) => {
  try {
    const { idToken, password } = req.body || {};
    const { googleId, email, name, avatar } = await verifyGoogleIdToken(idToken);

    if (!validatePasswordStrength(password)) {
      return res.status(400).json({
        message: 'Password must be at least 8 characters long and contain at least one uppercase letter, one lowercase letter, and one number',
      });
    }

    const [existingByGoogle, existingByEmail] = await Promise.all([
      User.findOne({ googleId }),
      User.findOne({ email }),
    ]);

    if (existingByGoogle) {
      if (existingByGoogle.isVerified) {
        return res.status(409).json({
          message: 'This Google account is already registered. Please sign in with Google.',
        });
      }
      existingByGoogle.name = name;
      existingByGoogle.password = await bcrypt.hash(password, 12);
      if (avatar) existingByGoogle.avatar = avatar;
      await existingByGoogle.save();
    } else if (existingByEmail) {
      return res.status(409).json({
        message: 'An account with this email already exists. Please sign in with your email and password first.',
      });
    } else {
      const hashedPassword = await bcrypt.hash(password, 12);
      await User.create({
        name,
        email,
        password: hashedPassword,
        avatar,
        googleId,
        authProvider: 'google',
        role: 'user',
        isVerified: false,
      });
    }

    // Reuse exact existing OTP generation, storage, and email sending flow
    const otp = generateOtpCode();
    await Otp.deleteMany({ email, purpose: 'registration' });
    await Otp.create({
      email,
      otp,
      purpose: 'registration',
    });
    await sendOtpEmail(email, otp);

    return res.status(201).json({
      message: `A 6-digit verification code has been sent to ${email}.`,
      email,
      requiresVerification: true,
      devOtp: process.env.NODE_ENV !== 'production' ? otp : undefined,
    });
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error('Google complete-signup error:', error);
    return res.status(500).json({ message: 'Server error during Google sign up. Please try again.' });
  }
});

// ==============================================================
// 10. GOOGLE OAUTH SIGN IN (Direct Login Without OTP)
// ==============================================================
router.post('/google/login', authLimiter, async (req, res) => {
  try {
    const { idToken } = req.body || {};
    const { googleId, email, name, avatar } = await verifyGoogleIdToken(idToken);

    const user = await User.findOne({ googleId });

    if (!user) {
      const localAccountExists = await User.exists({ email });
      if (localAccountExists) {
        return res.status(403).json({
          message: 'An account with this email uses email and password login. Please sign in with your password.',
        });
      }
      // Brand-new Google user on Sign In -> require password setup before OTP
      return res.status(200).json({
        requiresPasswordSetup: true,
        email,
        name,
        avatar,
        message: 'Please set a password for your FileShare account to continue.',
      });
    }

    if (user.isActive === false) {
      return res.status(403).json({ message: 'This account has been deactivated. Please contact support.' });
    }

    // Do not allow an unverified Google signup to bypass password setup or OTP via login
    if (user.isVerified === false) {
      const existingWithPw = await User.findById(user._id).select('+password').lean();
      if (!existingWithPw?.password) {
        return res.status(200).json({
          requiresPasswordSetup: true,
          email: user.email,
          name,
          avatar,
          message: 'Please set a password for your account before verifying your email.',
        });
      }
      const otp = generateOtpCode();
      await Otp.deleteMany({ email: user.email, purpose: 'registration' });
      await Otp.create({
        email: user.email,
        otp,
        purpose: 'registration',
      });
      await sendOtpEmail(user.email, otp);

      return res.status(403).json({
        requiresVerification: true,
        email: user.email,
        message: 'Please verify your email address to sign in. A new verification code has been sent.',
        devOtp: process.env.NODE_ENV !== 'production' ? otp : undefined,
      });
    }

    user.lastLogin = new Date();
    await user.save();

    const token = generateToken(user);
    const avatarUrl = user.avatarKey
      ? await getThumbnailPresignedUrl(user.avatarKey).catch(() => user.avatar)
      : user.avatar || '';

    return res.json({
      message: 'Signed in successfully',
      token,
      user: {
        id: user._id.toString(),
        _id: user._id.toString(),
        name: user.name,
        email: user.email,
        avatar: avatarUrl,
        role: user.role,
        isVerified: user.isVerified,
        createdAt: user.createdAt,
        rollNumber: user.rollNumber || user.rollNo || '',
        rollNo: user.rollNo || user.rollNumber || '',
        department: user.department || '',
        semester: user.semester || '',
        division: user.division || '',
        batch: user.batch || '',
      },
    });
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error('Google login error:', error);
    return res.status(500).json({ message: 'Server error during Google sign in. Please try again.' });
  }
});

// ==============================================================
// 11. LINK GOOGLE ACCOUNT & SYNC PROFILE (Authenticated Users Only)
// ==============================================================
router.post('/google/link', requireAuth, authLimiter, async (req, res) => {
  try {
    const { idToken } = req.body || {};
    const { googleId, email, name, avatar } = await verifyGoogleIdToken(idToken);

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Ensure the Google account email matches the authenticated FileShare email
    if (email !== user.email.toLowerCase().trim()) {
      return res.status(403).json({
        message: `Google account email (${email}) does not match your FileShare account email (${user.email}).`,
      });
    }

    // Ensure this Google account is not already linked to a different user
    const existingOther = await User.findOne({ googleId, _id: { $ne: user._id } }).lean();
    if (existingOther) {
      return res.status(409).json({
        message: 'This Google account is already linked to another FileShare user.',
      });
    }

    user.googleId = googleId;
    if (name) user.name = name;
    if (avatar) {
      user.avatar = avatar;
      user.avatarKey = '';
    }
    user.isVerified = true;
    await user.save();

    const token = generateToken(user);

    return res.json({
      message: 'Google account linked! Your name and profile picture have been updated from Google.',
      token,
      user: {
        id: user._id.toString(),
        _id: user._id.toString(),
        name: user.name,
        email: user.email,
        avatar: user.avatar,
        role: user.role,
        isVerified: user.isVerified,
        googleLinked: true,
        authProvider: user.authProvider || 'local',
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
        rollNumber: user.rollNumber || user.rollNo || '',
        rollNo: user.rollNo || user.rollNumber || '',
        department: user.department || '',
        semester: user.semester || '',
        division: user.division || '',
        batch: user.batch || '',
      },
    });
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error('Google link error:', error);
    return res.status(500).json({ message: 'Failed to link Google account. Please try again.' });
  }
});

module.exports = router;
