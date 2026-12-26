import express from 'express';
import { query } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { moderateChatMessage } from '../lib/ai.js';
import { broadcast } from '../ws.js';

const router = express.Router();

// Sliding-window rate limit: max 5 messages per user per 10 seconds
const WINDOW_MS = 10000;
const MAX_MESSAGES = 5;
const userMessageTimestamps = new Map();

function checkRateLimit(userId) {
  const now = Date.now();
  const prev = userMessageTimestamps.get(userId) || [];
  const recent = prev.filter((ts) => now - ts < WINDOW_MS);

  if (recent.length >= MAX_MESSAGES) {
    userMessageTimestamps.set(userId, recent);
    return false;
  }

  recent.push(now);
  userMessageTimestamps.set(userId, recent);
  return true;
}

// GET /api/matches/:id/chat (helper to load recent chat history on page load)
router.get('/:id/chat', async (req, res) => {
  try {
    const matchId = req.params.id;
    const matchCheck = await query('SELECT id FROM matches WHERE id = $1', [matchId]);
    if (matchCheck.rowCount === 0) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const result = await query(
      `SELECT c.id, c.match_id, c.user_id, u.name AS user_name, u.role AS user_role, c.message, c.created_at
       FROM chat_messages c
       JOIN users u ON u.id = c.user_id
       WHERE c.match_id = $1
       ORDER BY c.created_at DESC
       LIMIT 50`,
      [matchId]
    );

    const messages = result.rows.reverse().map((row) => ({
      id: row.id,
      matchId: row.match_id,
      userId: row.user_id,
      userName: row.user_name,
      userRole: row.user_role,
      message: row.message,
      text: row.message,
      createdAt: row.created_at,
    }));

    return res.json({ matchId, messages });
  } catch (err) {
    console.error('Get chat error:', err.message);
    return res.status(500).json({ error: 'Failed to load chat messages' });
  }
});

// POST /api/matches/:id/chat (accepts { text } per contract, or { message })
router.post('/:id/chat', requireAuth, async (req, res) => {
  try {
    const matchId = req.params.id;
    const message = String(req.body?.text ?? req.body?.message ?? '').trim();

    if (!message || message.length > 300) {
      return res.status(400).json({
        error: 'Message must be between 1 and 300 characters',
      });
    }

    const matchCheck = await query('SELECT id FROM matches WHERE id = $1', [matchId]);
    if (matchCheck.rowCount === 0) {
      return res.status(404).json({ error: 'Match not found' });
    }

    // Count attempts BEFORE calling Gemini so spammers can't burn free AI quota
    if (!checkRateLimit(req.user.id)) {
      return res.status(429).json({
        error: 'Rate limit exceeded: maximum 5 messages per 10 seconds',
      });
    }

    const moderation = await moderateChatMessage(message);
    if (!moderation.allowed) {
      return res.status(422).json({
        error: 'Message blocked by moderation',
        reason: moderation.reason,
        source: moderation.source,
      });
    }

    const insertRes = await query(
      `INSERT INTO chat_messages (match_id, user_id, message)
       VALUES ($1, $2, $3)
       RETURNING id, match_id, user_id, message, created_at`,
      [matchId, req.user.id, message]
    );

    const row = insertRes.rows[0];
    const chatMessage = {
      id: row.id,
      matchId: row.match_id,
      userId: row.user_id,
      userName: req.user.name,
      userRole: req.user.role,
      message: row.message,
      text: row.message,
      createdAt: row.created_at,
    };

    broadcast(matchId, { type: 'chat', ...chatMessage });
    return res.status(201).json({ message: chatMessage });
  } catch (err) {
    console.error('Chat error:', err.message);
    return res.status(500).json({ error: 'Failed to send chat message' });
  }
});

export default router;