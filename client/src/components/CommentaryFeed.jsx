import { Sparkles, Activity } from 'lucide-react';
import { getBallBadgeClass } from './Scoreboard';

export default function CommentaryFeed({ balls }) {
  const newestFirst = [...balls].reverse().slice(0, 40);

  return (
    <section
      aria-label="Ball-by-ball commentary"
      className="flex flex-col rounded-2xl border border-white/10 bg-[#11151d] p-4 shadow-lg sm:p-5"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <h2 className="text-sm font-bold tracking-wide text-white">Ball-by-Ball Commentary</h2>
        </div>
        <span className="score-nums text-xs text-zinc-500">{balls.length} deliveries</span>
      </div>

      {newestFirst.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/10 bg-[#0b0e14] py-12 text-center">
          <Activity className="mb-2 h-6 w-6 text-zinc-600" aria-hidden="true" />
          <p className="text-sm font-medium text-zinc-300">No deliveries bowled yet</p>
          <p className="mt-1 max-w-xs text-xs text-zinc-500">
            Log in as admin and click Start Live Sim to stream balls in real time.
          </p>
        </div>
      ) : (
        <ul
          className="max-h-[460px] space-y-2.5 overflow-y-auto pr-1"
          aria-live="polite"
          aria-relevant="additions"
        >
          {newestFirst.map((ball) => (
            <li
              key={ball.seq}
              className={`rounded-xl border p-3 transition ${
                ball.isWicket
                  ? 'border-rose-500/35 bg-rose-500/5'
                  : ball.runsOffBat === 6
                    ? 'border-emerald-500/35 bg-emerald-500/5'
                    : ball.runsOffBat === 4
                      ? 'border-sky-500/30 bg-sky-500/5'
                      : 'border-white/5 bg-[#0b0e14]'
              }`}
            >
              <div className="flex items-start gap-3">
                {/* Event badge */}
                <div className="flex shrink-0 flex-col items-center gap-1">
                  <span
                    className={`score-nums inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-xs font-extrabold ${getBallBadgeClass(
                      ball.eventLabel
                    )}`}
                  >
                    {ball.eventLabel}
                  </span>
                  <span className="score-nums text-[10px] font-medium text-zinc-500">
                    {ball.overNumber - 1}.{ball.ballInOver}
                  </span>
                </div>

                {/* Details + commentary */}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-zinc-200">
                      {ball.bowler} <span className="text-zinc-500">to</span> {ball.batter}
                    </p>
                    <div className="flex items-center gap-1.5">
                      {ball.commentarySource === 'ai' && (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                          <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                          AI
                        </span>
                      )}
                      <span className="score-nums text-[10px] text-zinc-500">
                        {ball.score.runs}/{ball.score.wickets} · #{ball.seq}
                      </span>
                    </div>
                  </div>

                  <p className="mt-1 text-xs leading-relaxed text-zinc-300">
                    {ball.commentary ? (
                      ball.commentary
                    ) : (
                      <span className="italic text-zinc-500">Generating commentary...</span>
                    )}
                  </p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}