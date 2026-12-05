const multer = require('multer');
const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadObjectCommand, ListObjectsV2Command } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

// R2 Config
// Assumes environment variables: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME
const s3Client = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
  },
});

const getBucketName = () => process.env.R2_BUCKET_NAME || 'college-files';

// Track clock offset between local machine and Cloudflare R2 UTC server clock
let r2ClockOffsetMs = 0;
let lastClockSyncAt = 0;
const CLOCK_SYNC_TTL_MS = 10 * 60 * 1000; // Re-sync every 10 minutes

async function syncR2ClockOffset() {
  const now = Date.now();
  if (lastClockSyncAt > 0 && now - lastClockSyncAt < CLOCK_SYNC_TTL_MS) {
    return r2ClockOffsetMs;
  }
  try {
    const res = await fetch(`https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/`, {
      method: 'HEAD',
    });
    const dateHeader = res.headers.get('date');
    if (dateHeader) {
      const r2Time = new Date(dateHeader).getTime();
      if (!Number.isNaN(r2Time)) {
        r2ClockOffsetMs = r2Time - Date.now();
        lastClockSyncAt = Date.now();
      }
    }
  } catch {
    // Fallback to existing offset if offline check fails
  }
  return r2ClockOffsetMs;
}

async function getSyncedR2Date() {
  await syncR2ClockOffset();
  return new Date(Date.now() + r2ClockOffsetMs);
}

// Memory storage for multer (buffer the file in memory before uploading to R2)
const storage = multer.memoryStorage();
const upload = multer({ storage });

// Helper function to upload to R2
const uploadToR2 = async (buffer, filename, mimetype) => {
  const command = new PutObjectCommand({
    Bucket: getBucketName(),
    Key: filename,
    Body: buffer,
    ContentType: mimetype
  });
  await s3Client.send(command);
  return filename; // The R2 path
};

// Upload WebP thumbnail to R2 with immutable long-lived Cache-Control headers
const uploadThumbnailToR2 = async (buffer, key) => {
  const command = new PutObjectCommand({
    Bucket: getBucketName(),
    Key: key,
    Body: buffer,
    ContentType: 'image/webp',
    CacheControl: 'public, max-age=31536000, immutable',
  });
  await s3Client.send(command);
  return key;
};

// Helper function to get a presigned download URL (forces attachment download with original filename)
const getPresignedUrl = async (filename, originalName = '', mimeType = '') => {
  const signingDate = await getSyncedR2Date();
  const safeName = originalName ? originalName.replace(/["\r\n]/g, '_') : '';
  const command = new GetObjectCommand({
    Bucket: getBucketName(),
    Key: filename,
    ...(safeName ? { ResponseContentDisposition: `attachment; filename="${safeName}"` } : {}),
    ...(mimeType ? { ResponseContentType: mimeType } : {}),
  });
  return await getSignedUrl(s3Client, command, { expiresIn: 3600, signingDate });
};

// Check if an object exists in R2 before returning preview URLs
const checkObjectExistsInR2 = async (key) => {
  if (!key) return false;
  try {
    await s3Client.send(new HeadObjectCommand({
      Bucket: getBucketName(),
      Key: key,
    }));
    return true;
  } catch (err) {
    if (err?.name === 'NotFound' || err?.$metadata?.httpStatusCode === 404) {
      return false;
    }
    throw err;
  }
};

// Presigned URL specifically for inline browser preview (PDF, images)
const getPreviewPresignedUrl = async (key, mimeType, originalName) => {
  const signingDate = await getSyncedR2Date();
  const safeName = (originalName || 'file').replace(/["\r\n]/g, '_');
  const command = new GetObjectCommand({
    Bucket: getBucketName(),
    Key: key,
    ResponseContentDisposition: `inline; filename="${safeName}"`,
    ...(mimeType ? { ResponseContentType: mimeType } : {}),
  });
  return await getSignedUrl(s3Client, command, { expiresIn: 3600, signingDate });
};

// Deterministic daily-bucketed presigned URL for thumbnails:
// Remains identical across requests within the same UTC day so browser cache + CDN edge cache hit 100%,
// while keeping the R2 bucket completely private (7-day signature expiry).
const getThumbnailPresignedUrl = async (key) => {
  if (!key) return null;
  const syncedNow = (await getSyncedR2Date()).getTime();
  const bucketMs = 86400000; // 24 hours
  const signingDate = new Date(Math.floor(syncedNow / bucketMs) * bucketMs);
  const command = new GetObjectCommand({
    Bucket: getBucketName(),
    Key: key,
    ResponseCacheControl: 'public, max-age=31536000, immutable',
    ResponseContentType: 'image/webp',
  });
  return await getSignedUrl(s3Client, command, {
    expiresIn: 604800, // 7 days
    signingDate,
  });
};

// Safely fetch object bytes from R2 for background worker processing
const getObjectBufferFromR2 = async (key, maxBytes = 50 * 1024 * 1024) => {
  const command = new GetObjectCommand({
    Bucket: getBucketName(),
    Key: key,
  });
  const response = await s3Client.send(command);
  if (response.ContentLength && response.ContentLength > maxBytes) {
    if (response.Body && typeof response.Body.destroy === 'function') {
      response.Body.destroy();
    }
    throw new Error(`File exceeds max worker processing size (${maxBytes} bytes)`);
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of response.Body) {
    total += chunk.length;
    if (total > maxBytes) {
      if (typeof response.Body.destroy === 'function') response.Body.destroy();
      throw new Error(`File stream exceeded max worker processing size (${maxBytes} bytes)`);
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
};

// Helper function to delete from R2
const deleteFromR2 = async (filename) => {
  if (!filename) return;
  const command = new DeleteObjectCommand({
    Bucket: getBucketName(),
    Key: filename
  });
  await s3Client.send(command);
};

// List all existing object keys under a prefix in R2 (returns null on error so callers never falsely prune)
const listR2KeysByPrefix = async (prefix) => {
  try {
    const keys = new Set();
    let continuationToken = undefined;
    do {
      const res = await s3Client.send(new ListObjectsV2Command({
        Bucket: getBucketName(),
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }));
      for (const item of res.Contents || []) {
        if (item.Key) keys.add(item.Key);
      }
      continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
    } while (continuationToken);
    return keys;
  } catch (err) {
    console.warn('R2 list prefix warning:', err.message);
    return null;
  }
};

module.exports = {
  upload,
  s3Client,
  uploadToR2,
  uploadThumbnailToR2,
  getPresignedUrl,
  getPreviewPresignedUrl,
  checkObjectExistsInR2,
  listR2KeysByPrefix,
  getThumbnailPresignedUrl,
  getObjectBufferFromR2,
  deleteFromR2,
};
