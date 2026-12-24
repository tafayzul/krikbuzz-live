import express from 'express';
import { query } from '../db.js';
import { formatBall, formatMatch } from '../lib/cricket.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  getSimulatorStatus,
  simulateOnce,
  startSimulator,
  stopSimulator,
} from '../simulator.js';

const router = express.Router();

// GET /api/matches
router.get('/', async (req, res) => {
  try {
    const result = await query('SELECT * FROM matches ORDER BY created_at ASC');
    const matches = result.rows.map((row) => ({
      ...formatMatch(row),
      simulator: getSimulatorStatus(row.id),
    }));
    return res.json({ matches });
  } catch (err) {
    console.error('Get matches error:', err.message);
    return res.status(500).json({ error: 'Failed to load matches' });
  }
});

// GET /api/matches/:id/balls?since=<seq>
router.get('/:id/balls', async (req, res) => {
  try {
    const matchId = req.params.id;
    const rawSince = Number.parseInt(String(req.query.since ?? '0'), 10);
    const since = Number.isFinite(rawSince) && rawSince > 0 ? rawSince : 0;

    const matchCheck = await query('SELECT id FROM matches WHERE id = $1', [matchId]);
    if (matchCheck.rowCount === 0) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const result = await query(
      `SELECT * FROM balls
       WHERE match_id = $1 AND seq > $2
       ORDER BY seq ASC
       LIMIT 500`,
      [matchId, since]
    );

    const balls = result.rows.map(formatBall);
    return res.json({
      matchId,
      since,
      count: balls.length,
      balls,
    });
  } catch (err) {
    console.error('Get balls error:', err.message);
    return res.status(500).json({ error: 'Failed to load balls' });
  }
});

// POST /api/matches/:id/simulate (admin only)
router.post('/:id/simulate', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const matchId = req.params.id;
    const action = String(req.body?.action || 'start').toLowerCase();

    const matchCheck = await query('SELECT id FROM matches WHERE id = $1', [matchId]);
    if (matchCheck.rowCount === 0) {
      return res.status(404).json({ error: 'Match not found' });
    }

    if (action === 'stop') {
      const stopped = stopSimulator(matchId);
      return res.json({
        matchId,
        action: 'stop',
        running: false,
        stopped,
      });
    }

    if (action === 'once') {
      const outcome = await simulateOnce(matchId);
      return res.json({
        matchId,
        action: 'once',
        ...outcome,
        simulator: getSimulatorStatus(matchId),
      });
    }

    // Default "start": emit one ball immediately, then keep looping every 2.5s
    const startState = startSimulator(matchId, req.body?.intervalMs);
    const firstBall = startState.alreadyRunning ? null : await simulateOnce(matchId);

    return res.json({
      matchId,
      action: 'start',
      running: true,
      alreadyRunning: startState.alreadyRunning,
      intervalMs: startState.intervalMs,
      firstBall,
    });
  } catch (err) {
    console.error('Simulate error:', err.message);
    return res.status(500).json({ error: 'Simulation failed' });
  }
});

export default router;