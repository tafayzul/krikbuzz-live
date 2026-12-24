import { GoogleGenAI } from '@google/genai';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const COMMENTARY_COOLDOWN_MS = Number(process.env.AI_COMMENTARY_COOLDOWN_MS) || 15000;

const aiClient = GEMINI_API_KEY ? new GoogleGenAI({ apiKey: GEMINI_API_KEY }) : null;
let lastCommentaryAiCall = 0;

export const REFUSAL_MESSAGE = 'I cannot answer that from the available match data.';

// Fast Layer-1 safety net (works even if AI quota is temporarily exhausted)
const BLOCKED_PATTERNS = [
  /\bidiot\b/i,
  /\bmoron\b/i,
  /\bstupid\b/i,
  /\bshut up\b/i,
  /\bkill yourself\b/i,
  /\bhate you\b/i,
  /\btrash player\b/i,
  /\bloser\b/i,
  /\bfuck\b/i,
  /\bshit\b/i,
  /\bbastard\b/i,
  /\basshole\b/i,
  /\bbitch\b/i,
];

function buildFallbackCommentary(ball) {
  const prefix = `${ball.overNumber - 1}.${ball.ballInOver} ${ball.bowler} to ${ball.batter}:`;
  if (ball.isWicket) {
    return `${prefix} OUT! ${ball.dismissedBatter} is dismissed (${ball.wicketType})! Huge breakthrough!`;
  }
  if (ball.extraType === 'wide') {
    return `${prefix} Wide ball called, 1 extra added to the total.`;
  }
  if (ball.extraType === 'noball') {
    return `${prefix} No ball! Overstepped — extra run awarded.`;
  }
  if (ball.runsOffBat === 6) {
    return `${prefix} MASSIVE SIX! Launched high over the boundary rope!`;
  }
  if (ball.runsOffBat === 4) {
    return `${prefix} CRACKING FOUR! Timed cleanly through the gap to the fence.`;
  }
  if (ball.runsOffBat === 3) {
    return `${prefix} Great placement in the outfield, they hustle back for three.`;
  }
  if (ball.runsOffBat === 2) {
    return `${prefix} Worked into the space and they come back comfortably for two.`;
  }
  if (ball.runsOffBat === 1) {
    return `${prefix} Nudged gently for a single to keep the strike rotating.`;
  }
  return `${prefix} Dot ball! Tight line and good pressure from ${ball.bowler}.`;
}

export async function generateBallCommentary(ball) {
  const isBigMoment = ball.isWicket || ball.runsOffBat >= 4;
  const now = Date.now();
  const cooldownPassed = now - lastCommentaryAiCall >= COMMENTARY_COOLDOWN_MS;

  if (!aiClient || (!isBigMoment && !cooldownPassed) || !cooldownPassed) {
    return { text: buildFallbackCommentary(ball), source: 'fallback' };
  }

  lastCommentaryAiCall = now;

  try {
    const prompt = [
      'Write exactly ONE exciting cricket commentary sentence (max 22 words).',
      'Use ONLY these exact facts, do not invent anything:',
      `Bowler: ${ball.bowler}`,
      `Batter: ${ball.batter}`,
      `Outcome: ${ball.eventLabel} (${ball.totalRuns} total runs)`,
      `Wicket: ${ball.isWicket ? `${ball.wicketType} of ${ball.dismissedBatter}` : 'No'}`,
      `Score after ball: ${ball.score.runs}/${ball.score.wickets} in ${ball.score.overs} overs`,
    ].join('\n');

    const response = await aiClient.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: { temperature: 0.6 },
    });

    const line = (response.text || '').replaceAll('\n', ' ').trim();
    if (!line) {
      return { text: buildFallbackCommentary(ball), source: 'fallback' };
    }
    return { text: line, source: 'ai' };
  } catch (err) {
    console.warn('Gemini commentary fallback triggered:', err.message);
    return { text: buildFallbackCommentary(ball), source: 'fallback' };
  }
}

