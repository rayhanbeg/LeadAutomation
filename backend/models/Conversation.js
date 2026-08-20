import mongoose from 'mongoose';

/**
 * One message in a conversation. `tokensUsed` records the token cost attributed
 * to producing that message (0 for user messages; the exchange's input+output
 * total is recorded on the assistant message).
 */
const messageSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true,
    },
    content: {
      type: String,
      required: true,
    },
    tokensUsed: {
      type: Number,
      default: 0,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

/**
 * A Conversation is the running message history for one visitor session
 * (identified by the browser-generated `externalSessionId`) talking to one
 * Agent. Loaded-or-created on each incoming chat request.
 */
const conversationSchema = new mongoose.Schema(
  {
    tenant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    agent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Agent',
      required: true,
      index: true,
    },
    // Browser session id (persisted in the visitor's localStorage by the widget).
    externalSessionId: {
      type: String,
      required: true,
    },
    messages: {
      type: [messageSchema],
      default: [],
    },
  },
  { timestamps: true }
);

// Fast load-or-create for a given visitor session against a given agent.
conversationSchema.index(
  { tenant: 1, agent: 1, externalSessionId: 1 },
  { unique: true }
);

const Conversation = mongoose.model('Conversation', conversationSchema);

export default Conversation;
