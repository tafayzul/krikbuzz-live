const ROSTERS = {
  IND: [
    'R. Sharma', 'S. Gill', 'V. Kohli', 'S. Yadav', 'K. Rahul',
    'H. Pandya', 'R. Jadeja', 'A. Patel', 'J. Bumrah', 'M. Shami', 'M. Siraj',
  ],
  AUS: [
    'D. Warner', 'T. Head', 'M. Marsh', 'S. Smith', 'G. Maxwell',
    'M. Stoinis', 'J. Inglis', 'P. Cummins', 'M. Starc', 'A. Zampa', 'J. Hazlewood',
  ],
};

const BOWLERS = {
  IND: ['J. Bumrah', 'M. Siraj', 'M. Shami', 'H. Pandya', 'R. Jadeja'],
  AUS: ['M. Starc', 'J. Hazlewood', 'P. Cummins', 'A. Zampa', 'G. Maxwell'],
};

const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'run out'];

// Weighted outcomes for realistic T20 scoring
const OUTCOMES = [
  { label: '0', runsOffBat: 0, extras: 0, extraType: null, isLegal: true, isWicket: false, weight: 28 },
  { label: '1', runsOffBat: 1, extras: 0, extraType: null, isLegal: true, isWicket: false, weight: 32 },
  { label: '2', runsOffBat: 2, extras: 0, extraType: null, isLegal: true, isWicket: false, weight: 10 },
  { label: '3', runsOffBat: 3, extras: 0, extraType: null, isLegal: true, isWicket: false, weight: 2 },
  { label: '4', runsOffBat: 4, extras: 0, extraType: null, isLegal: true, isWicket: false, weight: 11 },
  { label: '6', runsOffBat: 6, extras: 0, extraType: null, isLegal: true, isWicket: false, weight: 6 },
  { label: 'WD', runsOffBat: 0, extras: 1, extraType: 'wide', isLegal: false, isWicket: false, weight: 4 },
  { label: 'NB', runsOffBat: 0, extras: 1, extraType: 'noball', isLegal: false, isWicket: false, weight: 2 },
  { label: 'W', runsOffBat: 0, extras: 0, extraType: null, isLegal: true, isWicket: true, weight: 5 },
];

export function formatOvers(legalBalls) {
  const safeBalls = Math.max(0, Number(legalBalls) || 0);
  return `${Math.floor(safeBalls / 6)}.${safeBalls % 6}`;
}

export function calcRunRate(runs, legalBalls) {
  const safeBalls = Number(legalBalls) || 0;
  if (safeBalls <= 0) return 0;
  return Number(((Number(runs) * 6) / safeBalls).toFixed(2));
}

export function formatMatch(row) {
  return {
    id: row.id,
    title: row.title,
    teamA: row.team_a,
    teamB: row.team_b,
    battingTeam: row.batting_team,
    bowlingTeam: row.bowling_team,
    totalOvers: row.total_overs,
    status: row.status,
    innings: row.innings,
    runs: row.runs,
    wickets: row.wickets,
    legalBalls: row.legal_balls,
    overs: formatOvers(row.legal_balls),
    runRate: calcRunRate(row.runs, row.legal_balls),
    currentSeq: row.current_seq,
  };
}

export function formatBall(row) {
  return {
    seq: row.seq,
    matchId: row.match_id,
    innings: row.innings,
    overNumber: row.over_number,
    ballInOver: row.ball_in_over,
    batter: row.batter,
    bowler: row.bowler,
    runsOffBat: row.runs_off_bat,
    extras: row.extras,
    extraType: row.extra_type,
    totalRuns: row.total_runs,
    isLegal: row.is_legal,
    isWicket: row.is_wicket,
    wicketType: row.wicket_type,
    dismissedBatter: row.dismissed_batter,
    eventLabel: row.event_label,
    commentary: row.commentary,
    score: {
      runs: row.score_runs,
      wickets: row.score_wickets,
      legalBalls: row.score_legal_balls,
      overs: formatOvers(row.score_legal_balls),
      runRate: calcRunRate(row.score_runs, row.score_legal_balls),
    },
    createdAt: row.created_at,
  };
}

function pickWeightedOutcome() {
  const totalWeight = OUTCOMES.reduce((sum, item) => sum + item.weight, 0);
  let roll = Math.random() * totalWeight;
  for (const item of OUTCOMES) {
    roll -= item.weight;
    if (roll <= 0) return item;
  }
  return OUTCOMES[0];
}

export function generateDelivery(match) {
  const outcome = pickWeightedOutcome();
  const batters = ROSTERS[match.batting_team] || ROSTERS.IND;
  const bowlers = BOWLERS[match.bowling_team] || BOWLERS.AUS;

  const overNumber = Math.floor(match.legal_balls / 6) + 1;
  const ballInOver = (match.legal_balls % 6) + 1;

  // Striker changes loosely by wickets fallen + current ball
  const batterIndex = Math.min(batters.length - 1, match.wickets + (ballInOver % 2 === 0 ? 1 : 0));
  const batter = batters[batterIndex];
  const bowler = bowlers[(overNumber - 1) % bowlers.length];

  const totalRuns = outcome.runsOffBat + outcome.extras;
  const nextRuns = match.runs + totalRuns;
  const nextWickets = match.wickets + (outcome.isWicket ? 1 : 0);
  const nextLegalBalls = match.legal_balls + (outcome.isLegal ? 1 : 0);
  const wicketType = outcome.isWicket
    ? WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)]
    : null;

  return {
    overNumber,
    ballInOver,
    batter,
    bowler,
    runsOffBat: outcome.runsOffBat,
    extras: outcome.extras,
    extraType: outcome.extraType,
    totalRuns,
    isLegal: outcome.isLegal,
    isWicket: outcome.isWicket,
    wicketType,
    dismissedBatter: outcome.isWicket ? batter : null,
    eventLabel: outcome.label,
    scoreRuns: nextRuns,
    scoreWickets: nextWickets,
    scoreLegalBalls: nextLegalBalls,
  };
}