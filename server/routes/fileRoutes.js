const express = require('express');
const router = express.Router();
const File = require('../models/File');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const Activity = require('../models/Activity');
const { requireAuth } = require('../middleware/auth');
const mammoth = require('mammoth');
const JSZip = require('jszip');
const {
  upload,
  uploadToR2,
  uploadThumbnailToR2,
  getPresignedUrl,
  getPreviewPresignedUrl,
  checkObjectExistsInR2,
  listR2KeysByPrefix,
  getThumbnailPresignedUrl,
  getObjectBufferFromR2,
  deleteFromR2,
} = require('../services/storageService');
const { classifyFileForThumbnail } = require('../services/thumbnailGenerator');
const { enqueueThumbnailJob } = require('../services/thumbnailQueue');

const groupSyncTimestamps = new Map();
const GROUP_SYNC_TTL_MS = 60_000; // 60s throttle for background R2 orphan sync

/**
 * Reconciles MongoDB File records for a group against Cloudflare R2 in a single ListObjectsV2 call.
 * Removes orphaned DB records (and orphaned thumbnails) if files were manually deleted from R2.
 */
async function syncGroupFilesWithR2(groupId, force = false) {
  const gid = String(groupId);
  const now = Date.now();
  const lastSync = groupSyncTimestamps.get(gid) || 0;
  if (!force && now - lastSync < GROUP_SYNC_TTL_MS) {
    return;
  }
  groupSyncTimestamps.set(gid, now);

  const r2Keys = await listR2KeysByPrefix(`groups/${gid}/`);
  if (!r2Keys) return; // Transient R2 error: do not prune

  const dbFiles = await File.find({ groupId: gid })
    .select('_id storageKey thumbnailKey')
    .lean();

  const orphaned = dbFiles.filter((f) => !f.storageKey || !r2Keys.has(f.storageKey));
  if (orphaned.length === 0) return;

  const orphanedIds = orphaned.map((f) => f._id);
  await File.deleteMany({ _id: { $in: orphanedIds } });

  // Clean up any leftover thumbnails in R2 for the orphaned records
  for (const item of orphaned) {
    if (item.thumbnailKey) {
      deleteFromR2(item.thumbnailKey).catch(() => {});
    }
  }
}

const MAX_THUMBNAIL_BYTES = 350 * 1024; // 350 KB safety cap for client-supplied WebP

function isValidWebpBuffer(buf) {
  if (!buf || buf.length < 12 || buf.length > MAX_THUMBNAIL_BYTES) return false;
  return buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
}

async function formatFilesWithThumbnails(files, canDeleteFn) {
  return Promise.all(
    files.map(async (f) => {
      let thumbnailUrl = null;
      if (f.thumbnailStatus === 'completed' && f.thumbnailKey) {
        try {
          thumbnailUrl = await getThumbnailPresignedUrl(f.thumbnailKey);
        } catch {
          thumbnailUrl = null;
        }
      }
      return {
        ...f,
        id: f._id,
        size: formatFileSize(f.fileSize),
        thumbnailUrl,
        thumbnailStatus: f.thumbnailStatus || 'pending',
        thumbnailVersion: f.thumbnailVersion || 1,
        canDelete: canDeleteFn(f),
      };
    })
  );
}

// Helper to determine mimeType category for filtering
const getMimeCategoryFilter = (type) => {
  if (!type || type === 'all') return null;
  const lower = type.toLowerCase();
  if (lower === 'pdf') {
    return { mimeType: { $regex: 'pdf', $options: 'i' } };
  }
  if (lower === 'doc' || lower === 'document') {
    return {
      $or: [
        { mimeType: { $regex: 'word|officedocument.wordprocessingml', $options: 'i' } },
        { originalName: { $regex: '\\.(docx?|txt|rtf|odt)$', $options: 'i' } },
      ],
    };
  }
  if (lower === 'sheet' || lower === 'spreadsheet') {
    return {
      $or: [
        { mimeType: { $regex: 'excel|spreadsheet|officedocument.spreadsheetml', $options: 'i' } },
        { originalName: { $regex: '\\.(xlsx?|csv|ods)$', $options: 'i' } },
      ],
    };
  }
  if (lower === 'presentation' || lower === 'ppt') {
    return {
      $or: [
        { mimeType: { $regex: 'presentation|powerpoint|officedocument.presentationml', $options: 'i' } },
        { originalName: { $regex: '\\.(pptx?|odp)$', $options: 'i' } },
      ],
    };
  }
  if (lower === 'image') {
    return { mimeType: { $regex: '^image/', $options: 'i' } };
  }
  if (lower === 'archive' || lower === 'zip') {
    return {
      $or: [
        { mimeType: { $regex: 'zip|compressed|tar|rar|7z', $options: 'i' } },
        { originalName: { $regex: '\\.(zip|rar|7z|tar|gz)$', $options: 'i' } },
      ],
    };
  }
  return null;
};

