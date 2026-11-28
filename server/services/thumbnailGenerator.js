const sharp = require('sharp');
const JSZip = require('jszip');
const { createCanvas } = require('@napi-rs/canvas');

const THUMB_WIDTH = 320;
const THUMB_HEIGHT = 220;
const WEBP_QUALITY = 82;

const CODE_EXTENSIONS = new Set([
  'js', 'jsx', 'ts', 'tsx', 'py', 'java', 'c', 'cpp', 'h', 'hpp',
  'cs', 'go', 'rs', 'php', 'rb', 'html', 'css', 'scss', 'json',
  'xml', 'yaml', 'yml', 'md', 'txt', 'sql', 'sh', 'csv',
]);

/**
 * Classify a file into a thumbnail generation strategy.
 */
function classifyFileForThumbnail(originalName = '', mimeType = '') {
  const ext = (originalName.split('.').pop() || '').toLowerCase();
  const mime = (mimeType || '').toLowerCase();

  if (mime.startsWith('image/') && !mime.includes('svg')) {
    return 'image';
  }
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif'].includes(ext)) {
    return 'image';
  }
  if (mime.includes('pdf') || ext === 'pdf') {
    return 'pdf';
  }
  if (mime.includes('presentation') || mime.includes('powerpoint') || ext === 'pptx' || ext === 'odp') {
    return ext === 'pptx' ? 'pptx' : 'not_applicable';
  }
  if (mime.includes('wordprocessingml') || mime.includes('msword') || ext === 'docx') {
    return ext === 'docx' ? 'docx' : 'not_applicable';
  }
  if (mime.includes('spreadsheetml') || mime.includes('excel') || ext === 'xlsx') {
    return ext === 'xlsx' ? 'xlsx' : 'not_applicable';
  }
  if (CODE_EXTENSIONS.has(ext) || mime.startsWith('text/')) {
    return 'code';
  }
  return 'not_applicable';
}

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
}

