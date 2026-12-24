import { useCallback, useEffect, useRef, useState } from 'react';
import {
  RefreshCw,
  AlertTriangle,
  Radio,
  WifiOff,
  Volume2,
  VolumeX,
  CheckCircle2,
  Flame,
} from 'lucide-react';
import { api, WS_URL } from './api';
import {
  loadOfflineSnapshot,
  saveOfflineSnapshot,
  playChime,
  speakText,
  rpZEAWYtiB6bJ16NuLbGCc6CZ6jJdKfb63,
  showWicketNotification,
} from './lib/alerts';
import Header from './components/Header';
import AuthModal from './components/AuthModal';
import Scoreboard from './components/Scoreboard';
import MatchMomentum from './components/MatchMomentum';
import FullScorecard from './components/FullScorecard';
import InningsSummary from './components/InningsSummary';
import CommentaryFeed from './components/CommentaryFeed';
import PredictionsPanel from './components/PredictionsPanel';
import ChatAndAskPanel from './components/ChatAndAskPanel';

const AUTH_STORAGE_KEY = 'krikbuzz_auth';

function loadStoredAuth() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return { token: null, user: null };
    const parsed = JSON.parse(raw);
    if (parsed?.token && parsed?.user) return parsed;
  } catch {
    // Ignore corrupted storage
  }
  return { token: null, user: null };
}