// Helper to format file size in human readable string
const formatFileSize = (bytes) => {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

// 1. Upload file to a specific group (accepts optional client-generated WebP thumbnail)
router.post(
  '/upload',
  requireAuth,
  upload.fields([
    { name: 'file', maxCount: 1 },
    { name: 'thumbnail', maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const { groupId } = req.body;
      const mainFile = req.files?.file?.[0] || req.file;
      const clientThumb = req.files?.thumbnail?.[0] || null;

      if (!groupId) {
        return res.status(400).json({ message: 'Target group ID is required' });
      }
      if (!mainFile) {
        return res.status(400).json({ message: 'No file provided for upload' });
      }

      // Security Check: Caller must be a member of the group
      const membership = await GroupMember.findOne({
        userId: req.user.id,
        groupId,
      });

      if (!membership) {
        return res.status(403).json({ message: 'You must be a member of this group to upload files' });
      }

      const group = await Group.findById(groupId);
      if (!group) return res.status(404).json({ message: 'Group not found' });

      // Generate unique storage key for Cloudflare R2 / S3
      const timestamp = Date.now();
      const cleanFileName = mainFile.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storageKey = `groups/${groupId}/${timestamp}-${cleanFileName}`;

      // Upload original file to Cloudflare R2
      await uploadToR2(mainFile.buffer, storageKey, mainFile.mimetype);

      const kind = classifyFileForThumbnail(mainFile.originalname, mainFile.mimetype);
      const initialStatus = kind === 'not_applicable' ? 'not_applicable' : 'pending';

      // Save File document
      const file = await File.create({
        originalName: mainFile.originalname,
        storageKey,
        fileSize: mainFile.size,
        mimeType: mainFile.mimetype || 'application/octet-stream',
        uploadedBy: req.user.id,
        groupId,
        size: formatFileSize(mainFile.size),
        thumbnailStatus: initialStatus,
        thumbnailVersion: 1,
      });

      // If client-side browser worker supplied a valid WebP thumbnail, store it directly (0 server CPU!)
      let thumbnailUrl = null;
      if (clientThumb && isValidWebpBuffer(clientThumb.buffer)) {
        const thumbnailKey = `thumbnails/${groupId}/${file._id}-v1.webp`;
        await uploadThumbnailToR2(clientThumb.buffer, thumbnailKey);
        file.thumbnailKey = thumbnailKey;
        file.thumbnailStatus = 'completed';
        file.thumbnailGeneratedAt = new Date();
        await file.save();
        thumbnailUrl = await getThumbnailPresignedUrl(thumbnailKey);
      } else if (initialStatus === 'pending') {
        // Dispatch asynchronously to isolated background worker (non-blocking)
        enqueueThumbnailJob(file._id);
      }

      // Record Activity
      await Activity.create({
        userId: req.user.id,
        groupId,
        fileId: file._id,
        action: 'uploaded_file',
        details: `Uploaded "${file.originalName}" to ${group.name}`,
      });

      const populated = await File.findById(file._id)
        .populate('uploadedBy', 'name email avatar')
        .populate('groupId', 'name inviteCode')
        .lean();

      res.status(201).json({
        message: 'File uploaded successfully',
        file: {
          ...populated,
          id: populated._id,
          size: formatFileSize(populated.fileSize),
          thumbnailUrl,
        },
      });
    } catch (error) {
      console.error('File upload error:', error);
      res.status(500).json({ message: error.message || 'Failed to upload file' });
    }
  }
);

// 2. Get files in a specific group (supports optional pagination & returns thumbnail URLs)
router.get('/group/:groupId', requireAuth, async (req, res) => {
  try {
    const { groupId } = req.params;
    const { q, type, sort, uploaderId, page, limit, paginated } = req.query;

    // Security Check: Caller must be a member of this group
    const membership = await GroupMember.findOne({
      userId: req.user.id,
      groupId,
    });

    if (!membership) {
      return res.status(403).json({ message: 'You are not a member of this group' });
    }

    const query = { groupId };

    if (q && q.trim()) {
      query.originalName = { $regex: q.trim(), $options: 'i' };
    }

    if (uploaderId) {
      query.uploadedBy = uploaderId;
    }

    const typeFilter = getMimeCategoryFilter(type);
    if (typeFilter) {
      Object.assign(query, typeFilter);
    }

    let sortOption = { createdAt: -1 };
    if (sort === 'oldest') sortOption = { createdAt: 1 };
    if (sort === 'name') sortOption = { originalName: 1 };
    if (sort === 'size') sortOption = { fileSize: -1 };

    const usePagination = paginated === 'true' || page !== undefined || limit !== undefined;
    const pageNum = Math.max(parseInt(page, 10) || 1, 1);
    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 60, 1), 200);

    // Sync MongoDB with Cloudflare R2 (blocking only on explicit ?sync=true; otherwise non-blocking background)
    if (pageNum === 1) {
      if (req.query.sync === 'true') {
        await syncGroupFilesWithR2(groupId, true);
      } else {
        void syncGroupFilesWithR2(groupId, false).catch(() => {});
      }
    }

    let fileQuery = File.find(query)
      .populate('uploadedBy', 'name email avatar')
      .populate('groupId', 'name inviteCode')
      .sort(sortOption);

    if (usePagination) {
      fileQuery = fileQuery.skip((pageNum - 1) * limitNum).limit(limitNum);
    }

    const files = await fileQuery.lean();
    const formatted = await formatFilesWithThumbnails(
      files,
      (f) => f.uploadedBy?._id?.toString() === req.user.id || membership.role === 'admin'
    );

    if (paginated === 'true') {
      const total = await File.countDocuments(query);
      return res.json({
        files: formatted,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          totalPages: Math.ceil(total / limitNum),
          hasMore: pageNum * limitNum < total,
        },
      });
    }

    res.json(formatted);
  } catch (error) {
    console.error('Fetch group files error:', error);
    res.status(500).json({ message: error.message || 'Failed to fetch files' });
  }
});

