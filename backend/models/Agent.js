import mongoose from 'mongoose';

/**
 * An Agent is one configured assistant belonging to a Tenant. A tenant may have
 * several (e.g. "Sales bot", "Support bot"), each with its own persona and
 * model. The widget targets an agent indirectly: the browser sends the tenant's
 * publicApiKey, and the server resolves which agent to use.
 */
const agentSchema = new mongoose.Schema(
  {
    tenant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    // The persona / behavioural instructions sent as the Claude system prompt.
    systemPrompt: {
      type: String,
      required: true,
    },
    // Plain-text knowledge appended to the system prompt for now. (A retrieval
    // layer can replace this later without changing the API contract.)
    knowledgeBase: {
      type: String,
      default: '',
    },
    // Claude model id. Defaults to the current flagship; can be set per-agent
    // to e.g. 'claude-sonnet-5' or 'claude-haiku-4-5' to trade quality for cost.
    // NOTE: never store date-suffixed ids.
    model: {
      type: String,
      default: 'claude-opus-5',
    },
    // Max output tokens per reply. Kept modest for a chat widget.
    maxTokens: {
      type: Number,
      default: 1024,
      min: 1,
    },
    // Optional sampling temperature. Left null by default because the modern
    // Claude models (opus-5 / sonnet-5 / opus-4.x) REJECT a non-default
    // temperature with a 400. The LLM service only forwards this when it is set
    // AND the chosen model supports it; otherwise tone is steered via the prompt.
    temperature: {
      type: Number,
      default: null,
      min: 0,
      max: 1,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

const Agent = mongoose.model('Agent', agentSchema);

export default Agent;
