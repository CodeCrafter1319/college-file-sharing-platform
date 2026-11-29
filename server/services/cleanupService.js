const fs = require('fs');
const path = require('path');
const { deleteFromR2 } = require('./storageService');

const File = require('../models/File');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const Activity = require('../models/Activity');
const DocumentAnalysis = require('../models/DocumentAnalysis');
const DocumentChunk = require('../models/DocumentChunk');
const AnalysisJob = require('../models/AnalysisJob');
const AIConversation = require('../models/AIConversation');
const AIMessage = require('../models/AIMessage');

async function safeDeleteStorageKey(key) {
  if (!key) return;
  try {
    await deleteFromR2(key);
  } catch (err) {
    console.warn('R2 deletion warning:', err.message);
  }
  const localCandidate = path.join(__dirname, '..', 'uploads', path.basename(key));
  if (fs.existsSync(localCandidate)) {
    await fs.promises.unlink(localCandidate).catch(() => {});
  }
}

async function deleteFileAndAssets(file) {
  if (!file) return;

  const r2Keys = [file.storageKey, file.thumbnailKey].filter(Boolean);
  const analyses = await DocumentAnalysis.find({ fileId: file._id }).lean();
  for (const a of analyses) {
    if (a.extractedTextKey) r2Keys.push(a.extractedTextKey);
  }

  for (const key of r2Keys) {
    await safeDeleteStorageKey(key);
  }

  const convIds = await AIConversation.find({ fileId: file._id }).distinct('_id');
  await Promise.all([
    DocumentChunk.deleteMany({ fileId: file._id }),
    AnalysisJob.deleteMany({ fileId: file._id }),
    DocumentAnalysis.deleteMany({ fileId: file._id }),
    ...(convIds.length > 0 ? [AIMessage.deleteMany({ conversationId: { $in: convIds } })] : []),
    AIConversation.deleteMany({ fileId: file._id }),
    Activity.deleteMany({ fileId: file._id }),
    File.deleteOne({ _id: file._id }),
  ]);
}

async function deleteGroupAndAllAssets(groupId) {
  const groupFiles = await File.find({ groupId }).lean();
  for (const file of groupFiles) {
    await deleteFileAndAssets(file);
  }

  const groupConvIds = await AIConversation.find({ groupId }).distinct('_id');
  await Promise.all([
    File.deleteMany({ groupId }),
    DocumentChunk.deleteMany({ fileId: { $in: groupFiles.map((f) => f._id) } }),
    AnalysisJob.deleteMany({ groupId }),
    DocumentAnalysis.deleteMany({ groupId }),
    ...(groupConvIds.length > 0 ? [AIMessage.deleteMany({ conversationId: { $in: groupConvIds } })] : []),
    AIConversation.deleteMany({ groupId }),
    GroupMember.deleteMany({ groupId }),
    Activity.deleteMany({ groupId }),
    Group.deleteOne({ _id: groupId }),
  ]);
}

module.exports = {
  safeDeleteStorageKey,
  deleteFileAndAssets,
  deleteGroupAndAllAssets,
};
