const geminiProvider = require('./geminiProvider');

const PROVIDERS = {
  gemini: geminiProvider,
  // Future providers (OpenAI, Anthropic Claude) can be registered here
  // without modifying routes, workers, or frontend components.
};

function getAIProvider(name = process.env.AI_PROVIDER || 'gemini') {
  const key = String(name || 'gemini').toLowerCase().trim();
  const provider = PROVIDERS[key];
  if (!provider) {
    throw new Error(`Unsupported AI provider: "${name}". Configured providers: ${Object.keys(PROVIDERS).join(', ')}`);
  }
  return provider;
}

module.exports = { getAIProvider, SUPPORTED_PROVIDERS: Object.keys(PROVIDERS) };
