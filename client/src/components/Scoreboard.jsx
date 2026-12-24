import { Play, Pause, SkipForward, Zap, Shield } from 'lucide-react';

export function getBallBadgeClass(label) {
  if (label === 'W') return 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/50';
  if (label === '6') return 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/60';
  if (label === '4') return 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/50';
  if (label === 'WD' || label === 'NB') return 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/40';
  return 'bg-zinc-800/90 text-zinc-200 ring-1 ring-white/10';
}

export default function Scoreboard({
  match,
  lastBall,
  recentBalls,
  isAdmin,
  simRunning,
  simBusy,
  simError,
  onSimulate,
}) {
  if (!match) return null;

  const lastTen = recentBalls.slice(-10);

  return (
    <section
      aria-label="Live match scoreboard"
      className="relative overflow-hidden rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-[#121821] via-[#0e131b] to-[#0b0e14] p-5 shadow-xl sm:p-6"
    >
      {/* Subtle stadium emerald glow */}
      <div
        className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative flex flex-col gap-5">
        {/* Top row: match metadata */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-500/30">
              <Zap className="h-3 w-3" aria-hidden="true" />
             Match {Math.ceil(match.innings / 2)} · Inn {((match.innings - 1) % 2) + 1}
            </span>
            <h2 className="text-sm font-semibold text-zinc-200 sm:text-base">{match.title}</h2>
          </div>

          <span className="score-nums rounded-md bg-zinc-900/80 px-2.5 py-1 text-[11px] font-medium text-zinc-400 ring-1 ring-white/10">
            Seq #{match.currentSeq}
          </span>
        </div>

        {/* Main scoreboard */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div aria-live="polite">
            <div className="flex items-baseline gap-3">
              <span className="text-sm font-bold uppercase tracking-widest text-emerald-400">
                {match.battingTeam}
              </span>
              <span className="text-xs text-zinc-500">vs {match.bowlingTeam}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-3">
              <span className="score-nums text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
                {match.runs}/{match.wickets}
              </span>
              <span className="score-nums text-lg font-medium text-zinc-400">
                ({match.overs} / {match.totalOvers} ov)
              </span>
            </div>
          </div>

          {/* Stats pills */}
          <div className="flex flex-wrap gap-2.5">
            <div className="rounded-xl border border-white/10 bg-zinc-900/70 px-3.5 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Run Rate
              </div>
              <div className="score-nums text-lg font-bold text-emerald-400">
                {Number(match.runRate || 0).toFixed(2)}
              </div>
            </div>

            {lastBall && (
              <div className="rounded-xl border border-white/10 bg-zinc-900/70 px-3.5 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Latest
                </div>
                <div className="mt-0.5 flex items-center gap-2">
                  <span
                    className={`inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1.5 text-xs font-bold ${getBallBadgeClass(
                      lastBall.eventLabel
                    )}`}
                  >
                    {lastBall.eventLabel}
                  </span>
                  <span className="max-w-[160px] truncate text-xs font-medium text-zinc-200">
                    {lastBall.batter}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Last 10 balls strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Recent:
            </span>
            {lastTen.length === 0 ? (
              <span className="text-xs text-zinc-500">Waiting for first delivery...</span>
            ) : (
              lastTen.map((ball) => (
                <span
                  key={ball.seq}
                  title={`Seq #${ball.seq}: ${ball.bowler} to ${ball.batter}`}
                  className={`score-nums inline-flex h-7 min-w-7 items-center justify-center rounded-lg px-2 text-xs font-bold ${getBallBadgeClass(
                    ball.eventLabel
                  )}`}
                >
                  {ball.eventLabel}
                </span>
              ))
            )}
          </div>

          {lastBall && (
            <div className="text-xs text-zinc-400">
              Bowling: <span className="font-semibold text-zinc-200">{lastBall.bowler}</span>
            </div>
          )}
        </div>

        {/* Admin-only simulator controls */}
        {isAdmin && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
              <Shield className="h-4 w-4" aria-hidden="true" />
              <span>Admin Simulator</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                  simRunning
                    ? 'bg-emerald-500/25 text-emerald-200'
                    : 'bg-zinc-800 text-zinc-400'
                }`}
              >
                {simRunning ? 'Auto 2.5s' : 'Paused'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={simBusy}
                onClick={() => onSimulate('once')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-100 transition hover:bg-zinc-800 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                Next Ball
              </button>

              {simRunning ? (
                <button
                  type="button"
                  disabled={simBusy}
                  onClick={() => onSimulate('stop')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-300 ring-1 ring-amber-400/40 transition hover:bg-amber-500/30 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  Stop Auto
                </button>
              ) : (
                <button
                  type="button"
                  disabled={simBusy}
                  onClick={() => onSimulate('start')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Start Live Sim
                </button>
              )}
            </div>

            {simError && (
              <p role="alert" className="w-full text-xs font-medium text-rose-300">
                {simError}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}