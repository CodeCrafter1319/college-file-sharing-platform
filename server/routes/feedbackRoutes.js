const express = require('express');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const sharp = require('sharp');
const validator = require('validator');
const rateLimit = require('express-rate-limit');
const Feedback = require('../models/Feedback');
const User = require('../models/User');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { uploadToR2, getObjectBufferFromR2 } = require('../services/storageService');
const { sendFeedbackNotificationEmail } = require('../services/emailService');

const router = express.Router();

const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_SCREENSHOT_MIMES = new Map([
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['image/webp', 'webp'],
]);

const feedbackUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_SCREENSHOT_BYTES,
    files: 1,
  },
});

const feedbackLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many feedback submissions from this IP. Please try again in 15 minutes.' },
});

/**
 * Optional auth middleware: attaches verified req.user when a valid Bearer token
 * is supplied; silently treats absent/invalid tokens as guest submissions.
 */
async function optionalAuth(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      req.user = null;
      return next();
    }
    const token = authHeader.split(' ')[1];
    const JWT_SECRET = process.env.JWT_SECRET || 'dev_jwt_secret_must_change_in_production_32chars!';
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.id).select('_id name email role isActive tokenVersion').lean();
    if (!user || user.isActive === false) {
      req.user = null;
      return next();
    }
    const currentTokenVersion = user.tokenVersion || 0;
    if (currentTokenVersion > 0 && decoded.tokenVersion !== currentTokenVersion) {
      req.user = null;
      return next();
    }
    req.user = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
    };
  } catch {
    req.user = null;
  }
  return next();
}

function runScreenshotUpload(req, res, next) {
  feedbackUpload.single('screenshot')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ message: 'Screenshot must be 5 MB or smaller.' });
    }
    return res.status(400).json({ message: err.message || 'Invalid screenshot upload.' });
  });
}

function cleanText(val, maxLen = 2000) {
  if (val === undefined || val === null) return '';
  return String(val)
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/javascript:/gi, '')
    .trim()
    .slice(0, maxLen);
}

