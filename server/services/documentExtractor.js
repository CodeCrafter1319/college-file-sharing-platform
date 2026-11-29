const path = require('path');
const mammoth = require('mammoth');
const JSZip = require('jszip');
const XLSX = require('xlsx');
const sharp = require('sharp');
const { createCanvas } = require('@napi-rs/canvas');

const SUPPORTED_AI_EXTENSIONS = new Set([
    'pdf',
    'doc',
    'docx',
    'ppt',
    'pptx',
    'txt',
    'xls',
    'xlsx',
]);

function getExtension(fileName = '') {
    return path.extname(fileName).replace('.', '').toLowerCase();
}

function isSupportedAIFile(fileName = '', mimeType = '') {
    const ext = getExtension(fileName);
    if (SUPPORTED_AI_EXTENSIONS.has(ext)) return true;
    const lowerMime = (mimeType || '').toLowerCase();
    return (
        lowerMime.includes('pdf') ||
        lowerMime.includes('wordprocessingml') ||
        lowerMime.includes('msword') ||
        lowerMime.includes('presentationml') ||
        lowerMime.includes('ms-powerpoint') ||
        lowerMime.includes('spreadsheetml') ||
        lowerMime.includes('ms-excel') ||
        lowerMime === 'text/plain'
    );
}

function detectSectionTitle(text, fallback = '') {
    const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
    for (const line of lines.slice(0, 6)) {
        if (
            /^(?:chapter|unit|module|section|part|topic)\s+[\divx]+/i.test(line) ||
            /^#{1,3}\s+/.test(line) ||
            (line.length >= 4 && line.length <= 70 && /^[A-Z0-9\s:,\-&()]+$/.test(line) && /[A-Z]{2,}/.test(line))
        ) {
            return line.replace(/^#{1,3}\s+/, '').slice(0, 120);
        }
    }
    return fallback;
}

function htmlToStructuredText(html = '') {
    return html
        .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, _lvl, inner) => `\n## ${inner.replace(/<[^>]+>/g, ' ').trim()}\n`)
        .replace(/<tr[^>]*>([\s\S]*?)<\/tr>/gi, (_, row) => {
            const cells = [];
            row.replace(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi, (_m, cell) => {
                cells.push(cell.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
                return '';
            });
            return cells.length ? `\n| ${cells.join(' | ')} |` : '';
        })
        .replace(/<\/(p|div|li|br|h[1-6])>/gi, '\n')
        .replace(/<li[^>]*>/gi, '\n- ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function extractReadableBinaryStrings(buffer) {
    const asciiMatches = buffer.toString('latin1').match(/[\x20-\x7E\r\n\t]{6,}/g) || [];
    const utf16Matches = buffer.toString('utf16le').match(/[\x20-\x7E\r\n\t]{6,}/g) || [];
    const combined = [...asciiMatches, ...utf16Matches]
        .map((s) => s.replace(/\s+/g, ' ').trim())
        .filter((s) => /[a-zA-Z]{3,}/.test(s));
    return [...new Set(combined)].join('\n');
}

async function renderPdfPageToWebp(page, scale = 1.5) {
    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(Math.max(1, Math.floor(viewport.width)), Math.max(1, Math.floor(viewport.height)));
    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport }).promise;
    const pngBuffer = canvas.toBuffer('image/png');
    return sharp(pngBuffer)
        .resize({ width: 1200, withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();
}

async function extractPdf(buffer, fileName, aiProvider) {
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjsLib.getDocument({
        data: new Uint8Array(buffer),
        verbosity: 0,
        useSystemFonts: true,
    });
    const pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages || 1;

    const pages = [];
    const lowTextPageNumbers = [];
    let currentSection = '';

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        const page = await pdfDoc.getPage(pageNum);
        const textContent = await page.getTextContent();
        let lastY = null;
        const parts = [];
        for (const item of textContent.items || []) {
            if (!item.str) continue;
            const y = item.transform ? item.transform[5] : null;
            if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
                parts.push('\n');
            }
            parts.push(item.str);
            parts.push(' ');
            lastY = y;
        }
        const pageText = parts.join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
        currentSection = detectSectionTitle(pageText, currentSection);
        pages.push({
            pageNumber: pageNum,
            sectionTitle: currentSection,
            text: pageText,
        });
        if (pageText.length < 45) {
            lowTextPageNumbers.push(pageNum);
        }
    }

    let ocrUsed = false;
    const avgCharsPerPage = pages.reduce((sum, p) => sum + p.text.length, 0) / Math.max(1, totalPages);

    // Run OCR fallback if the PDF appears scanned or has sparse text pages
    if (aiProvider && typeof aiProvider.extractTextWithOCR === 'function' && (avgCharsPerPage < 80 || lowTextPageNumbers.length > 0)) {
        const targetOcrPages = (avgCharsPerPage < 80 ? pages.map((p) => p.pageNumber) : lowTextPageNumbers).slice(0, 15);
        const batchSize = 5;
        for (let i = 0; i < targetOcrPages.length; i += batchSize) {
            const batchNums = targetOcrPages.slice(i, i + batchSize);
            const pageImages = [];
            for (const pageNum of batchNums) {
                try {
                    const page = await pdfDoc.getPage(pageNum);
                    const webp = await renderPdfPageToWebp(page, 1.5);
                    pageImages.push({ pageNumber: pageNum, buffer: webp, mimeType: 'image/webp' });
                } catch {
                    // Skip unrenderable page gracefully
                }
            }
            if (pageImages.length > 0) {
                try {
                    const ocrResult = await aiProvider.extractTextWithOCR({
                        pageImages,
                        fileName: `${fileName} (pages ${batchNums.join(', ')})`,
                    });
                    if (ocrResult?.text) {
                        ocrUsed = true;
                        const firstTarget = pages.find((p) => p.pageNumber === batchNums[0]);
                        if (firstTarget) {
                            firstTarget.text = [firstTarget.text, ocrResult.text].filter(Boolean).join('\n');
                            firstTarget.sectionTitle = detectSectionTitle(firstTarget.text, firstTarget.sectionTitle);
                        }
                    }
                } catch {
                    // Continue with whatever text was extracted
                }
            }
        }
    }

    return { pages, totalPages, ocrUsed };
}

