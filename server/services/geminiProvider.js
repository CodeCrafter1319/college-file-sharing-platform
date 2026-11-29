const { GoogleGenAI } = require('@google/genai');

const FREE_TIER_MODELS = [
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.8-flash',
  'gemini-3.7-flash',
];

const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-3.6-flash';

// Approximate Gemini Flash pricing per 1M tokens (USD) for cost estimation
const INPUT_COST_PER_1M = 0.10;
const OUTPUT_COST_PER_1M = 0.40;

function isPaidTierEnabled() {
  return String(process.env.GEMINI_PAID_TIER_ENABLED || 'false').toLowerCase() === 'true';
}

function isKillSwitchActive() {
  return String(process.env.AI_KILL_SWITCH || 'false').toLowerCase() === 'true';
}

function assertKillSwitchInactive() {
  if (isKillSwitchActive()) {
    const err = new Error('FileShare AI is temporarily paused by the administrator. Please try again later.');
    err.statusCode = 503;
    err.retryable = false;
    throw err;
  }
}

function assertAllowedModel(modelName) {
  const normalized = String(modelName || '').replace(/^models\//, '').trim();
  if (!isPaidTierEnabled() && !FREE_TIER_MODELS.includes(normalized)) {
    const err = new Error(
      `Model "${normalized}" is blocked because paid Gemini tier is disabled (GEMINI_PAID_TIER_ENABLED=false).`
    );
    err.statusCode = 403;
    err.retryable = false;
    throw err;
  }
  return normalized;
}

// Sliding-window RPM rate-limit queue to stay within free-tier RPM limits
const requestTimestamps = [];
let rpmQueue = Promise.resolve();

function scheduleGeminiRequest(fn) {
  const maxRpm = Math.max(1, parseInt(process.env.GEMINI_MAX_RPM || '15', 10));
  const run = async () => {
    while (true) {
      assertKillSwitchInactive();
      const now = Date.now();
      while (requestTimestamps.length > 0 && now - requestTimestamps[0] >= 60_000) {
        requestTimestamps.shift();
      }
      if (requestTimestamps.length < maxRpm) {
        requestTimestamps.push(now);
        break;
      }
      const waitMs = Math.max(250, 60_000 - (now - requestTimestamps[0]) + 50);
      await new Promise((r) => setTimeout(r, waitMs));
    }
    return fn();
  };

  const next = rpmQueue.then(run, run);
  rpmQueue = next.catch(() => {});
  return next;
}

function estimateCostUsd(inputTokens = 0, outputTokens = 0) {
  return Number(
    ((inputTokens / 1_000_000) * INPUT_COST_PER_1M + (outputTokens / 1_000_000) * OUTPUT_COST_PER_1M).toFixed(6)
  );
}

function normalizeUsage(usageMetadata) {
  const inputTokens = usageMetadata?.promptTokenCount || 0;
  const outputTokens = usageMetadata?.candidatesTokenCount || 0;
  const totalTokens = usageMetadata?.totalTokenCount || inputTokens + outputTokens;
  return {
    inputTokens,
    outputTokens,
    totalTokens,
    estimatedCostUsd: estimateCostUsd(inputTokens, outputTokens),
  };
}

function classifyProviderError(err) {
  if (err?.statusCode === 403 || (err?.statusCode === 503 && err?.retryable === false)) {
    return err;
  }
  const msg = String(err?.message || err || '');
  const status = err?.status || err?.code;
  if (status === 429 || msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.toLowerCase().includes('quota')) {
    const e = new Error('AI rate limit or free-tier quota reached. Please wait a moment and try again.');
    e.statusCode = 429;
    e.retryable = true;
    return e;
  }
  if (status === 503 || msg.includes('503') || msg.includes('UNAVAILABLE')) {
    const e = new Error('AI service is temporarily experiencing high demand. Please retry in a moment.');
    e.statusCode = 503;
    e.retryable = true;
    return e;
  }
  if (status === 404 || msg.includes('404') || msg.includes('NOT_FOUND')) {
    const e = new Error('Selected AI model is temporarily unavailable.');
    e.statusCode = 404;
    e.retryable = true;
    return e;
  }
  if (status === 401 || status === 403 || msg.includes('API_KEY_INVALID')) {
    const e = new Error('AI provider authentication failed. Please check server GEMINI_API_KEY configuration.');
    e.statusCode = 502;
    e.retryable = false;
    return e;
  }
  const e = new Error(msg.slice(0, 300) || 'AI provider request failed.');
  e.statusCode = 502;
  e.retryable = msg.includes('fetch') || msg.includes('timeout') || msg.includes('ECONNRESET');
  return e;
}

async function withModelFallback(primaryModel, fn) {
  assertKillSwitchInactive();
  const safePrimary = assertAllowedModel(primaryModel);
  const candidates = [safePrimary, ...FREE_TIER_MODELS.filter((m) => m !== safePrimary)];
  let lastErr = null;

  for (const candidateModel of candidates) {
    assertAllowedModel(candidateModel);
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const result = await scheduleGeminiRequest(() => fn(candidateModel));
        return { result, usedModel: candidateModel };
      } catch (rawErr) {
        const err = classifyProviderError(rawErr);
        lastErr = err;
        if (!err.retryable) throw err;
        if (err.statusCode === 503 || err.statusCode === 404) {
          // Try next free-tier Flash model immediately on 503/404
          break;
        }
        // Exponential backoff + jitter for 429 / transient network errors
        const jitter = Math.floor(Math.random() * 400);
        const delayMs = 2000 * Math.pow(2, attempt) + jitter;
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }

  throw lastErr;
}

function getClient() {
  assertKillSwitchInactive();
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY is not configured on the server.');
    err.statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({ apiKey });
}

function safeParseJson(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

function normalizeAnalysisSchema(raw = {}) {
  const overview = raw.overview || {};
  const important = raw.importantPoints || {};
  const exam = raw.examPreparation || {};
  const revision = raw.quickRevision || {};

  return {
    overview: {
      title: overview.title || 'Document Study Guide',
      subject: overview.subject || 'Academic Document',
      introduction: overview.introduction || '',
      summary: overview.summary || '',
      topicsCovered: Array.isArray(overview.topicsCovered) ? overview.topicsCovered : [],
      structure: Array.isArray(overview.structure) ? overview.structure : [],
    },
    detailedExplanation: Array.isArray(raw.detailedExplanation)
      ? raw.detailedExplanation.map((item) => ({
          topic: item.topic || item.heading || 'Topic',
          explanation: item.explanation || '',
          example: item.example || '',
          terminology: Array.isArray(item.terminology) ? item.terminology : [],
          pageReference: item.pageReference || item.pageRef || '',
        }))
      : [],
    importantPoints: {
      facts: Array.isArray(important.facts) ? important.facts : Array.isArray(important.keyFacts) ? important.keyFacts : [],
      definitions: Array.isArray(important.definitions) ? important.definitions : [],
      formulas: Array.isArray(important.formulas) ? important.formulas : [],
      comparisons: Array.isArray(important.comparisons) ? important.comparisons : [],
      keyObservations: Array.isArray(important.keyObservations) ? important.keyObservations : [],
    },
    chapterWise: Array.isArray(raw.chapterWise)
      ? raw.chapterWise.map((ch) => ({
          chapterTitle: ch.chapterTitle || 'Chapter',
          summary: ch.summary || '',
          detailedTopics: Array.isArray(ch.detailedTopics) ? ch.detailedTopics : [],
          definitions: Array.isArray(ch.definitions) ? ch.definitions : [],
          keyPoints: Array.isArray(ch.keyPoints) ? ch.keyPoints : [],
          examples: Array.isArray(ch.examples) ? ch.examples : [],
          pageReferences: ch.pageReferences || ch.pageRef || '',
          potentialExamQuestions: Array.isArray(ch.potentialExamQuestions) ? ch.potentialExamQuestions : [],
        }))
      : [],
    examPreparation: {
      disclaimer:
        exam.disclaimer ||
        'AI-generated practice questions grounded in this document, not guaranteed examination questions.',
      twoMarkQuestions: Array.isArray(exam.twoMarkQuestions) ? exam.twoMarkQuestions : [],
      fiveMarkQuestions: Array.isArray(exam.fiveMarkQuestions) ? exam.fiveMarkQuestions : [],
      eightTenMarkQuestions: Array.isArray(exam.eightTenMarkQuestions) ? exam.eightTenMarkQuestions : [],
      comparisonQuestions: Array.isArray(exam.comparisonQuestions) ? exam.comparisonQuestions : [],
      mcqs: Array.isArray(exam.mcqs)
        ? exam.mcqs.map((m) => ({
            question: m.question || '',
            options: Array.isArray(m.options) ? m.options : [],
            correctAnswer: m.correctAnswer || m.correctOption || '',
            explanation: m.explanation || '',
          }))
        : [],
    },
    quickRevision: {
      shortNotes: Array.isArray(revision.shortNotes) ? revision.shortNotes : [],
      formulaSheet: Array.isArray(revision.formulaSheet) ? revision.formulaSheet : [],
      keyDifferences: Array.isArray(revision.keyDifferences) ? revision.keyDifferences : [],
      lastMinuteSummary: revision.lastMinuteSummary || '',
    },
  };
}

async function generateStructuredAnalysis({ fileName, extractedText, totalPages, model = DEFAULT_MODEL }) {
  const ai = getClient();

  const prompt = `You are FileShare AI, an expert academic study assistant.
Analyze the following document ("${fileName}", ${totalPages || 1} pages/sections) and return ONLY valid JSON (no markdown fences) with this exact schema:
{
  "overview": {
    "title": "string",
    "subject": "string",
    "introduction": "string (clear 2-3 sentence intro)",
    "summary": "string (comprehensive summary grounded in the document)",
    "topicsCovered": ["string"],
    "structure": ["string (chapters/units identified)"]
  },
  "detailedExplanation": [
    {
      "topic": "string",
      "explanation": "string (clear step-by-step explanation in simple language)",
      "example": "string (optional concrete example from or aligned with the document)",
      "terminology": ["string (key terms explained)"],
      "pageReference": "string (e.g. 'Pages 1-3' or 'Slide 2')"
    }
  ],
  "importantPoints": {
    "facts": ["string"],
    "definitions": [{ "term": "string", "definition": "string" }],
    "formulas": ["string"],
    "comparisons": [{ "title": "string", "points": ["string"] }],
    "keyObservations": ["string"]
  },
  "chapterWise": [
    {
      "chapterTitle": "string",
      "summary": "string",
      "detailedTopics": ["string"],
      "definitions": [{ "term": "string", "definition": "string" }],
      "keyPoints": ["string"],
      "examples": ["string"],
      "pageReferences": "string",
      "potentialExamQuestions": ["string"]
    }
  ],
  "examPreparation": {
    "disclaimer": "AI-generated practice questions grounded in this document, not guaranteed examination questions.",
    "twoMarkQuestions": [{ "question": "string", "answer": "string" }],
    "fiveMarkQuestions": [{ "question": "string", "answer": "string" }],
    "eightTenMarkQuestions": [{ "question": "string", "answer": "string" }],
    "comparisonQuestions": [{ "question": "string", "answer": "string" }],
    "mcqs": [
      {
        "question": "string",
        "options": ["A) ...", "B) ...", "C) ...", "D) ..."],
        "correctAnswer": "must exactly match one of the options strings above",
        "explanation": "string"
      }
    ]
  },
  "quickRevision": {
    "shortNotes": ["string"],
    "formulaSheet": ["string"],
    "keyDifferences": ["string"],
    "lastMinuteSummary": "string"
  }
}

Strict rules:
- Ground ALL content strictly in the provided document text. Do not invent facts not present in the document.
- Preserve page/slide references like [Page X] or [Slide X] wherever visible.
- Make explanations clear and thorough so students can study without constantly reopening the document.
- Generate at least 5 MCQs, 4 two-mark, 3 five-mark, and 2 eight/ten-mark grounded questions where the document has enough material.

DOCUMENT CONTENT:
${extractedText}`;

  const { result: response, usedModel } = await withModelFallback(model, (candidateModel) =>
    ai.models.generateContent({
      model: candidateModel,
      contents: prompt,
      config: {
        temperature: 0.25,
        responseMimeType: 'application/json',
      },
    })
  );

  const parsed = normalizeAnalysisSchema(safeParseJson(response.text));
  const usage = normalizeUsage(response.usageMetadata);
  return { analysis: parsed, usage, model: usedModel, provider: 'gemini' };
}

async function extractTextWithOCR({ pageImages, fileName, model = DEFAULT_MODEL }) {
  const ai = getClient();
  const parts = [
    {
      text: `Extract all readable text, headings, formulas, and tables from these scanned pages of "${fileName}". Prefix each page clearly with [Page N]. Return plain text only.`,
    },
    ...pageImages.map((img) => ({
      inlineData: {
        mimeType: img.mimeType || 'image/webp',
        data: img.buffer.toString('base64'),
      },
    })),
  ];

  const { result: response } = await withModelFallback(model, (candidateModel) =>
    ai.models.generateContent({
      model: candidateModel,
      contents: [{ role: 'user', parts }],
      config: { temperature: 0.1 },
    })
  );

  return {
    text: response.text || '',
    usage: normalizeUsage(response.usageMetadata),
  };
}

async function streamChatResponse({
  systemInstruction,
  contents,
  onChunk,
  model = DEFAULT_MODEL,
}) {
  const ai = getClient();

  const { result: stream, usedModel } = await withModelFallback(model, (candidateModel) =>
    ai.models.generateContentStream({
      model: candidateModel,
      contents,
      config: {
        systemInstruction,
        temperature: 0.35,
      },
    })
  );

  let fullText = '';
  let lastUsageMetadata = null;

  for await (const chunk of stream) {
    const text = chunk?.text || '';
    if (text) {
      fullText += text;
      if (onChunk) onChunk(text);
    }
    if (chunk?.usageMetadata) {
      lastUsageMetadata = chunk.usageMetadata;
    }
  }

  return {
    fullText,
    usage: normalizeUsage(lastUsageMetadata),
    model: usedModel,
    provider: 'gemini',
  };
}

async function summarizeConversation({ existingSummary, messagesToSummarize, model = DEFAULT_MODEL }) {
  const ai = getClient();
  const transcript = messagesToSummarize
    .map((m) => `${m.sender === 'user' ? 'Student' : 'AI'}: ${m.message}`)
    .join('\n');

  const prompt = `Update the rolling study conversation summary concisely (max 180 words), preserving key topics discussed, student questions, and agreed definitions/answers.
Existing summary: ${existingSummary || 'None'}

Recent messages to fold in:
${transcript}`;

  const { result: response } = await withModelFallback(model, (candidateModel) =>
    ai.models.generateContent({
      model: candidateModel,
      contents: prompt,
      config: { temperature: 0.2 },
    })
  );

  return {
    summary: (response.text || existingSummary || '').trim(),
    usage: normalizeUsage(response.usageMetadata),
  };
}

module.exports = {
  providerName: 'gemini',
  defaultModel: DEFAULT_MODEL,
  FREE_TIER_MODELS,
  isPaidTierEnabled,
  isKillSwitchActive,
  assertKillSwitchInactive,
  assertAllowedModel,
  generateStructuredAnalysis,
  extractTextWithOCR,
  streamChatResponse,
  summarizeConversation,
};
