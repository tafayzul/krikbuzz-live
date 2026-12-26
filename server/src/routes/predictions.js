import express from 'express';
import { query } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { getLeaderboard, PREDICTION_BUCKETS } from '../lib/predictions.js';
import { getCrowdPoll } from '../lib/scorecard.js';
import { broadcast } from '../ws.js';

const router = express.Router();

// POST /api/matches/:id/predictions (accepts { innings, over, bucket } or { overNumber, bucket })
router.post('/:id/predictions', requireAuth, async (req, res) => {
  try {
    const matchId = req.params.id;
    const bucket = String(req.body?.bucket || '').trim();

    if (!PREDICTION_BUCKETS.includes(bucket)) {
      return res.status(400).json({
        error: 'Bucket must be one of: 0-5, 6-10, 11+',
      });
    }

    const matchRes = await query(
      'SELECT id, innings, legal_balls, total_overs FROM matches WHERE id = $1',
      [matchId]
    );
    const match = matchRes.rows[0];
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const rawInnings = req.body?.innings;
    const targetInnings =
      rawInnings === undefined || rawInnings === null || rawInnings === ''
        ? match.innings
        : Number.parseInt(String(rawInnings), 10);

    if (!Number.isInteger(targetInnings) || targetInnings < 1) {
      return res.status(400).json({ error: 'innings must be a positive integer' });
    }

    if (targetInnings < match.innings) {
      return res.status(409).json({
        error: `Innings ${targetInnings} has already finished and is locked`,
      });
    }

    const currentOver = Math.floor(match.legal_balls / 6) + 1;

    // Lock an over as soon as ANY delivery (including wide/no-ball) has been bowled in it
    const startedRes = await query(
      `SELECT 1 FROM balls
       WHERE match_id = $1 AND innings = $2 AND over_number = $3
       LIMIT 1`,
      [matchId, match.innings, currentOver]
    );
    const currentOverStarted = startedRes.rowCount > 0;
    const nextOpenOver = currentOverStarted ? currentOver + 1 : currentOver;

    const rawOver = req.body?.over ?? req.body?.overNumber;
    const targetOver =
      rawOver === undefined || rawOver === null || rawOver === ''
        ? targetInnings === match.innings
          ? nextOpenOver
          : 1
        : Number.parseInt(String(rawOver), 10);

    if (!Number.isInteger(targetOver) || targetOver < 1 || targetOver > match.total_overs) {
      return res.status(400).json({
        error: `over must be between 1 and ${match.total_overs}`,
      });
    }

    if (targetInnings === match.innings) {
      if (targetOver < currentOver) {
        return res.status(409).json({
          error: `Over ${targetOver} has already finished and is locked`,
        });
      }

      if (targetOver === currentOver && currentOverStarted) {
        return res.status(409).json({
          error: `Over ${targetOver} has already started — predictions are locked`,
        });
      }
    }

    const insertRes = await query(
      `INSERT INTO predictions (match_id, user_id, innings, over_number, bucket)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, match_id, innings, over_number, bucket, created_at`,
      [matchId, req.user.id, targetInnings, targetOver, bucket]
    );

    // Broadcast live crowd poll percentages to everyone watching
    const poll = await getCrowdPoll(matchId);
    if (poll) {
      broadcast(matchId, { type: 'prediction_poll', ...poll });
    }

    const row = insertRes.rows[0];
    return res.status(201).json({
      prediction: {
        id: row.id,
        matchId: row.match_id,
        innings: row.innings,
        over: row.over_number,
        overNumber: row.over_number,
        bucket: row.bucket,
        createdAt: row.created_at,
      },
      nextOpenOver,
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({
        error: 'You have already submitted a prediction for this over',
      });
    }
    console.error('Prediction error:', err.message);
    return res.status(500).json({ error: 'Failed to submit prediction' });
  }
});

// GET /api/matches/:id/leaderboard
router.get('/:id/leaderboard', async (req, res) => {
  try {
    const matchId = req.params.id;
    const matchCheck = await query('SELECT id FROM matches WHERE id = $1', [matchId]);
    if (matchCheck.rowCount === 0) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const leaderboard = await getLeaderboard(matchId);
    return res.json({ matchId, leaderboard });
  } catch (err) {
    console.error('Leaderboard error:', err.message);
    return res.status(500).json({ error: 'Failed to load leaderboard' });
  }
});

export default router;