async function extractDocx(buffer) {
    const htmlRes = await mammoth.convertToHtml({ buffer });
    let text = htmlToStructuredText(htmlRes.value || '');
    if (!text || text.length < 20) {
        const rawRes = await mammoth.extractRawText({ buffer });
        text = (rawRes.value || '').trim();
    }
    return paginateText(text, 3000);
}

async function extractPptx(buffer) {
    const zip = await JSZip.loadAsync(buffer);
    const slideFiles = Object.keys(zip.files)
        .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
        .sort((a, b) => {
            const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
            const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
            return na - nb;
        });

    const pages = [];
    for (let i = 0; i < slideFiles.length; i++) {
        const xml = await zip.files[slideFiles[i]].async('string');
        const paragraphs = xml.match(/<a:p\b[\s\S]*?<\/a:p>/g) || [];
        const lines = paragraphs
            .map((p) => {
                const texts = [...p.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)].map((m) => m[1]);
                return texts.join('').trim();
            })
            .filter(Boolean);
        const slideText = lines.join('\n').trim();
        pages.push({
            pageNumber: i + 1,
            sectionTitle: lines[0]?.slice(0, 120) || `Slide ${i + 1}`,
            text: slideText,
        });
    }

    return { pages, totalPages: pages.length || 1, ocrUsed: false };
}

function extractSpreadsheet(buffer) {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const pages = [];
    workbook.SheetNames.forEach((sheetName, idx) => {
        const sheet = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }).slice(0, 400);
        const markdownRows = rows
            .filter((r) => Array.isArray(r) && r.some((cell) => String(cell).trim() !== ''))
            .map((r) => `| ${r.map((c) => String(c).replace(/\|/g, '/').trim()).join(' | ')} |`);
        pages.push({
            pageNumber: idx + 1,
            sectionTitle: `Sheet: ${sheetName}`,
            text: markdownRows.join('\n'),
        });
    });
    return { pages, totalPages: pages.length || 1, ocrUsed: false };
}

