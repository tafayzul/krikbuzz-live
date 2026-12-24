import { pool } from './db.js';
import { formatBall, formatMatch, generateDelivery } from './lib/cricket.js';
import { broadcast, broadcastBall, getClientCount } from './ws.js';

const DEFAULT_INTERVAL_MS = 2500; // Every 2.5s (satisfies <= 3s requirement)
const IDLE_STOP_MS = 10 * 60 * 1000; // Auto-pause after 10 min with 0 viewers to save Neon CU-hours

const activeSimulators = new Map();

let hooks = {
  onBallEmitted: null,
  onOverComplete: null,
};

export function setSimulatorHooks(nextHooks) {
  hooks = { ...hooks, ...nextHooks };
}

export async function simulateOnce(matchId) {
  const client = await pool.connect();
  let committedBall = null;
  let updatedMatch = null;
  let completedOverInfo = null;
  let inningsCompleted = false;

  try {
    await client.query('BEGIN');

    // FOR UPDATE locks this match row briefly so two simultaneous calls can never reuse the same seq
    const matchRes = await client.query(
      'SELECT * FROM matches WHERE id = $1 FOR UPDATE',
      [matchId]
    );
    const match = matchRes.rows[0];
    if (!match) {
      await client.query('ROLLBACK');
      return null;
    }

    const delivery = generateDelivery(match);
    const nextSeq = match.current_seq + 1;

    const ballRes = await client.query(
      `INSERT INTO balls (
         match_id, seq, innings, over_number, ball_in_over,
         batter, bowler, runs_off_bat, extras, extra_type, total_runs,
         is_legal, is_wicket, wicket_type, dismissed_batter, event_label,
         score_runs, score_wickets, score_legal_balls
       ) VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, $8, $9, $10, $11,
         $12, $13, $14, $15, $16,
         $17, $18, $19
       )
       RETURNING *`,
      [
        matchId, nextSeq, match.innings, delivery.overNumber, delivery.ballInOver,
        delivery.batter, delivery.bowler, delivery.runsOffBat, delivery.extras,
        delivery.extraType, delivery.totalRuns, delivery.isLegal, delivery.isWicket,
        delivery.wicketType, delivery.dismissedBatter, delivery.eventLabel,
        delivery.scoreRuns, delivery.scoreWickets, delivery.scoreLegalBalls,
      ]
    );

    if (delivery.isLegal && delivery.scoreLegalBalls % 6 === 0) {
      completedOverInfo = {
        matchId,
        innings: match.innings,
        overNumber: delivery.overNumber,
      };
    }

    // Continuous looping: when innings finishes (20 overs or 10 wickets), swap teams & reset score,
    // while keeping seq STRICTLY INCREASING!
    const maxBalls = match.total_overs * 6;
    inningsCompleted = delivery.scoreLegalBalls >= maxBalls || delivery.scoreWickets >= 10;

    let nextInnings = match.innings;
    let nextBatting = match.batting_team;
    let nextBowling = match.bowling_team;
    let nextRuns = delivery.scoreRuns;
    let nextWickets = delivery.scoreWickets;
    let nextLegalBalls = delivery.scoreLegalBalls;

    if (inningsCompleted) {
      nextInnings = match.innings + 1;
      nextBatting = match.bowling_team;
      nextBowling = match.batting_team;
      nextRuns = 0;
      nextWickets = 0;
      nextLegalBalls = 0;
    }

    const updateRes = await client.query(
      `UPDATE matches
       SET innings = $1,
           batting_team = $2,
           bowling_team = $3,
           runs = $4,
           wickets = $5,
           legal_balls = $6,
           current_seq = $7,
           status = 'live'
       WHERE id = $8
       RETURNING *`,
      [nextInnings, nextBatting, nextBowling, nextRuns, nextWickets, nextLegalBalls, nextSeq, matchId]
    );

    await client.query('COMMIT');

    committedBall = formatBall(ballRes.rows[0]);
    updatedMatch = formatMatch(updateRes.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  // Broadcast immediately AFTER COMMIT — AI never blocks live delivery!
  broadcastBall(matchId, committedBall);

  if (inningsCompleted) {
    broadcast(matchId, { type: 'match_reset', match: updatedMatch });
  }

  if (completedOverInfo && typeof hooks.onOverComplete === 'function') {
    Promise.resolve(hooks.onOverComplete(completedOverInfo)).catch((err) => {
      console.error('Over complete hook error:', err.message);
    });
  }

  if (typeof hooks.onBallEmitted === 'function') {
    Promise.resolve(hooks.onBallEmitted(committedBall, updatedMatch)).catch((err) => {
      console.error('Ball emitted hook error:', err.message);
    });
  }

  return { ball: committedBall, match: updatedMatch };
}

export function getSimulatorStatus(matchId) {
  const sim = activeSimulators.get(matchId);
  return {
    running: Boolean(sim),
    intervalMs: sim ? sim.intervalMs : DEFAULT_INTERVAL_MS,
  };
}

export function stopSimulator(matchId) {
  const sim = activeSimulators.get(matchId);
  if (!sim) return false;
  clearInterval(sim.intervalId);
  activeSimulators.delete(matchId);
  return true;
}

export function startSimulator(matchId, intervalMs = DEFAULT_INTERVAL_MS) {
  const safeInterval = Math.min(3000, Math.max(1000, Number(intervalMs) || DEFAULT_INTERVAL_MS));

  if (activeSimulators.has(matchId)) {
    const existing = activeSimulators.get(matchId);
    existing.lastActivity = Date.now();
    return { alreadyRunning: true, intervalMs: existing.intervalMs };
  }

  const state = {
    intervalMs: safeInterval,
    lastActivity: Date.now(),
    inFlight: false,
    intervalId: null,
  };

  state.intervalId = setInterval(async () => {
    if (getClientCount(matchId) > 0) {
      state.lastActivity = Date.now();
    } else if (Date.now() - state.lastActivity > IDLE_STOP_MS) {
      console.log(`Auto-pausing simulator for "${matchId}" (idle 10m with no viewers)`);
      stopSimulator(matchId);
      return;
    }

    if (state.inFlight) return;
    state.inFlight = true;
    try {
      await simulateOnce(matchId);
    } catch (err) {
      console.error(`Simulator error (${matchId}):`, err.message);
    } finally {
      state.inFlight = false;
    }
  }, safeInterval);

  activeSimulators.set(matchId, state);
  return { alreadyRunning: false, intervalMs: safeInterval };
}