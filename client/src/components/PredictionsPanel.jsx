import { useState } from 'react';
import { Trophy, Lock, CheckCircle2, Target, Users } from 'lucide-react';
import { api } from '../api';

const BUCKETS = [
  { id: '0-5', label: '0–5', hint: 'Tight over' },
  { id: '6-10', label: '6–10', hint: 'Par over' },
  { id: '11+', label: '11+', hint: 'Big over' },
];

export default function PredictionsPanel({
  match,
  balls,
  leaderboard,
  poll,
  user,
  token,
  onOpenAuth,
}) {
  const [selectedBucket, setSelectedBucket] = useState('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [submittedOvers, setSubmittedOvers] = useState({});

  if (!match) return null;

  const currentOver = Math.floor(match.legalBalls / 6) + 1;
  const currentOverStarted = balls.some(
    (b) => b.innings === match.innings && b.overNumber === currentOver
  );
  const openOver = currentOverStarted ? currentOver + 1 : currentOver;
  const overKey = `${match.innings}-${openOver}`;
  const alreadyPredictedBucket = submittedOvers[overKey];
  const isInningsFinalOver = openOver > match.totalOvers;

  const showPoll =
    poll && poll.innings === match.innings && poll.overNumber === openOver && poll.totalVotes > 0;

  async function handlePredict() {
    if (!token) {
      onOpenAuth('login');
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    try {
      const data = await api.submitPrediction(
        match.id,
        { overNumber: openOver, bucket: selectedBucket },
        token
      );
      const savedKey = `${data.prediction.innings}-${data.prediction.overNumber}`;
      setSubmittedOvers((prev) => ({ ...prev, [savedKey]: data.prediction.bucket }));
      setFeedback({
        type: 'success',
        text: `Locked in! Predicted ${data.prediction.bucket} runs for Over ${data.prediction.overNumber}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Could not submit prediction.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Prediction Card */}
      <section
        aria-label="Over predictions"
        className="rounded-2xl border border-white/10 bg-[#11151d] p-4 shadow-lg sm:p-5"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <h2 className="text-sm font-bold text-white">Predict Next Over</h2>
          </div>
          <span className="score-nums rounded-full bg-zinc-900 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-300 ring-1 ring-white/10">
            {isInningsFinalOver
              ? 'Waiting for next innings'
              : `Over ${openOver} · Inn ${match.innings}`}
          </span>
        </div>

        <p className="mb-3 text-xs text-zinc-400">
          Exact: <span className="font-semibold text-emerald-400">10 pts</span> · Adjacent:{' '}
          <span className="font-semibold text-sky-400">3 pts</span> · Miss:{' '}
          <span className="font-semibold text-zinc-300">0 pts</span>
          {currentOverStarted && !isInningsFinalOver && (
            <span className="ml-2 inline-flex items-center gap-1 text-amber-300">
              <Lock className="h-3 w-3" aria-hidden="true" /> Over {currentOver} locked
            </span>
          )}
        </p>

        {/* Live Crowd Poll summary */}
        {showPoll && (
          <div className="mb-3 rounded-xl border border-white/5 bg-[#0b0e14] p-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <Users className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                Live Crowd Poll
              </span>
              <span className="score-nums">{poll.totalVotes} vote(s)</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {BUCKETS.map((b) => {
                const pct = poll.percentages?.[b.id] ?? 0;
                return (
                  <div key={b.id} className="space-y-1">
                    <div className="score-nums flex justify-between text-[10px]">
                      <span className="text-zinc-400">{b.label}</span>
                      <span className="font-bold text-emerald-300">{pct}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full bg-emerald-400 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {alreadyPredictedBucket ? (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-3 text-xs font-medium text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
            <span>
              You picked <strong className="text-white">{alreadyPredictedBucket}</strong> runs for
              Over {openOver}. Points auto-update when the over completes!
            </span>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Runs bucket">
              {BUCKETS.map((bucket) => {
                const active = selectedBucket === bucket.id;
                return (
                  <button
                    key={bucket.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setSelectedBucket(bucket.id)}
                    className={`rounded-xl border px-3 py-2.5 text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/15 text-white'
                        : 'border-white/10 bg-[#0b0e14] text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    <div className="score-nums text-sm font-extrabold">{bucket.label}</div>
                    <div className="text-[10px] text-zinc-400">{bucket.hint}</div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={submitting || isInningsFinalOver}
              onClick={handlePredict}
              className="mt-3 w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-zinc-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
            >
              {!user
                ? 'Log in to Submit Prediction'
                : submitting
                  ? 'Submitting...'
                  : `Lock Prediction for Over ${openOver}`}
            </button>
          </>
        )}

        {feedback && (
          <p
            role={feedback.type === 'error' ? 'alert' : 'status'}
            className={`mt-2.5 text-xs font-medium ${
              feedback.type === 'error' ? 'text-rose-300' : 'text-emerald-300'
            }`}
          >
            {feedback.text}
          </p>
        )}
      </section>

      {/* Leaderboard Card */}
      <section
        aria-label="Live leaderboard"
        className="rounded-2xl border border-white/10 bg-[#11151d] p-4 shadow-lg sm:p-5"
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <h2 className="text-sm font-bold text-white">Live Leaderboard</h2>
          </div>
          <span className="text-[11px] text-zinc-500">Top fans</span>
        </div>

        {leaderboard.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 bg-[#0b0e14] px-3 py-6 text-center text-xs text-zinc-500">
            No scored predictions yet. Predict an over and wait for it to finish!
          </div>
        ) : (
          <ol className="space-y-2">
            {leaderboard.map((entry) => (
              <li
                key={entry.userId}
                className="flex items-center justify-between rounded-xl border border-white/5 bg-[#0b0e14] px-3 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`score-nums flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                      entry.rank === 1
                        ? 'bg-emerald-500 text-zinc-950'
                        : entry.rank === 2
                          ? 'bg-zinc-300 text-zinc-950'
                          : entry.rank === 3
                            ? 'bg-amber-600/80 text-white'
                            : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    {entry.rank}
                  </span>
                  <div>
                    <p className="font-semibold text-zinc-100">
                      {entry.name}
                      {user?.id === entry.userId && (
                        <span className="ml-1.5 text-[10px] font-normal text-emerald-400">(you)</span>
                      )}
                    </p>
                    <p className="text-[10px] text-zinc-500">
                      {entry.exactHits} exact · {entry.adjacentHits} adjacent
                    </p>
                  </div>
                </div>

                <span className="score-nums font-extrabold text-emerald-400">
                  {entry.totalPoints} pts
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}