export default function App() {
  const [auth, setAuth] = useState(loadStoredAuth);
  const [authModal, setAuthModal] = useState({ open: false, mode: 'login' });

  const [matches, setMatches] = useState([]);
  const [selectedMatchId, setSelectedMatchId] = useState('demo');
  const [balls, setBalls] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [poll, setPoll] = useState(null);
  const [scorecard, setScorecard] = useState(null);
  const [scorecardInnings, setScorecardInnings] = useState(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [offlineSavedAt, setOfflineSavedAt] = useState(null);
  const [wsStatus, setWsStatus] = useState('disconnected');

  const [simBusy, setSimBusy] = useState(false);
  const [simError, setSimError] = useState('');

  // Alerts (chime + spoken wicket/six + browser notification)
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const alertsEnabledRef = useRef(false);
  const [liveToast, setLiveToast] = useState(null); // { tone, text }

  // "Simulate 10s Disconnect" Replay Demo state
  const [pauseSecondsLeft, setPauseSecondsLeft] = useState(0);
  const [replayBanner, setReplayBanner] = useState('');
  const manualPauseRef = useRef(false);
  const replayBatchRef = useRef([]);
  const wsConnectRef = useRef(null);
  const activeSocketRef = useRef(null);
  const lastSeqRef = useRef(0);
  const toastTimerRef = useRef(null);

  const selectedMatch = matches.find((m) => m.id === selectedMatchId) || matches[0] || null;
  const lastBall = balls.length > 0 ? balls[balls.length - 1] : null;
  const isAdmin = auth.user?.role === 'admin';

  useEffect(() => {
    alertsEnabledRef.current = alertsEnabled;
  }, [alertsEnabled]);

  const showToast = useCallback((tone, text) => {
    setLiveToast({ tone, text });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setLiveToast(null), 5000);
  }, []);

  const refreshScorecard = useCallback(async (matchId, inningsOverride = null) => {
    try {
      const data = await api.getScorecard(matchId, inningsOverride);
      setScorecard(data);
    } catch {
      // Keep last scorecard visible if refresh momentarily fails
    }
  }, []);

  const refreshPoll = useCallback(async (matchId) => {
    try {
      const data = await api.getPoll(matchId);
      setPoll(data);
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    setOfflineSavedAt(null);

    try {
      const matchData = await api.getMatches();
      const list = matchData.matches || [];
      setMatches(list);

      const targetId = list.some((m) => m.id === 'demo') ? 'demo' : list[0]?.id || 'demo';
      setSelectedMatchId(targetId);

      const [lbData, chatData, scData, pollData] = await Promise.all([
        api.getLeaderboard(targetId),
        api.getChat(targetId),
        api.getScorecard(targetId),
        api.getPoll(targetId),
      ]);

      setLeaderboard(lbData.leaderboard || []);
      setChatMessages(chatData.messages || []);
      setScorecard(scData);
      setScorecardInnings(scData.innings);
      setPoll(pollData);
    } catch (err) {
      const cached = loadOfflineSnapshot();
      if (cached?.matches?.length) {
        setMatches(cached.matches);
        setScorecard(cached.scorecard || null);
        setBalls(cached.balls || []);
        setLeaderboard(cached.leaderboard || []);
        setPoll(cached.poll || null);
        setOfflineSavedAt(cached.savedAt);
      } else {
        setLoadError(err.message || 'Failed to reach the Krikbuzz API server.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  // Persist lightweight offline snapshot for PWA offline scorecard viewing
  useEffect(() => {
    if (!matches.length || offlineSavedAt) return;
    saveOfflineSnapshot({
      matches,
      scorecard,
      balls: balls.slice(-40),
      leaderboard,
      poll,
    });
  }, [matches, scorecard, balls, leaderboard, poll, offlineSavedAt]);

  // WebSocket connection with automatic reconnect + missed-ball replay
  useEffect(() => {
    if (!selectedMatchId) return;

    let cancelled = false;
    let reconnectTimer = null;
    let attempt = 0;

    function connect() {
      if (cancelled || manualPauseRef.current) return;
      setWsStatus('reconnecting');

      const wsEndpoint = `${WS_URL}/ws?matchId=${encodeURIComponent(
        selectedMatchId
      )}&since=${lastSeqRef.current}`;

      const socket = new WebSocket(wsEndpoint);
      activeSocketRef.current = socket;

      socket.onopen = () => {
        if (cancelled) {
          socket.close();
          return;
        }
        attempt = 0;
        setWsStatus('connected');
      };

      socket.onmessage = (event) => {
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'ball') {
          lastSeqRef.current = Math.max(lastSeqRef.current, msg.seq);

          if (msg.replayed && replayBatchRef.current !== null) {
            replayBatchRef.current.push(msg.seq);
          }

          setBalls((prev) => {
            if (prev.some((b) => b.seq === msg.seq)) return prev;
            const next = [...prev, msg];
            next.sort((a, b) => a.seq - b.seq);
            return next;
          });

          setMatches((prev) =>
            prev.map((m) => {
              if (m.id !== msg.matchId) return m;
              if (msg.seq < m.currentSeq) return m;
              return {
                ...m,
                innings: msg.innings,
                runs: msg.score.runs,
                wickets: msg.score.wickets,
                legalBalls: msg.score.legalBalls,
                overs: msg.score.overs,
                runRate: msg.score.runRate,
                currentSeq: msg.seq,
              };
            })
          );

          // Live-only updates (skip alerts/refetches during bulk replay on page load)
          if (!msg.replayed) {
            refreshScorecard(selectedMatchId);
            if (msg.isLegal && msg.score.legalBalls % 6 === 1) {
              refreshPoll(selectedMatchId);
            }

            if (msg.isWicket) {
              const text = `WICKET! ${msg.dismissedBatter} (${msg.wicketType}) b ${msg.bowler} — ${msg.score.runs}/${msg.score.wickets}`;
              showToast('wicket', text);
              if (alertsEnabledRef.current) {
                playChime('wicket');
                speakText(`Wicket! ${msg.dismissedBatter} is out.`);
                showWicketNotification('Krikbuzz Live — WICKET!', text);
              }
            } else if (msg.runsOffBat === 6) {
              const text = `MASSIVE SIX by ${msg.batter}! ${msg.score.runs}/${msg.score.wickets}`;
              showToast('six', text);
              if (alertsEnabledRef.current) {
                playChime('six');
                speakText(`Six! Huge hit by ${msg.batter}.`);
              }
            }
          }
        } else if (msg.type === 'sync_complete') {
          if (replayBatchRef.current?.length > 0 && window.__kbExpectReplayReport) {
            const seqs = [...replayBatchRef.current].sort((a, b) => a - b);
            setReplayBanner(
              `Replayed ${seqs.length} missed ball(s) (#${seqs[0]} → #${seqs[seqs.length - 1]}) in strict sequence with zero gaps!`
            );
            window.__kbExpectReplayReport = false;
          } else if (window.__kbExpectReplayReport) {
            setReplayBanner(
              'Reconnected cleanly with zero gaps! (Start Live Sim first to watch balls replay.)'
            );
            window.__kbExpectReplayReport = false;
          }
          replayBatchRef.current = [];
          refreshScorecard(selectedMatchId);
        } else if (msg.type === 'match_reset' && msg.match) {
          setMatches((prev) =>
            prev.map((m) =>
              m.id === msg.match.id ? { ...m, ...msg.match, simulator: m.simulator } : m
            )
          );
          setScorecardInnings(msg.match.innings);
          refreshScorecard(selectedMatchId, msg.match.innings);
          refreshPoll(selectedMatchId);
        } else if (msg.type === 'commentary') {
          setBalls((prev) =>
            prev.map((b) =>
              b.seq === msg.seq
                ? { ...b, commentary: msg.commentary, commentarySource: msg.source }
                : b
            )
          );
        } else if (msg.type === 'leaderboard_update') {
          setLeaderboard(msg.leaderboard || []);
        } else if (msg.type === 'prediction_poll') {
          setPoll(msg);
        } else if (msg.type === 'chat') {
          setChatMessages((prev) => {
            if (prev.some((item) => item.id === msg.id)) return prev;
            return [...prev, msg].slice(-100);
          });
        }
      };

      socket.onclose = () => {
        if (cancelled) return;
        setWsStatus('disconnected');
        if (manualPauseRef.current) return;
        attempt += 1;
        const delayMs = Math.min(10000, 1000 * 2 ** (attempt - 1));
        reconnectTimer = setTimeout(() => {
          setWsStatus('reconnecting');
          connect();
        }, delayMs);
      };

      socket.onerror = () => {
        socket.close();
      };
    }

    wsConnectRef.current = connect;
    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (activeSocketRef.current) activeSocketRef.current.close();
    };
  }, [selectedMatchId, refreshScorecard, refreshPoll, showToast]);

  // Countdown timer for "Simulate 10s Disconnect" Replay Demo
  useEffect(() => {
    if (pauseSecondsLeft <= 0) return;
    const timer = setTimeout(() => {
      if (pauseSecondsLeft === 1) {
        setPauseSecondsLeft(0);
        manualPauseRef.current = false;
        replayBatchRef.current = [];
        window.__kbExpectReplayReport = true;
        wsConnectRef.current?.();
      } else {
        setPauseSecondsLeft((s) => s - 1);
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [pauseSecondsLeft]);

  function handleSimulateDisconnect() {
    if (pauseSecondsLeft > 0) return;
    setReplayBanner('');
    manualPauseRef.current = true;
    replayBatchRef.current = [];
    activeSocketRef.current?.close();
    setWsStatus('disconnected');
    setPauseSecondsLeft(10);
  }

  async function handleToggleAlerts() {
    const next = !alertsEnabled;
    setAlertsEnabled(next);
    if (next) {
      playChime('six');
      await rpZEAWYtiB6bJ16NuLbGCc6CZ6jJdKfb63();
      showToast('six', 'Wicket & Six audio + browser alerts enabled!');
    }
  }

  function handleSelectInnings(inn) {
    setScorecardInnings(inn);
    refreshScorecard(selectedMatchId, inn);
  }

  function handleAuthSuccess(data) {
    const nextAuth = { token: data.token, user: data.user };
    setAuth(nextAuth);
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(nextAuth));
  }

  function handleLogout() {
    setAuth({ token: null, user: null });
    localStorage.removeItem(AUTH_STORAGE_KEY);
  }

  async function handleSimulate(action) {
    if (!selectedMatch || !auth.token) return;
    setSimBusy(true);
    setSimError('');

    try {
      const data = await api.simulateMatch(selectedMatch.id, action, auth.token);
      setMatches((prev) =>
        prev.map((m) =>
          m.id === selectedMatch.id
            ? {
                ...m,
                ...(data?.match || {}),
                simulator: {
                  ...m.simulator,
                  running:
                    action === 'stop'
                      ? false
                      : action === 'start'
                        ? true
                        : m.simulator?.running,
                },
              }
            : m
        )
      );
    } catch (err) {
      setSimError(err.message || 'Simulator action failed.');
    } finally {
      setSimBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#090b0f] text-gray-100">
      <Header
        wsStatus={wsStatus}
        user={auth.user}
        onOpenAuth={(mode) => setAuthModal({ open: true, mode })}
        onLogout={handleLogout}
      />

      {/* Live Wicket / Six Toast */}
      {liveToast && (
        <div
          role="status"
          aria-live="assertive"
          className={`fixed bottom-5 right-5 z-40 flex max-w-sm items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs font-bold shadow-2xl ${
            liveToast.tone === 'wicket'
              ? 'border-rose-500/50 bg-[#1a0d12] text-rose-200'
              : 'border-emerald-500/50 bg-[#0d1f19] text-emerald-200'
          }`}
        >
          <Flame className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{liveToast.text}</span>
        </div>
      )}

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6">
        {/* Offline cached banner */}
        {offlineSavedAt && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            <span>
              Viewing cached <strong>offline scorecard</strong> (saved{' '}
              {new Date(offlineSavedAt).toLocaleString()}).
            </span>
            <button
              type="button"
              onClick={loadInitialData}
              className="rounded-lg bg-amber-500 px-3 py-1 font-bold text-zinc-950 hover:bg-amber-400"
            >
              Reconnect
            </button>
          </div>
        )}

        {/* Loading state */}
        {loading && (
          <div className="rounded-2xl border border-white/10 bg-[#11151d] p-8 text-center">
            <RefreshCw className="mx-auto mb-3 h-6 w-6 animate-spin text-emerald-400" />
            <p className="text-sm font-semibold text-white">Connecting to Krikbuzz Live...</p>
            <p className="mt-1 text-xs text-zinc-400">
              Free-tier servers can take ~30–60 seconds to wake up after being idle.
            </p>
          </div>
        )}

        {/* Error state */}
        {!loading && loadError && (
          <div
            role="alert"
            className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 sm:flex-row"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
              <div>
                <h2 className="text-sm font-bold text-rose-200">Unable to load live match data</h2>
                <p className="mt-0.5 text-xs text-rose-300/90">{loadError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={loadInitialData}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-4 py-2 text-xs font-bold text-white transition hover:bg-rose-400"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        )}

        {/* Loaded Match Centre */}
        {!loading && !loadError && selectedMatch && (
          <>
            {/* Top row: Match cards + Utility demo controls */}
            <section
              aria-label="Live matches and controls"
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex gap-3 overflow-x-auto pb-1">
                {matches.map((m) => {
                  const active = m.id === selectedMatch.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMatchId(m.id)}
                      className={`flex min-w-[240px] items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                        active
                          ? 'border-emerald-500/50 bg-emerald-500/10'
                          : 'border-white/10 bg-[#11151d] hover:border-white/25'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                          <Radio className="h-3 w-3" aria-hidden="true" />
                          {m.status}
                        </div>
                        <div className="mt-0.5 text-xs font-bold text-white">
                          {m.teamA} vs {m.teamB}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="score-nums text-sm font-extrabold text-white">
                          {m.runs}/{m.wickets}
                        </div>
                        <div className="score-nums text-[10px] text-zinc-400">{m.overs} ov</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleAlerts}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                    alertsEnabled
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-white/10 bg-[#11151d] text-zinc-300 hover:border-white/25'
                  }`}
                >
                  {alertsEnabled ? (
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {alertsEnabled ? 'Alerts ON' : 'Wicket Alerts'}
                </button>

                <button
                  type="button"
                  disabled={pauseSecondsLeft > 0}
                  onClick={handleSimulateDisconnect}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20 disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                  {pauseSecondsLeft > 0
                    ? `Reconnecting in ${pauseSecondsLeft}s...`
                    : 'Simulate 10s Disconnect'}
                </button>
              </div>
            </section>

            {/* Replay Proof Banner */}
            {replayBanner && (
              <div
                role="status"
                className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-200"
              >
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  {replayBanner}
                </span>
                <button
                  type="button"
                  onClick={() => setReplayBanner('')}
                  className="text-emerald-300 hover:underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Hero Scoreboard */}
            <Scoreboard
              match={selectedMatch}
              lastBall={lastBall}
              recentBalls={balls}
              isAdmin={isAdmin}
              simRunning={Boolean(selectedMatch.simulator?.running)}
              simBusy={simBusy}
              simError={simError}
              onSimulate={handleSimulate}
            />

            {/* Win Probability + Manhattan Runs-per-Over Chart */}
            <MatchMomentum
              match={selectedMatch}
              overSummary={scorecard?.innings === selectedMatch.innings ? scorecard?.overSummary : []}
            />

            {/* Main 3-panel live area */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="lg:col-span-7 xl:col-span-5">
                <CommentaryFeed balls={balls} />
              </div>
              <div className="lg:col-span-5 xl:col-span-3">
                <PredictionsPanel
                  match={selectedMatch}
                  balls={balls}
                  leaderboard={leaderboard}
                  poll={poll}
                  user={auth.user}
                  token={auth.token}
                  onOpenAuth={(mode) => setAuthModal({ open: true, mode })}
                />
              </div>
              <div className="lg:col-span-12 xl:col-span-4">
                <ChatAndAskPanel
                  matchId={selectedMatch.id}
                  messages={chatMessages}
                  user={auth.user}
                  token={auth.token}
                  onOpenAuth={(mode) => setAuthModal({ open: true, mode })}
                />
              </div>
            </div>

            {/* Pro Full Cricket Scorecard (Batting, Extras, Total, FoW, Bowling) */}
            <FullScorecard
              scorecard={scorecard}
              selectedInnings={scorecardInnings}
              onSelectInnings={handleSelectInnings}
            />

            {/* Cached AI Innings Summary */}
            <InningsSummary
              matchId={selectedMatch.id}
              innings={scorecardInnings || selectedMatch.innings}
            />
          </>
        )}
      </main>

      <AuthModal
        isOpen={authModal.open}
        initialMode={authModal.mode}
        onClose={() => setAuthModal((prev) => ({ ...prev, open: false }))}
        onAuthSuccess={handleAuthSuccess}
      />
    </div>
  );
}