// 3. Get all accessible files across ALL groups user is part of
router.get('/', requireAuth, async (req, res) => {
  try {
    const { q, type, sort, groupId } = req.query;

    // Get all groups user belongs to
    const memberships = await GroupMember.find({ userId: req.user.id });
    const userGroupIds = memberships.map((m) => m.groupId);

    if (userGroupIds.length === 0) {
      return res.json([]);
    }

    let targetGroupIds = userGroupIds;
    if (groupId) {
      // Validate requested groupId is among user's groups
      if (!userGroupIds.some((id) => id.toString() === groupId)) {
        return res.status(403).json({ message: 'You are not a member of the requested group' });
      }
      targetGroupIds = [groupId];
    }

    const query = { groupId: { $in: targetGroupIds } };

    if (q && q.trim()) {
      query.originalName = { $regex: q.trim(), $options: 'i' };
    }

    const typeFilter = getMimeCategoryFilter(type);
    if (typeFilter) {
      Object.assign(query, typeFilter);
    }

    let sortOption = { createdAt: -1 };
    if (sort === 'oldest') sortOption = { createdAt: 1 };
    if (sort === 'name') sortOption = { originalName: 1 };
    if (sort === 'size') sortOption = { fileSize: -1 };

    const files = await File.find(query)
      .populate('uploadedBy', 'name email avatar')
      .populate('groupId', 'name inviteCode')
      .sort(sortOption)
      .lean();

    const formatted = await formatFilesWithThumbnails(files, (f) => {
      const groupMembership = memberships.find(
        (m) => m.groupId.toString() === f.groupId?._id?.toString()
      );
      const isUploader = f.uploadedBy?._id?.toString() === req.user.id;
      const isAdmin = groupMembership?.role === 'admin';
      return isUploader || isAdmin;
    });

    res.json(formatted);
  } catch (error) {
    console.error('Fetch all files error:', error);
    res.status(500).json({ message: error.message || 'Failed to fetch files' });
  }
});

