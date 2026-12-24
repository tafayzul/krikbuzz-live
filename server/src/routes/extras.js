import express from 'express';
import { getCrowdPoll, getMatchScorecard } from '../lib/scorecard.js';
import { generateInningsSummary } from '../lib/summary.js';

const router = express.Router();

// GET /api/matches/:id/scorecard?innings=<n>
router.get('/:id/scorecard', async (req, res) => {
  try {
    const scorecard = await getMatchScorecard(req.params.id, req.query.innings);
    if (!scorecard) {
      return res.status(404).json({ error: 'Match not found' });
    }
    return res.json(scorecard);
  } catch (err) {
    console.error('Scorecard error:', err.message);
    return res.status(500).json({ error: 'Failed to load scorecard' });
  }
});

// GET /api/matches/:id/summary?innings=<n>
router.get('/:id/summary', async (req, res) => {
  try {
    const scorecard = await getMatchScorecard(req.params.id, req.query.innings);
    if (!scorecard) {
      return res.status(404).json({ error: 'Match not found' });
    }
    const summary = await generateInningsSummary(scorecard);
    return res.json({ matchId: req.params.id, ...summary });
  } catch (err) {
    console.error('Summary error:', err.message);
    return res.status(500).json({ error: 'Failed to generate summary' });
  }
});

// GET /api/matches/:id/predictions/poll
router.get('/:id/predictions/poll', async (req, res) => {
  try {
    const poll = await getCrowdPoll(req.params.id);
    if (!poll) {
      return res.status(404).json({ error: 'Match not found' });
    }
    return res.json(poll);
  } catch (err) {
    console.error('Poll error:', err.message);
    return res.status(500).json({ error: 'Failed to load prediction poll' });
  }
});

export default router;