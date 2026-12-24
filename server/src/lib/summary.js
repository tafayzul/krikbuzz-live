import { GoogleGenAI } from '@google/genai';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const aiClient = GEMINI_API_KEY ? new GoogleGenAI({ apiKey: GEMINI_API_KEY }) : null;

// Cache: "matchId:innings:lastSeq" -> { bullets, source, generatedAt }
const summaryCache = new Map();
const MAX_CACHE_ENTRIES = 30;

function buildFallbackSummary(scorecard) {
  if (scorecard.totalDeliveries === 0) {
    return ['No deliveries have been bowled in this innings yet.'];
  }

  const topBatter = [...scorecard.batting].sort((a, b) => b.runs - a.runs)[0];
  const topBowler = [...scorecard.bowling].sort(
    (a, b) => b.wickets - a.wickets || a.runs - b.runs
  )[0];
  const bigOver = [...scorecard.overSummary].sort((a, b) => b.runs - a.runs)[0];

  const bullets = [
    `${scorecard.battingTeam} reached ${scorecard.total.runs}/${scorecard.total.wickets} in ${scorecard.total.overs} overs (run rate ${scorecard.total.runRate}) with ${scorecard.boundaries.fours} fours and ${scorecard.boundaries.sixes} sixes.`,
  ];

  if (topBatter) {
    bullets.push(
      `Top batter: ${topBatter.name} with ${topBatter.runs} (${topBatter.balls}) at a strike rate of ${topBatter.strikeRate}.`
    );
  }
  if (topBowler && bigOver) {
    bullets.push(
      `Standout bowler: ${topBowler.name} (${topBowler.wickets}/${topBowler.runs} in ${topBowler.overs} ov). Biggest over: Over ${bigOver.overNumber} (${bigOver.runs} runs).`
    );
  }

  return bullets;
}

export async function generateInningsSummary(scorecard) {
  const cacheKey = `${scorecard.matchId}:${scorecard.innings}:${scorecard.lastSeq}`;

  if (summaryCache.has(cacheKey)) {
    return {
      ...summaryCache.get(cacheKey),
      cached: true,
      innings: scorecard.innings,
      matchSeq: scorecard.lastSeq,
    };
  }

  let result;

  if (scorecard.totalDeliveries === 0 || !aiClient) {
    result = {
      bullets: buildFallbackSummary(scorecard),
      source: 'fallback',
      generatedAt: new Date().toISOString(),
    };
  } else {
    try {
      const compactStats = {
        battingTeam: scorecard.battingTeam,
        bowlingTeam: scorecard.bowlingTeam,
        innings: scorecard.innings,
        total: scorecard.total,
        extras: scorecard.extras,
        boundaries: scorecard.boundaries,
        topBatters: [...scorecard.batting].sort((a, b) => b.runs - a.runs).slice(0, 3),
        topBowlers: [...scorecard.bowling]
          .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
          .slice(0, 3),
        overSummary: scorecard.overSummary,
        fallOfWickets: scorecard.fallOfWickets.slice(-5),
      };

      const response = await aiClient.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Summarize this cricket innings in JSON using ONLY these stats:\n${JSON.stringify(
          compactStats
        )}`,
        config: {
          systemInstruction:
            'You are a cricket broadcast analyst. Return ONLY valid JSON: {"bullets": ["line 1", "line 2", "line 3"]}. Write exactly 3 punchy bullet strings (max 24 words each) using ONLY the exact numbers given. Never invent anything.',
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      });

      const parsed = JSON.parse(response.text || '{}');
      const bullets = Array.isArray(parsed.bullets)
        ? parsed.bullets.map((b) => String(b).trim()).filter(Boolean).slice(0, 3)
        : [];

      result =
        bullets.length > 0
          ? { bullets, source: 'ai', generatedAt: new Date().toISOString() }
          : {
              bullets: buildFallbackSummary(scorecard),
              source: 'fallback',
              generatedAt: new Date().toISOString(),
            };
    } catch (err) {
      console.warn('Gemini summary fallback triggered:', err.message);
      result = {
        bullets: buildFallbackSummary(scorecard),
        source: 'fallback',
        generatedAt: new Date().toISOString(),
      };
    }
  }

  if (summaryCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = summaryCache.keys().next().value;
    summaryCache.delete(oldestKey);
  }
  summaryCache.set(cacheKey, result);

  return {
    ...result,
    cached: false,
    innings: scorecard.innings,
    matchSeq: scorecard.lastSeq,
  };
}