export async function moderateChatMessage(message) {
  // Layer 1: deterministic instant filter
  if (BLOCKED_PATTERNS.some((pattern) => pattern.test(message))) {
    return {
      allowed: false,
      reason: 'Abusive or disrespectful language is not permitted in fan chat.',
      source: 'rules',
    };
  }

  // Layer 2: Gemini AI moderation for context, slurs, harassment, threats
  if (!aiClient) {
    return { allowed: true, reason: null, source: 'rules' };
  }

  try {
    const response = await aiClient.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Classify this live cricket fan chat message for moderation:\n"${message}"`,
      config: {
        systemInstruction:
          'You are a strict chat moderator for a sports fan chat. Return ONLY valid JSON: {"allowed": true|false, "reason": "short reason"}. Block abuse, insults, harassment, hate speech, threats, sexual content, or spam. Allow normal cricket cheering, banter, and criticism of match strategy (e.g. "poor bowling over").',
        temperature: 0,
        responseMimeType: 'application/json',
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    if (typeof parsed.allowed === 'boolean') {
      return {
        allowed: parsed.allowed,
        reason: parsed.allowed ? null : parsed.reason || 'Message flagged by AI moderation.',
        source: 'ai',
      };
    }
  } catch (err) {
    console.warn('Gemini moderation fallback (allowing after Layer-1 pass):', err.message);
  }

  return { allowed: true, reason: null, source: 'rules-fallback' };
}

function buildFallbackAnswer(question, ctx) {
  const q = question.toLowerCase();

  if (ctx.totalDeliveries === 0) {
    return 'No deliveries have been bowled in this match yet, so there are no match stats available.';
  }
  if (/score|runs|wickets|overs|status|run rate/.test(q)) {
    return `${ctx.match.battingTeam} are ${ctx.match.runs}/${ctx.match.wickets} in ${ctx.match.overs} overs (run rate: ${ctx.match.runRate}) in innings ${ctx.match.innings}.`;
  }
  if (/top scorer|highest scorer|most runs|leading batter|best batter/.test(q) && ctx.batters.length > 0) {
    const top = ctx.batters[0];
    return `${top.name} is the top scorer in the stored match data with ${top.runs} runs off ${top.balls} balls (${top.fours} fours, ${top.sixes} sixes).`;
  }
  if (/wicket|bowler|most wickets|leading bowler|best bowler/.test(q) && ctx.bowlers.length > 0) {
    const top = [...ctx.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
    return `${top.name} leads the bowling figures in the stored match data with ${top.wickets} wickets for ${top.runs} runs in ${top.overs} overs.`;
  }
  if (/last ball|recent|latest/.test(q) && ctx.recentBalls.length > 0) {
    const last = ctx.recentBalls[ctx.recentBalls.length - 1];
    return `Latest delivery (#${last.seq}): ${last.bowler} to ${last.batter} — ${last.eventLabel} (${last.totalRuns} run(s)). Score: ${last.score.runs}/${last.score.wickets} (${last.score.overs}).`;
  }
  if (/four|six|boundar/.test(q)) {
    return `In the stored match data so far: ${ctx.summary.fours} fours and ${ctx.summary.sixes} sixes have been hit.`;
  }
  return REFUSAL_MESSAGE;
}

export async function answerMatchQuestion(question, matchContext) {
  if (matchContext.totalDeliveries === 0) {
    return {
      answer: 'No deliveries have been bowled in this match yet, so I cannot answer match stats questions yet.',
      source: 'db',
      grounded: true,
    };
  }

  if (!aiClient) {
    return {
      answer: buildFallbackAnswer(question, matchContext),
      source: 'fallback',
      grounded: true,
    };
  }

  try {
    const response = await aiClient.models.generateContent({
      model: GEMINI_MODEL,
      contents: [
        'MATCH DATA (the ONLY source of truth):',
        JSON.stringify(matchContext, null, 2),
        '',
        `USER QUESTION: ${question}`,
      ].join('\n'),
      config: {
        systemInstruction: [
          'You are Krikbuzz Match Analyst.',
          'Answer strictly and ONLY using the exact MATCH DATA JSON provided.',
          'Never invent, guess, estimate, or use outside knowledge (no career stats, weather, venue history, predictions, or players not in MATCH DATA).',
          `If the question cannot be answered completely from MATCH DATA, reply with EXACTLY: "${REFUSAL_MESSAGE}"`,
          'Keep answers concise (1 to 3 short sentences) and cite exact numbers from MATCH DATA.',
        ].join(' '),
        temperature: 0.1,
      },
    });

    const answer = (response.text || '').trim();
    if (!answer) {
      return {
        answer: buildFallbackAnswer(question, matchContext),
        source: 'fallback',
        grounded: true,
      };
    }

    return { answer, source: 'ai', grounded: true };
  } catch (err) {
    console.warn('Gemini ask fallback triggered:', err.message);
    return {
      answer: buildFallbackAnswer(question, matchContext),
      source: 'fallback',
      grounded: true,
    };
  }
}