// 4. My Uploads: Files uploaded by the logged-in user across their groups
router.get('/my-uploads', requireAuth, async (req, res) => {
  try {
    const { q, type, sort, groupId } = req.query;

    const memberships = await GroupMember.find({ userId: req.user.id });
    const userGroupIds = memberships.map((m) => m.groupId);

    if (userGroupIds.length === 0) {
      return res.json([]);
    }

    let targetGroupIds = userGroupIds;
    if (groupId) {
      targetGroupIds = [groupId];
    }

    const query = {
      uploadedBy: req.user.id,
      groupId: { $in: targetGroupIds },
    };

    if (q && q.trim()) {
      query.originalName = { $regex: q.trim(), $options: 'i' };
    }

    const typeFilter = getMimeCategoryFilter(type);
    if (typeFilter) {
      Object.assign(query, typeFilter);
    }

    let sortOption = { createdAt: -1 };
    if (sort === 'oldest') sortOption = { createdAt: 1 };
    if (sort === 'name') sortOption = { originalName: 1 };
    if (sort === 'size') sortOption = { fileSize: -1 };

    const files = await File.find(query)
      .populate('uploadedBy', 'name email avatar')
      .populate('groupId', 'name inviteCode')
      .sort(sortOption)
      .lean();

    const formatted = await formatFilesWithThumbnails(files, () => true);

    res.json(formatted);
  } catch (error) {
    console.error('Fetch my-uploads error:', error);
    res.status(500).json({ message: error.message || 'Failed to fetch my uploads' });
  }
});

// 5. Shared With Me: Files uploaded by OTHER members in common groups
router.get('/shared-with-me', requireAuth, async (req, res) => {
  try {
    const { q, type, sort, groupId } = req.query;

    const memberships = await GroupMember.find({ userId: req.user.id });
    const userGroupIds = memberships.map((m) => m.groupId);

    if (userGroupIds.length === 0) {
      return res.json([]);
    }

    let targetGroupIds = userGroupIds;
    if (groupId) {
      targetGroupIds = [groupId];
    }

    const query = {
      uploadedBy: { $ne: req.user.id },
      groupId: { $in: targetGroupIds },
    };

    if (q && q.trim()) {
      query.originalName = { $regex: q.trim(), $options: 'i' };
    }

    const typeFilter = getMimeCategoryFilter(type);
    if (typeFilter) {
      Object.assign(query, typeFilter);
    }

    let sortOption = { createdAt: -1 };
    if (sort === 'oldest') sortOption = { createdAt: 1 };
    if (sort === 'name') sortOption = { originalName: 1 };
    if (sort === 'size') sortOption = { fileSize: -1 };

    const files = await File.find(query)
      .populate('uploadedBy', 'name email avatar')
      .populate('groupId', 'name inviteCode')
      .sort(sortOption)
      .lean();

    const formatted = await formatFilesWithThumbnails(files, (f) => {
      const groupMembership = memberships.find(
        (m) => m.groupId.toString() === f.groupId?._id?.toString()
      );
      return groupMembership?.role === 'admin';
    });

    res.json(formatted);
  } catch (error) {
    console.error('Fetch shared-with-me error:', error);
    res.status(500).json({ message: error.message || 'Failed to fetch shared files' });
  }
});

// 6. Download file (Presigned R2 URL)
router.get('/:id/download', requireAuth, async (req, res) => {
  try {
    const file = await File.findById(req.params.id);
    if (!file) return res.status(404).json({ message: 'File not found' });

    // Security Check: Caller must belong to the file's group or be a website admin
    const membership = await GroupMember.findOne({
      userId: req.user.id,
      groupId: file.groupId,
    });

    if (!membership && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'You do not have permission to download this file' });
    }

    const exists = await checkObjectExistsInR2(file.storageKey);
    if (!exists) {
      await File.deleteOne({ _id: file._id });
      if (file.thumbnailKey) deleteFromR2(file.thumbnailKey).catch(() => {});
      groupSyncTimestamps.delete(String(file.groupId));
      return res.status(404).json({ message: 'This file was removed from cloud storage and has been synced.' });
    }

    const downloadUrl = await getPresignedUrl(file.storageKey, file.originalName, file.mimeType);

    if (req.query.redirect === 'true') {
      return res.redirect(downloadUrl);
    }

    res.json({
      downloadUrl,
      fileName: file.originalName,
      mimeType: file.mimeType,
      size: formatFileSize(file.fileSize),
    });
  } catch (error) {
    console.error('Download file error:', error);
    res.status(500).json({ message: error.message || 'Failed to generate download URL' });
  }
});

