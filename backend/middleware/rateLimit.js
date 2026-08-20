import { rateLimit, ipKeyGenerator } from 'express-rate-limit';

/**
 * Per-session (falling back to per-IP) rate limiter for the chat endpoint.
 *
 * Because the widget is embedded on third-party sites and there is no auth, the
 * cheapest way to abuse it is to hammer a single agent key and drive up token
 * cost. We throttle each browser session (its localStorage sessionId), and fall
 * back to the client IP when no sessionId is present.
 *
 * NOTE: keying on req.body.sessionId requires body parsing to run first — it
 * does, because express.json() is registered app-wide before the routes.
 */
export const chatRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  limit: 20, // max 20 messages per session/IP per minute
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => {
    const sessionId = req.body?.sessionId;
    if (sessionId) return `sess:${sessionId}`;
    // ipKeyGenerator normalizes IPv6 addresses into a safe bucket.
    return ipKeyGenerator(req.ip);
  },
  handler: (req, res) => {
    res.status(429).json({
      error: 'Too many messages. Please slow down and try again shortly.',
    });
  },
});

export default chatRateLimiter;