// POST /api/feedback — Public & authenticated feedback submission
router.post('/', feedbackLimiter, optionalAuth, runScreenshotUpload, async (req, res) => {
  try {
    const category = cleanText(req.body.category, 20).toLowerCase();
    const title = cleanText(req.body.title, 160);
    const description = cleanText(req.body.description, 5000);
    const rawEmail = cleanText(req.body.email, 200).toLowerCase();
    const email = rawEmail || (req.user?.email ? req.user.email.toLowerCase() : '');

    if (!['bug', 'feature', 'general'].includes(category)) {
      return res.status(400).json({ message: 'Please choose a valid feedback category.' });
    }
    if (title.length < 3) {
      return res.status(400).json({ message: 'Title must be at least 3 characters.' });
    }
    if (description.length < 10) {
      return res.status(400).json({ message: 'Description must be at least 10 characters.' });
    }
    if (email && !validator.isEmail(email)) {
      return res.status(400).json({ message: 'Please enter a valid email address.' });
    }

    // Validate optional screenshot via MIME + sharp image decoding (blocks executables / spoofed files)
    let screenshotBuffer = null;
    let screenshotMimeType = '';
    let screenshotExt = '';
    if (req.file) {
      const mime = (req.file.mimetype || '').toLowerCase();
      if (!ALLOWED_SCREENSHOT_MIMES.has(mime)) {
        return res.status(400).json({ message: 'Only PNG, JPG, and WebP screenshots are allowed.' });
      }
      if (req.file.size > MAX_SCREENSHOT_BYTES) {
        return res.status(400).json({ message: 'Screenshot must be 5 MB or smaller.' });
      }
      try {
        const meta = await sharp(req.file.buffer, { limitInputPixels: 25_000_000 }).metadata();
        if (!meta || !['png', 'jpeg', 'webp'].includes(meta.format)) {
          return res.status(400).json({ message: 'Invalid image file. Only PNG, JPG, and WebP are accepted.' });
        }
        screenshotBuffer = req.file.buffer;
        screenshotMimeType = meta.format === 'jpeg' ? 'image/jpeg' : `image/${meta.format}`;
        screenshotExt = meta.format === 'jpeg' ? 'jpg' : meta.format;
      } catch {
        return res.status(400).json({ message: 'Corrupted or unsupported image file.' });
      }
    }

    // Duplicate / spam prevention within 5-minute window
    const actorKey = req.user?.id || req.ip || 'anon';
    const dedupeHash = crypto
      .createHash('sha256')
      .update(`${actorKey}|${category}|${title.toLowerCase()}|${description.toLowerCase()}`)
      .digest('hex');

    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
    const existingDuplicate = await Feedback.findOne({
      dedupeHash,
      createdAt: { $gte: fiveMinutesAgo },
    })
      .select('referenceId')
      .lean();

    if (existingDuplicate) {
      return res.status(409).json({
        message: 'A matching feedback report was already submitted recently.',
        referenceId: existingDuplicate.referenceId,
      });
    }

    const referenceId = `FS-FB-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

    let screenshotReference = '';
    if (screenshotBuffer) {
      screenshotReference = `feedback-screenshots/${referenceId}.${screenshotExt}`;
      await uploadToR2(screenshotBuffer, screenshotReference, screenshotMimeType);
    }

    const rawSeverity = cleanText(req.body.severity, 20);
    const severity =
      category === 'bug'
        ? ['Low', 'Medium', 'High', 'Critical'].includes(rawSeverity)
          ? rawSeverity
          : 'Medium'
        : null;

    // 1. Save to MongoDB BEFORE attempting email notification
    const feedback = await Feedback.create({
      referenceId,
      category,
      title,
      description,
      email,
      userId: req.user?.id || null,
      severity,
      tryingToDo: category === 'bug' ? cleanText(req.body.tryingToDo, 1000) : '',
      reproductionSteps: category === 'bug' ? cleanText(req.body.reproductionSteps, 3000) : '',
      expectedBehaviour: category === 'bug' ? cleanText(req.body.expectedBehaviour, 1500) : '',
      actualBehaviour: category === 'bug' ? cleanText(req.body.actualBehaviour, 1500) : '',
      featureProblem: category === 'feature' ? cleanText(req.body.featureProblem, 2000) : '',
      featureUseCase: category === 'feature' ? cleanText(req.body.featureUseCase, 2000) : '',
      browserInfo: cleanText(req.body.browserInfo, 300),
      operatingSystem: cleanText(req.body.operatingSystem, 120),
      screenDimensions: cleanText(req.body.screenDimensions, 60),
      currentRoute: cleanText(req.body.currentRoute, 300),
      appVersion: cleanText(req.body.appVersion, 60),
      screenshotReference,
      screenshotMimeType,
      screenshotSize: screenshotBuffer ? screenshotBuffer.length : 0,
      status: 'New',
      emailDeliveryStatus: 'pending',
      dedupeHash,
    });

    // 2. Attempt Gmail notification safely (submission is already persisted even if email fails)
    const emailResult = await sendFeedbackNotificationEmail(feedback, screenshotBuffer);
    feedback.emailAttempts = 1;
    if (emailResult.ok) {
      feedback.emailDeliveryStatus = 'sent';
      feedback.emailError = '';
    } else {
      feedback.emailDeliveryStatus = 'failed';
      feedback.emailError = cleanText(emailResult.error, 500);
    }
    await feedback.save();

    return res.status(201).json({
      success: true,
      referenceId: feedback.referenceId,
      status: feedback.status,
      emailDeliveryStatus: feedback.emailDeliveryStatus,
      message: 'Thank you for helping improve FileShare!',
    });
  } catch (error) {
    console.error('[Feedback Submit Error]', error);
    return res.status(500).json({
      message: 'Failed to submit feedback. Please try again.',
    });
  }
});

// GET /api/feedback — Admin-only inspection of submitted feedback (never public)
router.get('/', requireAuth, requireAdmin, async (req, res) => {
  try {
    const items = await Feedback.find()
      .sort({ createdAt: -1 })
      .limit(100)
      .select('-dedupeHash')
      .lean();
    return res.json({ items });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch feedback entries.' });
  }
});

// POST /api/feedback/:id/retry-email — Admin-only safe email retry
router.post('/:id/retry-email', requireAuth, requireAdmin, async (req, res) => {
  try {
    const feedback = await Feedback.findById(req.params.id);
    if (!feedback) {
      return res.status(404).json({ message: 'Feedback entry not found.' });
    }
    let screenshotBuffer = null;
    if (feedback.screenshotReference) {
      screenshotBuffer = await getObjectBufferFromR2(
        feedback.screenshotReference,
        MAX_SCREENSHOT_BYTES
      ).catch(() => null);
    }
    const emailResult = await sendFeedbackNotificationEmail(feedback, screenshotBuffer);
    feedback.emailAttempts = (feedback.emailAttempts || 0) + 1;
    if (emailResult.ok) {
      feedback.emailDeliveryStatus = 'sent';
      feedback.emailError = '';
    } else {
      feedback.emailDeliveryStatus = 'failed';
      feedback.emailError = cleanText(emailResult.error, 500);
    }
    await feedback.save();
    return res.json({
      referenceId: feedback.referenceId,
      emailDeliveryStatus: feedback.emailDeliveryStatus,
      emailError: feedback.emailError,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to retry feedback email.' });
  }
});

module.exports = router;
