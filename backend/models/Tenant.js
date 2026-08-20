import mongoose from 'mongoose';
import crypto from 'crypto';

/**
 * A Tenant is a paying company on the platform. Its `publicApiKey` is the
 * identity a widget presents from the browser — it is NOT a secret (it ships
 * inside the embed <script>), so the server treats it only as a lookup key and
 * enforces every limit itself. There is no per-user auth in this phase.
 */
const tenantSchema = new mongoose.Schema(
  {
    companyName: {
      type: String,
      required: true,
      trim: true,
    },
    contactEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    // Public, non-secret identifier embedded in the client's widget snippet.
    publicApiKey: {
      type: String,
      required: true,
      unique: true,
      index: true,
      default: () => `pk_live_${crypto.randomBytes(24).toString('hex')}`,
    },
    subscriptionStatus: {
      type: String,
      enum: ['trialing', 'active', 'past_due', 'canceled'],
      default: 'trialing',
    },
    // Usage metering (tokens = Claude input + output tokens).
    monthlyTokenLimit: {
      type: Number,
      default: 100000,
      min: 0,
    },
    currentCycleTokensUsed: {
      type: Number,
      default: 0,
      min: 0,
    },
    // When the current usage cycle resets. Defaults to ~30 days out.
    cycleResetAt: {
      type: Date,
      default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
    // Master on/off switch for the whole tenant (billing/admin driven).
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

/** True when the tenant is allowed to serve chat traffic right now. */
tenantSchema.methods.canServe = function canServe() {
  if (!this.isActive) return false;
  if (this.subscriptionStatus === 'canceled') return false;
  return this.currentCycleTokensUsed < this.monthlyTokenLimit;
};

/** Tokens remaining in the current cycle (never negative). */
tenantSchema.methods.tokensRemaining = function tokensRemaining() {
  return Math.max(0, this.monthlyTokenLimit - this.currentCycleTokensUsed);
};

const Tenant = mongoose.model('Tenant', tenantSchema);

export default Tenant;