// 7. Preview file (Supports PDF, Images, DOCX HTML, PPTX Slides, and Text/Code)
router.get('/:id/preview', requireAuth, async (req, res) => {
  try {
    const file = await File.findById(req.params.id)
      .populate('uploadedBy', 'name email avatar')
      .populate('groupId', 'name inviteCode');

    if (!file) return res.status(404).json({ message: 'File not found' });

    // Security Check: Caller must belong to the file's group or be a website admin
    const groupId = file.groupId?._id || file.groupId;
    const membership = await GroupMember.findOne({
      userId: req.user.id,
      groupId,
    });

    if (!membership && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'You do not have permission to preview this file' });
    }

    // Verify object exists in R2 before returning a presigned URL; auto-prune if manually deleted
    const exists = await checkObjectExistsInR2(file.storageKey);
    if (!exists) {
      await File.deleteOne({ _id: file._id });
      if (file.thumbnailKey) deleteFromR2(file.thumbnailKey).catch(() => {});
      groupSyncTimestamps.delete(String(groupId));
      return res.status(404).json({
        message: 'This file was removed from cloud storage and has been synced.',
        removed: true,
      });
    }

    const ext = (file.originalName.split('.').pop() || '').toLowerCase();
    const mime = (file.mimeType || '').toLowerCase();
    const isPdf = mime.includes('pdf') || ext === 'pdf';
    const isImage = mime.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp'].includes(ext);
    const isDocx = mime.includes('wordprocessingml') || ext === 'docx';
    const isPptx = mime.includes('presentation') || mime.includes('powerpoint') || ext === 'pptx';
    const isText = mime.startsWith('text/') || [
      'txt', 'md', 'csv', 'json', 'xml', 'yaml', 'yml', 'js', 'jsx', 'ts', 'tsx',
      'py', 'java', 'c', 'cpp', 'h', 'cs', 'go', 'rs', 'php', 'rb', 'html', 'css', 'sql', 'sh',
    ].includes(ext);

    const effectiveMime = isPdf ? 'application/pdf' : file.mimeType;
    const previewUrl = await getPreviewPresignedUrl(file.storageKey, effectiveMime, file.originalName);

    let previewType = 'unsupported';
    let previewHtml = null;
    let previewSlides = null;
    let previewText = null;

    if (isPdf) {
      previewType = 'pdf';
    } else if (isImage) {
      previewType = 'image';
    } else if (isDocx) {
      previewType = 'html';
      const buffer = await getObjectBufferFromR2(file.storageKey, 25 * 1024 * 1024);
      const result = await mammoth.convertToHtml({ buffer });
      previewHtml = (result.value || '')
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
        .replace(/\son\w+\s*=/gi, ' data-removed=');
    } else if (isPptx) {
      previewType = 'slides';
      const buffer = await getObjectBufferFromR2(file.storageKey, 30 * 1024 * 1024);
      const zip = await JSZip.loadAsync(buffer);
      const slideKeys = Object.keys(zip.files)
        .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
        .sort((a, b) => {
          const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
          const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
          return na - nb;
        })
        .slice(0, 40);

      previewSlides = [];
      for (let i = 0; i < slideKeys.length; i++) {
        const xml = await zip.files[slideKeys[i]].async('text');
        const texts = [...xml.matchAll(/<a:t[^>]*>([^<]+)<\/a:t>/g)]
          .map((m) => m[1].trim())
          .filter(Boolean);
        previewSlides.push({
          slideNumber: i + 1,
          title: texts[0] || `Slide ${i + 1}`,
          bullets: texts.slice(1),
        });
      }
    } else if (isText) {
      previewType = 'text';
      const buffer = await getObjectBufferFromR2(file.storageKey, 512 * 1024);
      previewText = buffer.toString('utf8');
    }

    res.json({
      previewUrl,
      previewType,
      previewHtml,
      previewSlides,
      previewText,
      file: {
        ...file.toObject(),
        id: file._id,
        size: formatFileSize(file.fileSize),
      },
    });
  } catch (error) {
    console.error('Preview file error:', error);
    res.status(500).json({ message: error.message || 'Failed to preview file' });
  }
});

