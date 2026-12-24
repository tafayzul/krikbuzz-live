import { LogOut, Radio, Shield, User } from 'lucide-react';

export default function Header({ wsStatus, user, onOpenAuth, onLogout }) {
  const statusStyles = {
    connected: {
      dot: 'bg-emerald-400 animate-pulse',
      text: 'text-emerald-300',
      border: 'border-emerald-500/30 bg-emerald-500/10',
      label: 'Live',
    },
    reconnecting: {
      dot: 'bg-amber-400 animate-pulse',
      text: 'text-amber-300',
      border: 'border-amber-500/30 bg-amber-500/10',
      label: 'Reconnecting',
    },
    disconnected: {
      dot: 'bg-rose-400',
      text: 'text-rose-300',
      border: 'border-rose-500/30 bg-rose-500/10',
      label: 'Offline',
    },
  };

  const badge = statusStyles[wsStatus] || statusStyles.disconnected;

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0d1016]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 ring-1 ring-emerald-500/40"
            aria-hidden="true"
          >
            <Radio className="h-5 w-5 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-base font-extrabold tracking-tight text-white sm:text-lg">
              Krikbuzz <span className="text-emerald-400">Live</span>
            </h1>
            <p className="hidden text-xs text-zinc-400 sm:block">
              Match Centre · Real-Time Feed &amp; AI Analyst
            </p>
          </div>
        </div>

        {/* Live status + Auth actions */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${badge.border} ${badge.text}`}
            role="status"
            aria-live="polite"
          >
            <span className={`h-2 w-2 rounded-full ${badge.dot}`} aria-hidden="true" />
            <span>{badge.label}</span>
          </div>

          {user ? (
            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-2 rounded-full border border-white/10 bg-zinc-900 px-3 py-1 text-xs sm:flex">
                {user.role === 'admin' ? (
                  <Shield className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                ) : (
                  <User className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                )}
                <span className="font-medium text-zinc-100">{user.name}</span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    user.role === 'admin'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-zinc-800 text-zinc-300'
                  }`}
                >
                  {user.role}
                </span>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-rose-500/40 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                aria-label="Log out"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-100 transition hover:border-white/25 hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                Log in
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('signup')}
                className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                Sign up
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}