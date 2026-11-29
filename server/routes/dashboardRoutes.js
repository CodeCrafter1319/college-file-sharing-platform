const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const GroupMember = require('../models/GroupMember');
const File = require('../models/File');
const Activity = require('../models/Activity');
const { requireAuth } = require('../middleware/auth');

function encodeNotificationCursor(createdAt, id) {
  return Buffer.from(
    JSON.stringify({ createdAt: new Date(createdAt).toISOString(), id: String(id) }),
    'utf8'
  ).toString('base64url');
}

function decodeNotificationCursor(cursor) {
  if (!cursor || typeof cursor !== 'string') return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    const createdAt = new Date(parsed.createdAt);
    if (Number.isNaN(createdAt.getTime()) || !mongoose.Types.ObjectId.isValid(parsed.id)) {
      return null;
    }
    return {
      createdAt,
      id: new mongoose.Types.ObjectId(parsed.id),
    };
  } catch {
    return null;
  }
}

async function getPaginatedNotifications(req, res) {
  try {
    const rawLimit = parseInt(req.query.limit || '5', 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(5, Math.max(1, rawLimit)) : 5;

    let cursorBoundary = null;
    if (req.query.cursor !== undefined && req.query.cursor !== '') {
      cursorBoundary = decodeNotificationCursor(String(req.query.cursor));
      if (!cursorBoundary) {
        return res.status(400).json({ message: 'Invalid pagination cursor' });
      }
    }

    const userMemberships = await GroupMember.find({ userId: req.user.id }).select('groupId').lean();
    const userGroupIds = userMemberships.map((m) => m.groupId);

    if (userGroupIds.length === 0) {
      return res.json({
        notifications: [],
        nextCursor: null,
        hasMore: false,
      });
    }

    const query = { groupId: { $in: userGroupIds } };
    if (cursorBoundary) {
      query.$or = [
        { createdAt: { $lt: cursorBoundary.createdAt } },
        { createdAt: cursorBoundary.createdAt, _id: { $lt: cursorBoundary.id } },
      ];
    }

    const rows = await Activity.find(query)
      .populate('userId', 'name email avatar')
      .populate('groupId', 'name inviteCode')
      .populate('fileId', 'originalName mimeType fileSize')
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .lean();

    const hasMore = rows.length > limit;
    const notifications = hasMore ? rows.slice(0, limit) : rows;
    const last = notifications[notifications.length - 1];
    const nextCursor = hasMore && last ? encodeNotificationCursor(last.createdAt, last._id) : null;

    return res.json({
      notifications,
      nextCursor,
      hasMore,
    });
  } catch (error) {
    console.error('Paginated notifications error:', error);
    return res.status(500).json({ message: 'Failed to load notifications' });
  }
}

// GET /api/dashboard/notifications (and /api/notifications)
router.get('/notifications', requireAuth, getPaginatedNotifications);

// GET /api/dashboard - Overview statistics and recent activity
router.get('/', requireAuth, async (req, res) => {
  try {
    // 1. Groups user belongs to
    const userMemberships = await GroupMember.find({ userId: req.user.id });
    const userGroupIds = userMemberships.map((m) => m.groupId);

    const totalGroups = userGroupIds.length;

    if (totalGroups === 0) {
      return res.json({
        totalGroups: 0,
        totalMembers: 0,
        totalFiles: 0,
        recentActivity: [],
      });
    }

    // 2. Count distinct members across user's groups
    const distinctMembers = await GroupMember.distinct('userId', {
      groupId: { $in: userGroupIds },
    });
    const totalMembers = distinctMembers.length;

    // 3. Count total files across user's groups
    const totalFiles = await File.countDocuments({
      groupId: { $in: userGroupIds },
    });

    // 4. Fetch recent activities within user's groups
    const recentActivity = await Activity.find({
      groupId: { $in: userGroupIds },
    })
      .populate('userId', 'name email avatar')
      .populate('groupId', 'name inviteCode')
      .populate('fileId', 'originalName mimeType fileSize')
      .sort({ createdAt: -1 })
      .limit(15)
      .lean();

    res.json({
      totalGroups,
      totalMembers,
      totalFiles,
      recentActivity,
    });
  } catch (error) {
    console.error('Dashboard stats error:', error);
    res.status(500).json({ message: error.message || 'Failed to fetch dashboard stats' });
  }
});

module.exports = router;
module.exports.getPaginatedNotifications = getPaginatedNotifications;
