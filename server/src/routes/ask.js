import express from 'express';
import { query } from '../db.js';
import { answerMatchQuestion } from '../lib/ai.js';
import { formatBall, formatMatch, formatOvers } from '../lib/cricket.js';

const router = express.Router();

// Lightweight per-IP limit (10 questions/min) to protect Gemini free-tier quota
const ASK_WINDOW_MS = 60000;
const ASK_MAX_PER_WINDOW = 10;
const askTimestamps = new Map();

function allowAsk(key) {
  const now = Date.now();
  const recent = (askTimestamps.get(key) || []).filter((ts) => now - ts < ASK_WINDOW_MS);
  if (recent.length >= ASK_MAX_PER_WINDOW) {
    askTimestamps.set(key, recent);
    return false;
  }
  recent.push(now);
  askTimestamps.set(key, recent);
  return true;
}

function buildMatchContext(matchRow, ballRows) {
  const battersMap = new Map();
  const bowlersMap = new Map();
  const oversMap = new Map();
  let fours = 0;
  let sixes = 0;
  let wides = 0;
  let noballs = 0;
  let dots = 0;

  for (const row of ballRows) {
    if (row.runs_off_bat === 4) fours += 1;
    if (row.runs_off_bat === 6) sixes += 1;
    if (row.extra_type === 'wide') wides += 1;
    if (row.extra_type === 'noball') noballs += 1;
    if (row.is_legal && row.total_runs === 0 && !row.is_wicket) dots += 1;

    const bStats = battersMap.get(row.batter) || {
      name: row.batter,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      out: false,
      dismissal: null,
    };
    bStats.runs += row.runs_off_bat;
    if (row.extra_type !== 'wide') bStats.balls += 1;
    if (row.runs_off_bat === 4) bStats.fours += 1;
    if (row.runs_off_bat === 6) bStats.sixes += 1;
    if (row.is_wicket && row.dismissed_batter === row.batter) {
      bStats.out = true;
      bStats.dismissal = `${row.wicket_type} (b ${row.bowler})`;
    }
    battersMap.set(row.batter, bStats);

    const bwStats = bowlersMap.get(row.bowler) || {
      name: row.bowler,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      wides: 0,
      noballs: 0,
    };
    bwStats.runs += row.total_runs;
    if (row.is_wicket && row.wicket_type !== 'run out') bwStats.wickets += 1;
    if (row.is_legal) bwStats.legalBalls += 1;
    if (row.extra_type === 'wide') bwStats.wides += 1;
    if (row.extra_type === 'noball') bwStats.noballs += 1;
    bowlersMap.set(row.bowler, bwStats);

    oversMap.set(row.over_number, (oversMap.get(row.over_number) || 0) + row.total_runs);
  }

  const batters = [...battersMap.values()].sort((a, b) => b.runs - a.runs || a.balls - b.balls);
  const bowlers = [...bowlersMap.values()]
    .map((bw) => ({
      name: bw.name,
      overs: formatOvers(bw.legalBalls),
      runs: bw.runs,
      wickets: bw.wickets,
      wides: bw.wides,
      noballs: bw.noballs,
    }))
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);

  const overSummary = [...oversMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([overNumber, runs]) => ({ overNumber, runs }));

  const recentBalls = ballRows.slice(-10).map((row) => {
    const b = formatBall(row);
    return {
      seq: b.seq,
      over: `${b.overNumber - 1}.${b.ballInOver}`,
      batter: b.batter,
      bowler: b.bowler,
      eventLabel: b.eventLabel,
      totalRuns: b.totalRuns,
      isWicket: b.isWicket,
      wicketType: b.wicketType,
      score: b.score,
    };
  });

  return {
    match: formatMatch(matchRow),
    inningsScope: matchRow.innings,
    totalDeliveries: ballRows.length,
    summary: { fours, sixes, wides, noballs, dotBalls: dots },
    batters,
    bowlers,
    overSummary,
    recentBalls,
  };
}

// POST /api/matches/:id/ask
router.post('/:id/ask', async (req, res) => {
  try {
    const matchId = req.params.id;
    const question = String(req.body?.question || '').trim();

    if (question.length < 2 || question.length > 300) {
      return res.status(400).json({
        error: 'Question must be between 2 and 300 characters',
      });
    }

    const clientKey = req.ip || 'unknown';
    if (!allowAsk(clientKey)) {
      return res.status(429).json({
        error: 'Too many questions. Please wait a minute and try again.',
      });
    }

    const matchRes = await query('SELECT * FROM matches WHERE id = $1', [matchId]);
    const matchRow = matchRes.rows[0];
    if (!matchRow) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const ballsRes = await query(
      `SELECT * FROM balls
       WHERE match_id = $1 AND innings = $2
       ORDER BY seq ASC`,
      [matchId, matchRow.innings]
    );

    const matchContext = buildMatchContext(matchRow, ballsRes.rows);
    const result = await answerMatchQuestion(question, matchContext);

    return res.json({
      matchId,
      question,
      answer: result.answer,
      source: result.source,
      grounded: result.grounded,
      matchSeq: matchRow.current_seq,
    });
  } catch (err) {
    console.error('Ask match error:', err.message);
    return res.status(500).json({ error: 'Failed to answer match question' });
  }
});

export default router;