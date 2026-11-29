const AIUsage = require('../models/AIUsage');
const GlobalAIUsage = require('../models/GlobalAIUsage');

function getTodayDateKey() {
    return new Date().toISOString().slice(0, 10);
}

function isKillSwitchActive() {
    return String(process.env.AI_KILL_SWITCH || 'false').toLowerCase() === 'true';
}

function assertAIEnabled() {
    if (isKillSwitchActive()) {
        const err = new Error('FileShare AI is temporarily paused by the administrator. Please try again later.');
        err.status = 503;
        throw err;
    }
}

function getLimits() {
    return {
        userDailyRequests: Math.max(1, parseInt(process.env.AI_DAILY_USER_LIMIT || '50', 10)),
        userDailyTokens: Math.max(1000, parseInt(process.env.AI_DAILY_USER_TOKEN_LIMIT || '250000', 10)),
        globalDailyRequests: Math.max(1, parseInt(process.env.AI_GLOBAL_DAILY_REQUEST_LIMIT || '500', 10)),
        globalDailyTokens: Math.max(1000, parseInt(process.env.AI_GLOBAL_DAILY_TOKEN_LIMIT || '2000000', 10)),
    };
}

async function checkLimitsOnly(userId) {
    assertAIEnabled();
    const dateKey = getTodayDateKey();
    const limits = getLimits();

    const [userUsage, globalUsage] = await Promise.all([
        AIUsage.findOne({ userId, dateKey }).lean(),
        GlobalAIUsage.findOne({ dateKey }).lean(),
    ]);

    if (globalUsage && globalUsage.requestCount >= limits.globalDailyRequests) {
        const err = new Error(
            `Global daily AI request limit (${limits.globalDailyRequests}) has been reached. Please try again tomorrow.`
        );
        err.status = 429;
        throw err;
    }

    if (globalUsage && globalUsage.totalTokens >= limits.globalDailyTokens) {
        const err = new Error(
            `Global daily AI token budget (${limits.globalDailyTokens.toLocaleString()} tokens) has been reached. Please try again tomorrow.`
        );
        err.status = 429;
        throw err;
    }

    if (userUsage && userUsage.requestCount >= limits.userDailyRequests) {
        const err = new Error(
            `Daily AI request limit reached (${userUsage.requestCount}/${limits.userDailyRequests} requests used today). Your limit resets tomorrow.`
        );
        err.status = 429;
        throw err;
    }

    if (userUsage && userUsage.totalTokens >= limits.userDailyTokens) {
        const err = new Error(
            `Daily AI token limit reached (${userUsage.totalTokens.toLocaleString()}/${limits.userDailyTokens.toLocaleString()} tokens used today). Your limit resets tomorrow.`
        );
        err.status = 429;
        throw err;
    }

    return { dateKey, limits, userUsage, globalUsage };
}

async function checkAndReserveUsage(userId, kind = 'chat') {
    const { dateKey } = await checkLimitsOnly(userId);
    const inc = { requestCount: 1 };
    if (kind === 'analysis') inc.analysisRequests = 1;
    else inc.chatRequests = 1;

    await Promise.all([
        AIUsage.findOneAndUpdate({ userId, dateKey }, { $inc: inc }, { upsert: true, new: true }),
        GlobalAIUsage.findOneAndUpdate({ dateKey }, { $inc: inc }, { upsert: true, new: true }),
    ]);
}

async function recordTokenUsage(userId, usage) {
    if (!usage) return;
    const dateKey = getTodayDateKey();
    const inc = {
        inputTokens: usage.inputTokens || 0,
        outputTokens: usage.outputTokens || 0,
        totalTokens: usage.totalTokens || 0,
        estimatedCostUsd: usage.estimatedCostUsd || 0,
    };

    const ops = [GlobalAIUsage.findOneAndUpdate({ dateKey }, { $inc: inc }, { upsert: true })];
    if (userId) {
        ops.push(AIUsage.findOneAndUpdate({ userId, dateKey }, { $inc: inc }, { upsert: true }));
    }
    await Promise.all(ops);
}

async function getUserUsageSummary(userId) {
    const dateKey = getTodayDateKey();
    const limits = getLimits();
    const [userUsage, globalUsage] = await Promise.all([
        AIUsage.findOne({ userId, dateKey }).lean(),
        GlobalAIUsage.findOne({ dateKey }).lean(),
    ]);

    return {
        dateKey,
        killSwitchActive: isKillSwitchActive(),
        paidTierEnabled: String(process.env.GEMINI_PAID_TIER_ENABLED || 'false').toLowerCase() === 'true',
        limits,
        user: {
            requestCount: userUsage?.requestCount || 0,
            analysisRequests: userUsage?.analysisRequests || 0,
            chatRequests: userUsage?.chatRequests || 0,
            inputTokens: userUsage?.inputTokens || 0,
            outputTokens: userUsage?.outputTokens || 0,
            totalTokens: userUsage?.totalTokens || 0,
            estimatedCostUsd: userUsage?.estimatedCostUsd || 0,
        },
        global: {
            requestCount: globalUsage?.requestCount || 0,
            totalTokens: globalUsage?.totalTokens || 0,
            estimatedCostUsd: globalUsage?.estimatedCostUsd || 0,
        },
    };
}

module.exports = {
    getTodayDateKey,
    isKillSwitchActive,
    assertAIEnabled,
    getLimits,
    checkLimitsOnly,
    checkAndReserveUsage,
    recordTokenUsage,
    getUserUsageSummary,
};
