import { TrendingUp, BarChart3 } from 'lucide-react';

function estimateWinProb(match) {
  const totalBalls = Math.max(6, (match.totalOvers || 20) * 6);
  const parScore = (match.totalOvers || 20) * 8.5; // 170 par for T20
  const ballsRemaining = Math.max(0, totalBalls - (match.legalBalls || 0));
  const wicketsInHand = Math.max(0, 10 - (match.wickets || 0));

  const resourcePct =
    (ballsRemaining / totalBalls) * (0.35 + 0.65 * (wicketsInHand / 10));
  const projected = Math.round((match.runs || 0) + resourcePct * parScore);
  const diff = projected - parScore;

  const rawProb = (1 / (1 + Math.exp(-diff / 22))) * 100;
  const battingPct = Math.round(Math.min(95, Math.max(5, rawProb)));

  return {
    battingPct,
    bowlingPct: 100 - battingPct,
    projected,
  };
}

export default function MatchMomentum({ match, overSummary = [] }) {
  if (!match) return null;

  const { battingPct, bowlingPct, projected } = estimateWinProb(match);
  const maxRuns = Math.max(12, ...overSummary.map((o) => o.runs));

  return (
    <section
      aria-label="Win probability and runs per over chart"
      className="grid grid-cols-1 gap-4 rounded-2xl border border-white/10 bg-[#11151d] p-4 shadow-lg sm:p-5 lg:grid-cols-12"
    >
      {/* Win Probability */}
      <div className="flex flex-col justify-between gap-3 lg:col-span-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <h2 className="text-sm font-bold text-white">Win Probability</h2>
          </div>
          <span className="rounded bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold text-zinc-400 ring-1 ring-white/10">
            Math Model
          </span>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
            <span className="text-emerald-400">
              {match.battingTeam} {battingPct}%
            </span>
            <span className="text-sky-400">
              {match.bowlingTeam} {bowlingPct}%
            </span>
          </div>
          <div
            className="flex h-3 w-full overflow-hidden rounded-full bg-zinc-900 ring-1 ring-white/10"
            role="img"
            aria-label={`${match.battingTeam} ${battingPct} percent win probability vs ${match.bowlingTeam} ${bowlingPct} percent`}
          >
            <div
              className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-500"
              style={{ width: `${battingPct}%` }}
            />
            <div
              className="h-full bg-gradient-to-r from-sky-500 to-sky-400 transition-all duration-500"
              style={{ width: `${bowlingPct}%` }}
            />
          </div>
          <p className="score-nums mt-2 text-[11px] text-zinc-400">
            Projected {match.battingTeam} score:{' '}
            <strong className="text-zinc-200">{projected}</strong> (par{' '}
            {Math.round((match.totalOvers || 20) * 8.5)})
          </p>
        </div>
      </div>

      {/* Manhattan Runs-Per-Over Bar Chart */}
      <div className="flex flex-col gap-2 border-t border-white/10 pt-4 lg:col-span-7 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <h2 className="text-sm font-bold text-white">Runs per Over (Manhattan)</h2>
          </div>
          <span className="flex items-center gap-1.5 text-[10px] text-zinc-400">
            <span className="inline-block h-2 w-2 rounded-full bg-rose-400" aria-hidden="true" />
            Wicket
          </span>
        </div>

        {overSummary.length === 0 ? (
          <div className="flex h-28 items-center justify-center rounded-xl border border-dashed border-white/10 bg-[#0b0e14] text-xs text-zinc-500">
            Chart appears once balls are bowled.
          </div>
        ) : (
          <div className="flex h-28 items-end gap-2 overflow-x-auto rounded-xl border border-white/5 bg-[#0b0e14] px-3 pb-2 pt-6">
            {overSummary.map((over) => {
             const barHeightPx = Math.max(8, Math.round((over.runs / maxRuns) * 62));
              const barColor =
                over.runs >= 12
                  ? 'bg-emerald-400'
                  : over.runs >= 7
                    ? 'bg-emerald-500/75'
                    : 'bg-zinc-600';

              return (
                <div
                  key={over.overNumber}
                  className="flex min-w-[26px] flex-1 flex-col items-center justify-end gap-1"
                  title={`Over ${over.overNumber}: ${over.runs} runs, ${over.wickets} wicket(s)`}
                >
                  <div className="flex h-full w-full flex-col items-center justify-end gap-0.5">
                    {over.wickets > 0 && (
                      <div className="flex gap-0.5">
                        {Array.from({ length: Math.min(over.wickets, 3) }).map((_, i) => (
                          <span
                            key={i}
                            className="h-2 w-2 rounded-full bg-rose-400 ring-1 ring-rose-950"
                          />
                        ))}
                      </div>
                    )}
                    <span className="score-nums text-[9px] font-semibold text-zinc-400">
                      {over.runs}
                    </span>
                    <div
                      className={`w-full max-w-[22px] rounded-t-md transition-all duration-300 ${barColor}`}
                     style={{ height: `${barHeightPx}px` }}
                    />
                  </div>
                  <span className="score-nums text-[10px] font-medium text-zinc-500">
                    {over.overNumber}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}