import dotenv from 'dotenv';

dotenv.config();

export const config = {
  // Server
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT || '5000', 10),

  // Database
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://localhost:27017/ai-agent-saas',

  // LLM provider (Anthropic-compatible).
  // apiKey + baseURL are read ONLY from env so the provider can be swapped
  // (AgentRouter relay <-> official Anthropic API) without touching code.
  // An empty ANTHROPIC_BASE_URL falls back to undefined so the SDK uses the
  // official endpoint — never pass an empty string to the SDK.
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY || '',
  ANTHROPIC_BASE_URL: process.env.ANTHROPIC_BASE_URL || undefined,

  // Per-tenant usage defaults (used when a Tenant doesn't override them)
  DEFAULT_MONTHLY_TOKEN_LIMIT: parseInt(process.env.DEFAULT_MONTHLY_TOKEN_LIMIT || '100000', 10),

  // Flags
  isDevelopment: (process.env.NODE_ENV || 'development') === 'development',
  isProduction: process.env.NODE_ENV === 'production',
};
