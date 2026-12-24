import test from 'node:test';
import assert from 'node:assert/strict';


process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://test:test@localhost:5432/test';
process.env.GEMINI_API_KEY = '';

const { formatOvers, calcRunRate, generateDelivery } = await import('../src/lib/cricket.js');
const { bucketForRuns, scorePrediction } = await import('../src/lib/predictions.js');
const { buildScorecardFromBalls } = await import('../src/lib/scorecard.js');
const { moderateChatMessage } = await import('../src/lib/ai.js');

test('formatOvers converts legal ball counts to cricket notation', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(5), '0.5');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(53), '8.5');
  assert.equal(formatOvers(120), '20.0');
});

test('calcRunRate handles zero balls safely and computes exact T20 run rates', () => {
  assert.equal(calcRunRate(0, 0), 0);
  assert.equal(calcRunRate(1, 0), 0);
  assert.equal(calcRunRate(85, 53), 9.62);
  assert.equal(calcRunRate(56, 25), 13.44);
});

test('generateDelivery keeps legal ball counts accurate across wides/no-balls/wickets', () => {
  const match = {
    batting_team: 'IND',
    bowling_team: 'AUS',
    runs: 20,
    wickets: 2,
    legal_balls: 12,
  };

  for (let i = 0; i < 40; i += 1) {
    const ball = generateDelivery(match);
    assert.equal(ball.totalRuns, ball.runsOffBat + ball.extras);
    if (ball.isLegal) {
      assert.equal(ball.scoreLegalBalls, match.legal_balls + 1);
    } else {
      assert.equal(ball.scoreLegalBalls, match.legal_balls);
    }
    if (ball.isWicket) {
      assert.equal(ball.scoreWickets, match.wickets + 1);
      assert.ok(ball.dismissedBatter);
    } else {
      assert.equal(ball.scoreWickets, match.wickets);
    }
  }
});

test('bucketForRuns maps over totals into the 3 required buckets', () => {
  assert.equal(bucketForRuns(0), '0-5');
  assert.equal(bucketForRuns(5), '0-5');
  assert.equal(bucketForRuns(6), '6-10');
  assert.equal(bucketForRuns(10), '6-10');
  assert.equal(bucketForRuns(11), '11+');
  assert.equal(bucketForRuns(24), '11+');
});

test('scorePrediction awards 10 exact, 3 adjacent, and 0 opposite points', () => {
  // Exact matches (10 pts)
  assert.equal(scorePrediction('0-5', 3), 10);
  assert.equal(scorePrediction('6-10', 8), 10);
  assert.equal(scorePrediction('11+', 15), 10);

  // Adjacent buckets (3 pts)
  assert.equal(scorePrediction('0-5', 7), 3);
  assert.equal(scorePrediction('6-10', 4), 3);
  assert.equal(scorePrediction('6-10', 12), 3);
  assert.equal(scorePrediction('11+', 9), 3);

  // Opposite buckets (0 pts)
  assert.equal(scorePrediction('0-5', 14), 0);
  assert.equal(scorePrediction('11+', 2), 0);

  // Invalid bucket throws
  assert.throws(() => scorePrediction('invalid', 6));
});

test('buildScorecardFromBalls excludes wides from balls faced and run outs from bowler wickets', () => {
  const matchRow = {
    id: 'demo',
    innings: 1,
    batting_team: 'IND',
    bowling_team: 'AUS',
    total_overs: 20,
  };

  const balls = [
    {
      seq: 1, over_number: 1, ball_in_over: 1, batter: 'R. Sharma', bowler: 'M. Starc',
      runs_off_bat: 4, extras: 0, extra_type: null, total_runs: 4,
      is_legal: true, is_wicket: false, wicket_type: null, dismissed_batter: null,
    },
    {
      seq: 2, over_number: 1, ball_in_over: 2, batter: 'R. Sharma', bowler: 'M. Starc',
      runs_off_bat: 0, extras: 1, extra_type: 'wide', total_runs: 1,
      is_legal: false, is_wicket: false, wicket_type: null, dismissed_batter: null,
    },
    {
      seq: 3, over_number: 1, ball_in_over: 2, batter: 'R. Sharma', bowler: 'M. Starc',
      runs_off_bat: 0, extras: 0, extra_type: null, total_runs: 0,
      is_legal: true, is_wicket: true, wicket_type: 'run out', dismissed_batter: 'R. Sharma',
    },
  ];

  const sc = buildScorecardFromBalls(matchRow, 1, balls);
  assert.equal(sc.total.runs, 5);
  assert.equal(sc.total.wickets, 1);
  assert.equal(sc.total.legalBalls, 2);
  assert.equal(sc.total.overs, '0.2');
  assert.equal(sc.extras.wides, 1);

  // R. Sharma faced 2 legal balls (wide excluded!), scored 4 runs -> SR 200.0
  assert.equal(sc.batting[0].runs, 4);
  assert.equal(sc.batting[0].balls, 2);
  assert.equal(sc.batting[0].strikeRate, 200);
  assert.equal(sc.batting[0].dismissal, 'run out');

  // Run out is NOT credited to M. Starc
  assert.equal(sc.bowling[0].wickets, 0);
  assert.equal(sc.bowling[0].runs, 5);
  assert.equal(sc.fallOfWickets.length, 1);
  assert.equal(sc.overSummary[0].wickets, 1);
});

test('moderateChatMessage blocks abusive messages via Layer-1 rules and allows cheering', async () => {
  const blocked = await moderateChatMessage('you are an idiot');
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.source, 'rules');

  const ok = await moderateChatMessage('What a shot by Kohli! Go India!');
  assert.equal(ok.allowed, true);
});