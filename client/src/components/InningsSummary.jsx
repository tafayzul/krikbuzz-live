import { useState } from 'react';
import { FileText, Sparkles, Loader2, RefreshCw } from 'lucide-react';
import { api } from '../api';

export default function InningsSummary({ matchId, innings }) {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleGenerate() {
    if (!matchId) return;
    setLoading(true);
    setError('');
    try {
      const data = await api.getSummary(matchId, innings);
      setSummary(data);
    } catch (err) {
      setError(err.message || 'Failed to generate innings summary.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section
      aria-label="AI innings summary"
      className="rounded-2xl border border-white/10 bg-[#11151d] p-4 shadow-lg sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <h2 className="text-sm font-bold text-white">AI Innings Summary</h2>
          {innings && (
            <span className="rounded-full bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold text-zinc-400 ring-1 ring-white/10">
              Innings {innings}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleGenerate}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 ring-1 ring-emerald-500/40 transition hover:bg-emerald-500/25 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : summary ? (
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {loading ? 'Summarizing...' : summary ? 'Refresh Summary' : 'Generate AI Summary'}
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-xs font-medium text-rose-300">
          {error}
        </p>
      )}

      {!summary && !error && (
        <p className="mt-3 text-xs text-zinc-500">
          Click <strong className="text-zinc-300">Generate AI Summary</strong> for a 3-bullet
          broadcast recap grounded strictly in PostgreSQL stats (cached per sequence number to save
          free-tier AI quota).
        </p>
      )}

      {summary && (
        <div className="mt-3 rounded-xl border border-white/5 bg-[#0b0e14] p-3.5">
          <ul className="space-y-2 text-xs leading-relaxed text-zinc-200">
            {summary.bullets.map((bullet, idx) => (
              <li key={idx} className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" aria-hidden="true" />
                <span>{bullet}</span>
              </li>
            ))}
          </ul>

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/5 pt-2.5 text-[10px] text-zinc-500">
            <span
              className={`rounded px-1.5 py-0.5 font-bold uppercase ${
                summary.source === 'ai'
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-zinc-800 text-zinc-300'
              }`}
            >
              {summary.source === 'ai' ? 'Gemini AI' : 'DB Summary'}
            </span>
            {summary.cached && (
              <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-bold uppercase text-sky-300">
                Cached · 0 AI calls
              </span>
            )}
            <span className="score-nums">Innings {summary.innings} · Seq #{summary.matchSeq}</span>
          </div>
        </div>
      )}
    </section>
  );
}