function wrapLines(text, maxChars = 42, maxLines = 8) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ');
  const lines = [];
  let current = '';
  for (const w of words) {
    if (!w) continue;
    if ((current + ' ' + w).trim().length <= maxChars) {
      current = (current + ' ' + w).trim();
    } else {
      if (current) lines.push(current);
      current = w.slice(0, maxChars);
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

/**
 * Render an image buffer to 320x220 WebP preserving aspect ratio.
 */
async function generateImageThumbnail(buffer) {
  return sharp(buffer, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize(THUMB_WIDTH, THUMB_HEIGHT, {
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: WEBP_QUALITY })
    .toBuffer();
}

let cachedPdfjs = null;
async function getPdfjs() {
  if (!cachedPdfjs) {
    cachedPdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  }
  return cachedPdfjs;
}

/**
 * Render page 1 of a PDF buffer into a 320x220 WebP thumbnail.
 */
async function generatePdfThumbnail(buffer) {
  const pdfjs = await getPdfjs();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });
  const pdf = await loadingTask.promise;
  try {
    const page = await pdf.getPage(1);
    const baseViewport = page.getViewport({ scale: 1 });
    // Render at 2x target for crisp text before sharp downscale
    const scale = Math.min(
      (THUMB_WIDTH * 2) / baseViewport.width,
      (THUMB_HEIGHT * 2) / baseViewport.height,
      2.0
    );
    const viewport = page.getViewport({ scale: Math.max(scale, 0.5) });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;
    const pngBuffer = canvas.toBuffer('image/png');

    return sharp(pngBuffer)
      .resize(THUMB_WIDTH, THUMB_HEIGHT, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer();
  } finally {
    await pdf.destroy();
  }
}

/**
 * Extract embedded thumbnail or real XML text from PPTX / DOCX / XLSX and render to 320x220 WebP.
 */
async function generateOfficeThumbnail(buffer, kind, originalName) {
  const zip = await JSZip.loadAsync(buffer);

  // 1. Prefer embedded docProps thumbnail if present (e.g. PowerPoint/Word preview)
  const thumbEntry = Object.keys(zip.files).find((k) =>
    /^docProps\/thumbnail\.(jpe?g|png|webp)$/i.test(k)
  );
  if (thumbEntry) {
    const thumbData = await zip.files[thumbEntry].async('nodebuffer');
    if (thumbData && thumbData.length > 200) {
      return generateImageThumbnail(thumbData);
    }
  }

  // 2. Extract authentic first-page text from Office XML
  let heading = originalName.replace(/\.[^.]+$/, '');
  let bodyLines = [];
  let accent = '#FF7A1A';
  let badge = kind.toUpperCase();

  if (kind === 'pptx') {
    accent = '#D24726';
    const slide1 = zip.files['ppt/slides/slide1.xml'];
    if (slide1) {
      const xml = await slide1.async('text');
      const matches = [...xml.matchAll(/<a:t[^>]*>([^<]+)<\/a:t>/g)].map((m) => m[1].trim()).filter(Boolean);
      if (matches.length > 0) {
        heading = matches[0];
        bodyLines = wrapLines(matches.slice(1).join(' · '), 40, 6);
      }
    }
  } else if (kind === 'docx') {
    accent = '#2B579A';
    const docXml = zip.files['word/document.xml'];
    if (docXml) {
      const xml = await docXml.async('text');
      const matches = [...xml.matchAll(/<w:t[^>]*>([^<]+)<\/w:t>/g)].map((m) => m[1].trim()).filter(Boolean);
      if (matches.length > 0) {
        heading = matches[0];
        bodyLines = wrapLines(matches.slice(1).join(' '), 42, 7);
      }
    }
  } else if (kind === 'xlsx') {
    accent = '#217346';
    const shared = zip.files['xl/sharedStrings.xml'];
    if (shared) {
      const xml = await shared.async('text');
      const matches = [...xml.matchAll(/<t[^>]*>([^<]+)<\/t>/g)].map((m) => m[1].trim()).filter(Boolean);
      if (matches.length > 0) {
        heading = matches.slice(0, 3).join(' | ');
        bodyLines = wrapLines(matches.slice(3, 24).join('  |  '), 42, 6);
      }
    }
  }

  if (bodyLines.length === 0) {
    bodyLines = ['Document preview ready', 'Click card to open or download'];
  }

  const titleLines = wrapLines(heading, 30, 2);
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${THUMB_WIDTH}" height="${THUMB_HEIGHT}" viewBox="0 0 ${THUMB_WIDTH} ${THUMB_HEIGHT}">
      <rect width="320" height="220" fill="#FFFFFF"/>
      <rect x="0" y="0" width="320" height="6" fill="${accent}"/>
      <rect x="20" y="18" width="44" height="18" rx="4" fill="${accent}"/>
      <text x="42" y="30" font-family="Arial, sans-serif" font-size="10" font-weight="bold" fill="#FFFFFF" text-anchor="middle">${escapeXml(badge)}</text>
      ${titleLines.map((line, i) =>
        `<text x="20" y="${58 + i * 20}" font-family="Arial, sans-serif" font-size="15" font-weight="bold" fill="#111827">${escapeXml(line)}</text>`
      ).join('')}
      <line x1="20" y1="${66 + titleLines.length * 20}" x2="300" y2="${66 + titleLines.length * 20}" stroke="#E5E7EB" stroke-width="1"/>
      ${bodyLines.map((line, i) =>
        `<text x="20" y="${86 + titleLines.length * 20 + i * 16}" font-family="Arial, sans-serif" font-size="11" fill="#4B5563">${escapeXml(line)}</text>`
      ).join('')}
    </svg>
  `.trim();

  return sharp(Buffer.from(svg))
    .webp({ quality: WEBP_QUALITY })
    .toBuffer();
}

/**
 * Render a dark-themed code/text preview card to 320x220 WebP.
 */
async function generateCodeThumbnail(buffer, originalName) {
  const text = buffer.toString('utf8', 0, Math.min(buffer.length, 2048));
  const lines = text
    .split(/\r?\n/)
    .slice(0, 10)
    .map((l) => l.replace(/\t/g, '  ').slice(0, 44));
  const ext = (originalName.split('.').pop() || 'TXT').toUpperCase();

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${THUMB_WIDTH}" height="${THUMB_HEIGHT}" viewBox="0 0 ${THUMB_WIDTH} ${THUMB_HEIGHT}">
      <rect width="320" height="220" fill="#111214"/>
      <rect x="0" y="0" width="320" height="28" fill="#1A1C20"/>
      <circle cx="16" cy="14" r="4" fill="#EF4444"/>
      <circle cx="29" cy="14" r="4" fill="#F59E0B"/>
      <circle cx="42" cy="14" r="4" fill="#22C55E"/>
      <text x="304" y="18" font-family="monospace" font-size="10" font-weight="bold" fill="#FF7A1A" text-anchor="end">${escapeXml(ext)}</text>
      ${lines.map((line, i) =>
        `<text x="14" y="${48 + i * 16}" font-family="monospace" font-size="10.5" fill="#D1D5DB">${escapeXml(line)}</text>`
      ).join('')}
    </svg>
  `.trim();

  return sharp(Buffer.from(svg))
    .webp({ quality: WEBP_QUALITY })
    .toBuffer();
}

/**
 * Generate a 320x220 WebP thumbnail buffer for any supported file.
 * Returns null if the file format is not applicable for preview.
 */
async function generateThumbnailBuffer(buffer, originalName, mimeType) {
  const kind = classifyFileForThumbnail(originalName, mimeType);
  if (kind === 'not_applicable') return null;
  if (kind === 'image') return generateImageThumbnail(buffer);
  if (kind === 'pdf') return generatePdfThumbnail(buffer);
  if (kind === 'pptx' || kind === 'docx' || kind === 'xlsx') {
    return generateOfficeThumbnail(buffer, kind, originalName);
  }
  if (kind === 'code') return generateCodeThumbnail(buffer, originalName);
  return null;
}

module.exports = {
  classifyFileForThumbnail,
  generateThumbnailBuffer,
  THUMB_WIDTH,
  THUMB_HEIGHT,
};
