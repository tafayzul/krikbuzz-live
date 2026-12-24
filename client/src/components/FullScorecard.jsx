import { ClipboardList } from 'lucide-react';

export default function FullScorecard({ scorecard, selectedInnings, onSelectInnings }) {
  if (!scorecard) {
    return (
      <section
        aria-label="Full match scorecard"
        className="rounded-2xl border border-white/10 bg-[#11151d] p-5 text-center text-xs text-zinc-500"
      >
        Loading scorecard...
      </section>
    );
  }

  const inningsList = scorecard.availableInnings || [scorecard.innings];

  return (
    <section
      aria-label="Full match scorecard"
      className="rounded-2xl border border-white/10 bg-[#11151d] p-4 shadow-lg sm:p-5"
    >
      {/* Header + innings switcher */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <h2 className="text-sm font-bold text-white">
            Full Scorecard — {scorecard.battingTeam} Innings
          </h2>
          <span className="score-nums text-xs font-semibold text-zinc-400">
            {scorecard.total.runs}/{scorecard.total.wickets} ({scorecard.total.overs} ov)
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {inningsList.map((inn) => {
            const active = inn === (selectedInnings || scorecard.innings);
            return (
              <button
                key={inn}
                type="button"
                onClick={() => onSelectInnings(inn)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                  active
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'border border-white/10 bg-[#0b0e14] text-zinc-300 hover:border-white/25'
                }`}
              >
             M{Math.ceil(inn / 2)} · Inn {((inn - 1) % 2) + 1}
              </button>
            );
          })}
        </div>
      </div>

      {scorecard.totalDeliveries === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 bg-[#0b0e14] py-8 text-center text-xs text-zinc-500">
          No deliveries recorded for this innings yet.
        </div>
      ) : (
        <div className="space-y-5">
          {/* Batting Table */}
          <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0b0e14]">
            <table className="w-full min-w-[520px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 bg-zinc-900/70 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  <th className="px-3.5 py-2.5">Batter</th>
                  <th className="px-2 py-2.5 text-right">R</th>
                  <th className="px-2 py-2.5 text-right">B</th>
                  <th className="px-2 py-2.5 text-right">4s</th>
                  <th className="px-2 py-2.5 text-right">6s</th>
                  <th className="px-3.5 py-2.5 text-right">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {scorecard.batting.map((b) => (
                  <tr key={b.name} className="hover:bg-white/[0.02]">
                    <td className="px-3.5 py-2.5">
                      <div className="font-semibold text-zinc-100">
                        {b.name}
                        {!b.out && <span className="ml-1 text-emerald-400">*</span>}
                      </div>
                      <div
                        className={`text-[11px] ${
                          b.out ? 'text-zinc-500' : 'text-emerald-400/80'
                        }`}
                      >
                        {b.dismissal}
                      </div>
                    </td>
                    <td className="score-nums px-2 py-2.5 text-right font-extrabold text-white">
                      {b.runs}
                    </td>
                    <td className="score-nums px-2 py-2.5 text-right text-zinc-300">{b.balls}</td>
                    <td className="score-nums px-2 py-2.5 text-right text-zinc-400">{b.fours}</td>
                    <td className="score-nums px-2 py-2.5 text-right text-zinc-400">{b.sixes}</td>
                    <td className="score-nums px-3.5 py-2.5 text-right text-zinc-300">
                      {b.strikeRate.toFixed(1)}
                    </td>
                  </tr>
                ))}

                {/* Extras Row */}
                <tr className="bg-zinc-900/30 text-zinc-300">
                  <td className="px-3.5 py-2 font-medium">Extras</td>
                  <td colSpan={5} className="score-nums px-3.5 py-2 text-right">
                    <strong className="text-white">{scorecard.extras.total}</strong>{' '}
                    <span className="text-zinc-500">
                      (wd {scorecard.extras.wides}, nb {scorecard.extras.noballs})
                    </span>
                  </td>
                </tr>

                {/* Total Row */}
                <tr className="bg-emerald-500/10 text-white">
                  <td className="px-3.5 py-2.5 font-bold">Total</td>
                  <td colSpan={5} className="score-nums px-3.5 py-2.5 text-right font-bold">
                    {scorecard.total.runs}/{scorecard.total.wickets}{' '}
                    <span className="font-normal text-zinc-300">
                      ({scorecard.total.overs} ov, CRR {scorecard.total.runRate.toFixed(2)})
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Fall of Wickets */}
          {scorecard.fallOfWickets.length > 0 && (
            <div>
              <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Fall of Wickets
              </h3>
              <div className="flex flex-wrap gap-2">
                {scorecard.fallOfWickets.map((fow) => (
                  <span
                    key={`${fow.wicketNumber}-${fow.over}`}
                    className="score-nums rounded-lg border border-rose-500/20 bg-rose-500/5 px-2.5 py-1 text-[11px] text-zinc-300"
                  >
                    <strong className="text-rose-300">
                      {fow.score}/{fow.wicketNumber}
                    </strong>{' '}
                    ({fow.batter}, {fow.over})
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Bowling Table */}
          <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0b0e14]">
            <table className="w-full min-w-[520px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 bg-zinc-900/70 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  <th className="px-3.5 py-2.5">Bowler</th>
                  <th className="px-2 py-2.5 text-right">O</th>
                  <th className="px-2 py-2.5 text-right">R</th>
                  <th className="px-2 py-2.5 text-right">W</th>
                  <th className="px-2 py-2.5 text-right">WD</th>
                  <th className="px-2 py-2.5 text-right">NB</th>
                  <th className="px-3.5 py-2.5 text-right">Econ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {scorecard.bowling.map((bw) => (
                  <tr key={bw.name} className="hover:bg-white/[0.02]">
                    <td className="px-3.5 py-2.5 font-semibold text-zinc-100">{bw.name}</td>
                    <td className="score-nums px-2 py-2.5 text-right text-zinc-300">{bw.overs}</td>
                    <td className="score-nums px-2 py-2.5 text-right text-zinc-300">{bw.runs}</td>
                    <td
                      className={`score-nums px-2 py-2.5 text-right font-extrabold ${
                        bw.wickets > 0 ? 'text-emerald-400' : 'text-zinc-400'
                      }`}
                    >
                      {bw.wickets}
                    </td>
                    <td className="score-nums px-2 py-2.5 text-right text-zinc-500">{bw.wides}</td>
                    <td className="score-nums px-2 py-2.5 text-right text-zinc-500">
                      {bw.noballs}
                    </td>
                    <td className="score-nums px-3.5 py-2.5 text-right text-zinc-300">
                      {bw.economy.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}