// 7b. Secure Thumbnail endpoint (fallback with Cache-Control + ETag + group permission check)
router.get('/:id/thumbnail', requireAuth, async (req, res) => {
  try {
    const file = await File.findById(req.params.id).lean();
    if (!file) return res.status(404).json({ message: 'File not found' });

    const membership = await GroupMember.findOne({
      userId: req.user.id,
      groupId: file.groupId,
    }).lean();

    if (!membership) {
      return res.status(403).json({ message: 'You do not have permission to access this thumbnail' });
    }

    if (file.thumbnailStatus !== 'completed' || !file.thumbnailKey) {
      return res.status(202).json({
        thumbnailStatus: file.thumbnailStatus || 'pending',
        thumbnailUrl: null,
      });
    }

    const etag = `"thumb-${file._id}-v${file.thumbnailVersion || 1}"`;
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    const thumbnailUrl = await getThumbnailPresignedUrl(file.thumbnailKey);
    res.set({
      'Cache-Control': 'private, max-age=86400',
      ETag: etag,
    });

    if (req.query.raw === 'true') {
      const thumbBuffer = await getObjectBufferFromR2(file.thumbnailKey, 512 * 1024);
      return res.type('image/webp').send(thumbBuffer);
    }

    if (req.query.redirect === 'true') {
      return res.redirect(thumbnailUrl);
    }

    res.json({
      thumbnailStatus: file.thumbnailStatus,
      thumbnailVersion: file.thumbnailVersion || 1,
      thumbnailUrl,
    });
  } catch (error) {
    console.error('Thumbnail fetch error:', error);
    res.status(500).json({ message: error.message || 'Failed to fetch thumbnail' });
  }
});

// 7c. Upload client-generated WebP thumbnail for an existing file (if not already completed)
router.post('/:id/thumbnail', requireAuth, upload.single('thumbnail'), async (req, res) => {
  try {
    if (!req.file || !isValidWebpBuffer(req.file.buffer)) {
      return res.status(400).json({ message: 'A valid WebP thumbnail (<= 350 KB) is required' });
    }

    const file = await File.findById(req.params.id);
    if (!file) return res.status(404).json({ message: 'File not found' });

    const membership = await GroupMember.findOne({
      userId: req.user.id,
      groupId: file.groupId,
    }).lean();

    if (!membership) {
      return res.status(403).json({ message: 'Permission denied' });
    }

    // Never regenerate unnecessarily if already completed
    if (file.thumbnailStatus === 'completed' && file.thumbnailKey) {
      const existingUrl = await getThumbnailPresignedUrl(file.thumbnailKey);
      return res.json({
        thumbnailStatus: 'completed',
        thumbnailUrl: existingUrl,
        cached: true,
      });
    }

    const version = file.thumbnailVersion || 1;
    const thumbnailKey = `thumbnails/${file.groupId}/${file._id}-v${version}.webp`;
    await uploadThumbnailToR2(req.file.buffer, thumbnailKey);

    file.thumbnailKey = thumbnailKey;
    file.thumbnailStatus = 'completed';
    file.thumbnailGeneratedAt = new Date();
    file.thumbnailError = '';
    await file.save();

    const thumbnailUrl = await getThumbnailPresignedUrl(thumbnailKey);
    res.status(201).json({
      thumbnailStatus: 'completed',
      thumbnailUrl,
    });
  } catch (error) {
    console.error('Upload thumbnail error:', error);
    res.status(500).json({ message: error.message || 'Failed to save thumbnail' });
  }
});

// 8. Delete file (Uploader OR Group Admin only)
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const file = await File.findById(req.params.id);
    if (!file) return res.status(404).json({ message: 'File not found' });

    // Check membership
    const membership = await GroupMember.findOne({
      userId: req.user.id,
      groupId: file.groupId,
    });

    if (!membership) {
      return res.status(403).json({ message: 'You are not a member of this group' });
    }

    const isUploader = file.uploadedBy.toString() === req.user.id;
    const isGroupAdmin = membership.role === 'admin';

    if (!isUploader && !isGroupAdmin) {
      return res.status(403).json({
        message: 'Permission denied: Only the file uploader or group admin can delete this file',
      });
    }

    // Delete original file and thumbnail from R2
    if (file.storageKey) {
      try {
        await deleteFromR2(file.storageKey);
      } catch (err) {
        console.warn('R2 deletion warning:', err.message);
      }
    }
    if (file.thumbnailKey) {
      try {
        await deleteFromR2(file.thumbnailKey);
      } catch (err) {
        console.warn('R2 thumbnail deletion warning:', err.message);
      }
    }

    // Delete DB record
    await File.deleteOne({ _id: file._id });

    // Record activity
    await Activity.create({
      userId: req.user.id,
      groupId: file.groupId,
      action: 'deleted_file',
      details: `Deleted "${file.originalName}"`,
    });

    res.json({ success: true, message: 'File deleted successfully' });
  } catch (error) {
    console.error('Delete file error:', error);
    res.status(500).json({ message: error.message || 'Failed to delete file' });
  }
});

module.exports = router;
