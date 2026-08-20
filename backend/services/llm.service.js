import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';

/**
 * LLM service — the ONLY place the Anthropic SDK is touched.
 *
 * Provider abstraction (critical requirement): the API key and base URL come
 * exclusively from environment variables. Swapping between the AgentRouter relay
 * (development) and the official Anthropic API (production) is a pure .env change
 * — nothing here is hardcoded.
 *
 *   • ANTHROPIC_BASE_URL set   -> requests go to that relay
 *   • ANTHROPIC_BASE_URL empty -> config maps it to undefined, SDK uses the
 *                                 official https://api.anthropic.com endpoint
 */

let client = null;

/** Lazily build the Anthropic client so the server can boot without a key set. */
function getClient() {
  if (!config.ANTHROPIC_API_KEY) {
    throw new AppError(
      503,
      'LLM provider is not configured. Set ANTHROPIC_API_KEY in the environment.'
    );
  }
  if (!client) {
    client = new Anthropic({
      apiKey: config.ANTHROPIC_API_KEY,
      baseURL: config.ANTHROPIC_BASE_URL, // undefined => official API
    });
  }
  return client;
}

/**
 * Modern Claude models reject a non-default `temperature` with a 400, so we must
 * NOT forward it for them. We only send temperature for models outside this set,
 * and only when the agent has explicitly configured one.
 */
const MODELS_REJECTING_TEMPERATURE = [
  'claude-opus-5',
  'claude-opus-4-8',
  'claude-opus-4-7',
  'claude-opus-4-6',
  'claude-sonnet-5',
  'claude-sonnet-4-6',
  'claude-fable-5',
  'claude-mythos-5',
];

function supportsTemperature(model) {
  return !MODELS_REJECTING_TEMPERATURE.some((m) => model.startsWith(m));
}

/**
 * Stream a chat completion from Claude.
 *
 * @param {object}   opts
 * @param {string}   opts.model          Claude model id
 * @param {string}   opts.system         System prompt (persona + knowledge base)
 * @param {Array}    opts.messages       [{ role: 'user'|'assistant', content: string }]
 * @param {number}   opts.maxTokens      Max output tokens
 * @param {?number}  opts.temperature    Optional; forwarded only when the model supports it
 * @param {function} [opts.onText]       Called with each text delta as it streams
 * @param {AbortSignal} [opts.signal]    Aborts the upstream request if the client disconnects
 * @returns {Promise<{text:string, inputTokens:number, outputTokens:number, totalTokens:number, stopReason:string|null}>}
 */
export async function streamChat({
  model,
  system,
  messages,
  maxTokens,
  temperature = null,
  onText,
  signal,
}) {
  const anthropic = getClient();

  const params = {
    model,
    max_tokens: maxTokens,
    system,
    messages,
  };

  if (temperature != null && supportsTemperature(model)) {
    params.temperature = temperature;
  }

  const stream = anthropic.messages.stream(params, signal ? { signal } : undefined);

  if (typeof onText === 'function') {
    stream.on('text', (delta) => onText(delta));
  }

  // Resolves once the full response has streamed; carries authoritative usage.
  const finalMessage = await stream.finalMessage();

  const text = (finalMessage.content || [])
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('');

  const usage = finalMessage.usage || {};
  const inputTokens = usage.input_tokens || 0;
  const outputTokens = usage.output_tokens || 0;

  return {
    text,
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    stopReason: finalMessage.stop_reason ?? null,
  };
}

export default { streamChat };
