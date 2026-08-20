import Tenant from '../models/Tenant.js';
import Agent from '../models/Agent.js';
import Conversation from '../models/Conversation.js';
import { streamChat } from '../services/llm.service.js';
import { AppError } from '../middleware/errorHandler.js';
import { config } from '../config/env.js';

// How many past messages to replay as context on each turn.
const CONTEXT_MESSAGE_LIMIT = 20;

// One usage cycle for token metering (~30 days).
const CYCLE_MS = 30 * 24 * 60 * 60 * 1000;

/** Write one SSE event frame: `data: {"type":..,..}\n\n`. */
function sseSend(res, type, data = {}) {
  res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
}

/**
 * POST /api/chat
 * Body: { agentPublicKey, sessionId, message }
 *
 * Streams the assistant's reply back as Server-Sent Events:
 *   { "type": "delta", "text": "..." }   // repeated, as tokens arrive
 *   { "type": "done",  "tokensUsed": N, "tokensRemaining": M }
 *   { "type": "error", "message": "..." }
 *
 * All validation and limit checks happen BEFORE the response switches to SSE, so
 * they can return normal JSON error codes. Once streaming starts, failures are
 * reported as an SSE "error" event instead.
 */
export async function handleChat(req, res, next) {
  try {
    // Accept `agentPublicKey` (spec name) or `publicApiKey` (alias).
    const agentPublicKey = req.body?.agentPublicKey || req.body?.publicApiKey;
    const sessionId = req.body?.sessionId;
    const message = req.body?.message;

    if (!agentPublicKey || !sessionId || typeof message !== 'string' || !message.trim()) {
      throw new AppError(
        400,
        'agentPublicKey, sessionId, and a non-empty message are required.'
      );
    }

    // 1. Resolve the tenant from its public (widget) key.
    const tenant = await Tenant.findOne({ publicApiKey: agentPublicKey });
    if (!tenant) {
      throw new AppError(404, 'Unknown agent key.');
    }

    // 2. Roll the usage cycle over if it has elapsed.
    if (tenant.cycleResetAt && tenant.cycleResetAt.getTime() <= Date.now()) {
      tenant.currentCycleTokensUsed = 0;
      tenant.cycleResetAt = new Date(Date.now() + CYCLE_MS);
      await tenant.save();
    }

    // 3. Enforce account status and token budget.
    if (!tenant.isActive || tenant.subscriptionStatus === 'canceled') {
      throw new AppError(403, 'This account is not active.');
    }
    if (tenant.currentCycleTokensUsed >= tenant.monthlyTokenLimit) {
      throw new AppError(
        429,
        'Monthly usage limit reached for this account. Please try again next cycle.'
      );
    }

    // 4. Pick the tenant's active agent (oldest active one for now).
    const agent = await Agent.findOne({ tenant: tenant._id, isActive: true }).sort({
      createdAt: 1,
    });
    if (!agent) {
      throw new AppError(404, 'No active agent is configured for this account.');
    }

    // 5. Load or create the conversation for this browser session.
    let conversation = await Conversation.findOne({
      tenant: tenant._id,
      agent: agent._id,
      externalSessionId: sessionId,
    });
    if (!conversation) {
      conversation = new Conversation({
        tenant: tenant._id,
        agent: agent._id,
        externalSessionId: sessionId,
        messages: [],
      });
    }

    // 6. Assemble the messages for Claude: recent history + this turn.
    //    Stored history always alternates user/assistant in pairs, so slicing
    //    an even count keeps it starting with a user message (Claude requires
    //    the first message to be from the user).
    const history = conversation.messages
      .slice(-CONTEXT_MESSAGE_LIMIT)
      .map((m) => ({ role: m.role, content: m.content }));
    const userMessage = message.trim();
    const claudeMessages = [...history, { role: 'user', content: userMessage }];

    // Build the system prompt: persona + optional knowledge base.
    let system = agent.systemPrompt;
    if (agent.knowledgeBase && agent.knowledgeBase.trim()) {
      system +=
        `\n\n# Knowledge base\n` +
        `Use the following information to answer questions. ` +
        `If the answer isn't contained here, say you don't know.\n\n` +
        agent.knowledgeBase.trim();
    }

    // 7. Switch the response into SSE mode. After this, report errors via SSE.
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no'); // disable proxy buffering (e.g. nginx)
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    // Abort the upstream Claude call if the browser disconnects.
    const abort = new AbortController();
    const onClientClose = () => abort.abort();
    req.on('close', onClientClose);

    let assistantText = '';
    try {
      const result = await streamChat({
        model: agent.model,
        system,
        messages: claudeMessages,
        maxTokens: agent.maxTokens,
        temperature: agent.temperature,
        signal: abort.signal,
        onText: (delta) => {
          assistantText += delta;
          sseSend(res, 'delta', { text: delta });
        },
      });

      // 8. Persist the exchange and meter token usage on the tenant.
      conversation.messages.push({ role: 'user', content: userMessage, tokensUsed: 0 });
      conversation.messages.push({
        role: 'assistant',
        content: result.text || assistantText,
        tokensUsed: result.totalTokens,
      });
      await conversation.save();

      tenant.currentCycleTokensUsed += result.totalTokens;
      await tenant.save();

      sseSend(res, 'done', {
        tokensUsed: result.totalTokens,
        tokensRemaining: tenant.tokensRemaining(),
      });
      res.end();
    } catch (streamErr) {
      // Client went away mid-stream: nothing to report, just close.
      if (abort.signal.aborted) {
        return res.end();
      }
      console.error('Chat stream error:', streamErr);
      // AppError messages are operator-authored and safe to surface; anything
      // else gets a generic message — except in development, where we expose the
      // real upstream reason (e.g. a provider 401) to aid debugging.
      let clientMessage = 'The assistant failed to respond. Please try again.';
      if (streamErr instanceof AppError) {
        clientMessage = streamErr.message;
      } else if (config.isDevelopment) {
        clientMessage = `[dev] LLM call failed: ${streamErr?.message || streamErr}`;
      }
      sseSend(res, 'error', { message: clientMessage });
      res.end();
    } finally {
      req.off('close', onClientClose);
    }
  } catch (err) {
    // Pre-stream failure: normal JSON error via the global error handler.
    next(err);
  }
}

export default { handleChat };