function paginateText(fullText, charsPerPage = 3000) {
    const cleaned = (fullText || '').trim();
    if (!cleaned) return { pages: [], totalPages: 0, ocrUsed: false };

    const paragraphs = cleaned.split(/\n{2,}/);
    const pages = [];
    let current = '';
    let currentSection = '';
    let pageNumber = 1;

    for (const para of paragraphs) {
        if ((current + '\n\n' + para).length > charsPerPage && current.length > 0) {
            currentSection = detectSectionTitle(current, currentSection);
            pages.push({ pageNumber, sectionTitle: currentSection, text: current.trim() });
            pageNumber += 1;
            current = para;
        } else {
            current = current ? `${current}\n\n${para}` : para;
        }
    }
    if (current.trim()) {
        currentSection = detectSectionTitle(current, currentSection);
        pages.push({ pageNumber, sectionTitle: currentSection, text: current.trim() });
    }

    return { pages, totalPages: pages.length || 1, ocrUsed: false };
}

async function extractDocument(buffer, fileName, mimeType, aiProvider = null) {
    const ext = getExtension(fileName);
    let result;

    if (ext === 'pdf' || (mimeType || '').includes('pdf')) {
        result = await extractPdf(buffer, fileName, aiProvider);
    } else if (ext === 'docx' || (mimeType || '').includes('wordprocessingml')) {
        result = await extractDocx(buffer);
    } else if (ext === 'doc' || (mimeType || '').includes('msword')) {
        const text = extractReadableBinaryStrings(buffer);
        if (text.length < 80) {
            throw new Error('Legacy .doc file could not be parsed cleanly. Please convert to .docx or .pdf.');
        }
        result = paginateText(text, 3000);
    } else if (ext === 'pptx' || (mimeType || '').includes('presentationml')) {
        result = await extractPptx(buffer);
    } else if (ext === 'ppt' || (mimeType || '').includes('ms-powerpoint')) {
        try {
            result = await extractPptx(buffer);
        } catch {
            const text = extractReadableBinaryStrings(buffer);
            if (text.length < 80) {
                throw new Error('Legacy .ppt file could not be parsed cleanly. Please convert to .pptx or .pdf.');
            }
            result = paginateText(text, 2500);
        }
    } else if (ext === 'xlsx' || ext === 'xls' || (mimeType || '').includes('spreadsheet') || (mimeType || '').includes('excel')) {
        result = extractSpreadsheet(buffer);
    } else if (ext === 'txt' || (mimeType || '').startsWith('text/')) {
        result = paginateText(buffer.toString('utf8'), 3000);
    } else {
        throw new Error(`Unsupported file format for AI analysis: ${ext || mimeType}`);
    }

    const nonEmptyPages = (result.pages || []).filter((p) => (p.text || '').trim().length > 0);
    if (nonEmptyPages.length === 0) {
        throw new Error('No readable text could be extracted from this document.');
    }

    const fullText = nonEmptyPages
        .map((p) => `[Page ${p.pageNumber}${p.sectionTitle ? ` - ${p.sectionTitle}` : ''}]\n${p.text}`)
        .join('\n\n');

    return {
        pages: nonEmptyPages,
        fullText,
        totalPages: result.totalPages || nonEmptyPages.length,
        ocrUsed: Boolean(result.ocrUsed),
    };
}

function chunkDocumentPages(pages, { targetSize = 1100, overlap = 150 } = {}) {
    const chunks = [];
    let chunkIndex = 0;

    for (const page of pages) {
        const text = (page.text || '').trim();
        if (!text) continue;

        let start = 0;
        while (start < text.length) {
            let end = Math.min(text.length, start + targetSize);
            if (end < text.length) {
                const breakIdx = text.lastIndexOf('\n', end);
                if (breakIdx > start + targetSize * 0.5) {
                    end = breakIdx;
                } else {
                    const spaceIdx = text.lastIndexOf(' ', end);
                    if (spaceIdx > start + targetSize * 0.5) {
                        end = spaceIdx;
                    }
                }
            }

            const slice = text.slice(start, end).trim();
            if (slice.length > 0) {
                chunks.push({
                    chunkIndex,
                    pageNumber: page.pageNumber || 1,
                    sectionTitle: page.sectionTitle || '',
                    content: slice,
                });
                chunkIndex += 1;
            }

            if (end >= text.length) break;
            start = Math.max(end - overlap, start + 1);
        }
    }

    return chunks;
}

module.exports = {
    SUPPORTED_AI_EXTENSIONS,
    isSupportedAIFile,
    extractDocument,
    chunkDocumentPages,
};
