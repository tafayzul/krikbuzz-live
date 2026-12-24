import { query } from '../db.js';
import { calcRunRate, formatOvers } from './cricket.js';

export function buildScorecardFromBalls(matchRow, innings, ballRows) {
  const sameParity = (matchRow.innings - innings) % 2 === 0;
  const battingTeam = sameParity ? matchRow.batting_team : matchRow.bowling_team;
  const bowlingTeam = sameParity ? matchRow.bowling_team : matchRow.batting_team;

  const battersMap = new Map();
  const bowlersMap = new Map();
  const oversMap = new Map();
  const fallOfWickets = [];

  let totalRuns = 0;
  let totalWickets = 0;
  let totalLegalBalls = 0;
  let wides = 0;
  let noballs = 0;
  let fours = 0;
  let sixes = 0;
  let lastSeq = 0;

  for (const row of ballRows) {
    lastSeq = Math.max(lastSeq, row.seq);
    totalRuns += row.total_runs;
    if (row.is_legal) totalLegalBalls += 1;
    if (row.extra_type === 'wide') wides += row.extras;
    if (row.extra_type === 'noball') noballs += row.extras;
    if (row.runs_off_bat === 4) fours += 1;
    if (row.runs_off_bat === 6) sixes += 1;

    // Batting table stats (wides do not count as balls faced in cricket)
    const batter = battersMap.get(row.batter) || {
      name: row.batter,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      out: false,
      dismissal: 'not out',
      order: battersMap.size + 1,
    };
    batter.runs += row.runs_off_bat;
    if (row.extra_type !== 'wide') batter.balls += 1;
    if (row.runs_off_bat === 4) batter.fours += 1;
    if (row.runs_off_bat === 6) batter.sixes += 1;

    if (row.is_wicket) {
      totalWickets += 1;
      const dismissedName = row.dismissed_batter || row.batter;
      if (dismissedName === row.batter) {
        batter.out = true;
        batter.dismissal =
          row.wicket_type === 'run out'
            ? 'run out'
            : `${row.wicket_type} b ${row.bowler}`;
      }
      fallOfWickets.push({
        wicketNumber: totalWickets,
        score: totalRuns,
        over: `${row.over_number - 1}.${row.ball_in_over}`,
        batter: dismissedName,
      });
    }
    battersMap.set(row.batter, batter);

    // Bowling table stats (run outs are not credited to bowler in cricket)
    const bowler = bowlersMap.get(row.bowler) || {
      name: row.bowler,
      legalBalls: 0,
      runs: 0,
      wickets: 0,
      wides: 0,
      noballs: 0,
      order: bowlersMap.size + 1,
    };
    bowler.runs += row.total_runs;
    if (row.is_legal) bowler.legalBalls += 1;
    if (row.is_wicket && row.wicket_type !== 'run out') bowler.wickets += 1;
    if (row.extra_type === 'wide') bowler.wides += 1;
    if (row.extra_type === 'noball') bowler.noballs += 1;
    bowlersMap.set(row.bowler, bowler);

    // Per-over summary for Manhattan chart
    const overEntry = oversMap.get(row.over_number) || {
      overNumber: row.over_number,
      runs: 0,
      wickets: 0,
    };
    overEntry.runs += row.total_runs;
    if (row.is_wicket) overEntry.wickets += 1;
    oversMap.set(row.over_number, overEntry);
  }

  const batting = [...battersMap.values()]
    .sort((a, b) => a.order - b.order)
    .map(({ order, ...b }) => ({
      ...b,
      strikeRate: b.balls > 0 ? Number(((b.runs / b.balls) * 100).toFixed(1)) : 0,
    }));

  const bowling = [...bowlersMap.values()]
    .sort((a, b) => a.order - b.order)
    .map(({ order, ...bw }) => ({
      ...bw,
      overs: formatOvers(bw.legalBalls),
      economy: calcRunRate(bw.runs, bw.legalBalls),
    }));

  const overSummary = [...oversMap.values()].sort((a, b) => a.overNumber - b.overNumber);

  return {
    matchId: matchRow.id,
    innings,
    battingTeam,
    bowlingTeam,
    totalOvers: matchRow.total_overs,
    lastSeq,
    totalDeliveries: ballRows.length,
    total: {
      runs: totalRuns,
      wickets: totalWickets,
      legalBalls: totalLegalBalls,
      overs: formatOvers(totalLegalBalls),
      runRate: calcRunRate(totalRuns, totalLegalBalls),
    },
    extras: {
      wides,
      noballs,
      total: wides + noballs,
    },
    boundaries: { fours, sixes },
    batting,
    bowling,
    fallOfWickets,
    overSummary,
  };
}

export async function getMatchScorecard(matchId, requestedInnings) {
  const matchRes = await query('SELECT * FROM matches WHERE id = $1', [matchId]);
  const matchRow = matchRes.rows[0];
  if (!matchRow) return null;

  const inningsRes = await query(
    'SELECT DISTINCT innings FROM balls WHERE match_id = $1 ORDER BY innings ASC',
    [matchId]
  );
  const availableInnings = inningsRes.rows.map((r) => r.innings);
  if (!availableInnings.includes(matchRow.innings)) {
    availableInnings.push(matchRow.innings);
  }

  const parsed = Number.parseInt(String(requestedInnings ?? ''), 10);
  const targetInnings =
    Number.isInteger(parsed) && parsed >= 1 ? parsed : matchRow.innings;

  const ballsRes = await query(
    `SELECT * FROM balls
     WHERE match_id = $1 AND innings = $2
     ORDER BY seq ASC`,
    [matchId, targetInnings]
  );

  return {
    availableInnings,
    currentInnings: matchRow.innings,
    ...buildScorecardFromBalls(matchRow, targetInnings, ballsRes.rows),
  };
}

export async function getCrowdPoll(matchId) {
  const matchRes = await query(
    'SELECT id, innings, legal_balls, total_overs FROM matches WHERE id = $1',
    [matchId]
  );
  const match = matchRes.rows[0];
  if (!match) return null;

  const currentOver = Math.floor(match.legal_balls / 6) + 1;
  const startedRes = await query(
    `SELECT 1 FROM balls
     WHERE match_id = $1 AND innings = $2 AND over_number = $3
     LIMIT 1`,
    [matchId, match.innings, currentOver]
  );
  const openOver = startedRes.rowCount > 0 ? currentOver + 1 : currentOver;

  const pollRes = await query(
    `SELECT bucket, COUNT(*)::int AS votes
     FROM predictions
     WHERE match_id = $1 AND innings = $2 AND over_number = $3
     GROUP BY bucket`,
    [matchId, match.innings, openOver]
  );

  const counts = { '0-5': 0, '6-10': 0, '11+': 0 };
  let totalVotes = 0;
  for (const row of pollRes.rows) {
    if (row.bucket in counts) {
      counts[row.bucket] = row.votes;
      totalVotes += row.votes;
    }
  }

  const percentages = {
    '0-5': totalVotes > 0 ? Math.round((counts['0-5'] / totalVotes) * 100) : 0,
    '6-10': totalVotes > 0 ? Math.round((counts['6-10'] / totalVotes) * 100) : 0,
    '11+': totalVotes > 0 ? Math.round((counts['11+'] / totalVotes) * 100) : 0,
  };

  return {
    matchId,
    innings: match.innings,
    overNumber: openOver,
    totalVotes,
    counts,
    percentages,
  };
}