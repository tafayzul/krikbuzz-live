import { query } from '../db.js';
import { broadcast } from '../ws.js';

export const PREDICTION_BUCKETS = ['0-5', '6-10', '11+'];

export function bucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predictedBucket, actualRuns) {
  const predictedIndex = PREDICTION_BUCKETS.indexOf(predictedBucket);
  if (predictedIndex === -1) {
    throw new Error(`Invalid prediction bucket: ${predictedBucket}`);
  }
  const actualIndex = PREDICTION_BUCKETS.indexOf(bucketForRuns(actualRuns));
  const distance = Math.abs(predictedIndex - actualIndex);

  if (distance === 0) return 10; // Exact bucket match
  if (distance === 1) return 3;  // Adjacent bucket
  return 0;                      // Opposite bucket (0-5 vs 11+)
}

export async function getLeaderboard(matchId) {
  const result = await query(
    `SELECT
       u.id AS user_id,
       u.name,
       COALESCE(SUM(p.points), 0)::int AS total_points,
       COUNT(p.id)::int AS predictions_count,
       COUNT(*) FILTER (WHERE p.points = 10)::int AS exact_hits,
       COUNT(*) FILTER (WHERE p.points = 3)::int AS adjacent_hits
     FROM predictions p
     JOIN users u ON u.id = p.user_id
     WHERE p.match_id = $1 AND p.points IS NOT NULL
     GROUP BY u.id, u.name
     ORDER BY total_points DESC, exact_hits DESC, u.name ASC
     LIMIT 50`,
    [matchId]
  );

  return result.rows.map((row, index) => ({
    rank: index + 1,
    userId: row.user_id,
    name: row.name,
    totalPoints: row.total_points,
    predictionsCount: row.predictions_count,
    exactHits: row.exact_hits,
    adjacentHits: row.adjacent_hits,
  }));
}

export async function scoreCompletedOver({ matchId, innings, overNumber }) {
  const runsRes = await query(
    `SELECT COALESCE(SUM(total_runs), 0)::int AS actual_runs
     FROM balls
     WHERE match_id = $1 AND innings = $2 AND over_number = $3`,
    [matchId, innings, overNumber]
  );
  const actualRuns = runsRes.rows[0].actual_runs;

  const pendingRes = await query(
    `SELECT id, bucket
     FROM predictions
     WHERE match_id = $1 AND innings = $2 AND over_number = $3 AND points IS NULL`,
    [matchId, innings, overNumber]
  );

  if (pendingRes.rowCount > 0) {
    for (const row of pendingRes.rows) {
      const points = scorePrediction(row.bucket, actualRuns);
      await query(
        `UPDATE predictions
         SET actual_runs = $1, points = $2
         WHERE id = $3`,
        [actualRuns, points, row.id]
      );
    }
  }

  const leaderboard = await getLeaderboard(matchId);
  broadcast(matchId, {
    type: 'leaderboard_update',
    matchId,
    innings,
    overNumber,
    actualRuns,
    actualBucket: bucketForRuns(actualRuns),
    leaderboard,
  });

  return { actualRuns, scoredCount: pendingRes.rowCount };
}