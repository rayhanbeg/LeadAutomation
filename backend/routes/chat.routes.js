import express from 'express';
import { handleChat } from '../controllers/chat.controller.js';
import { chatRateLimiter } from '../middleware/rateLimit.js';

const router = express.Router();

// POST /api/chat — streams the assistant reply via Server-Sent Events.
router.post('/', chatRateLimiter, handleChat);

export default router;
