import { useEffect, useRef, useState } from 'react';
import {
  MessageSquare,
  Sparkles,
  Send,
  ShieldAlert,
  Loader2,
  Mic,
  MicOff,
  Volume2,
} from 'lucide-react';
import { api } from '../api';
import { speakText } from '../lib/alerts';

const QUICK_QUESTIONS = [
  'What is the current score and run rate?',
  'Who is the top scorer?',
  'Who has taken the most wickets?',
  'How many fours and sixes?',
  "What is Virat Kohli's ODI career average?",
];

export default function ChatAndAskPanel({
  matchId,
  messages,
  user,
  token,
  onOpenAuth,
}) {
  const [tab, setTab] = useState('chat');

  // Chat state
  const [chatText, setChatText] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState(null);
  const chatEndRef = useRef(null);

  // Ask the Match + Voice state
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState('');
  const [qaHistory, setQaHistory] = useState([]);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef(null);

  const SpeechRecognition =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  useEffect(() => {
    if (tab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, tab]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  async function handleSendChat(e) {
    e.preventDefault();
    if (!token) {
      onOpenAuth('login');
      return;
    }

    const trimmed = chatText.trim();
    if (!trimmed) return;

    setChatSending(true);
    setChatError(null);

    try {
      await api.sendChat(matchId, trimmed, token);
      setChatText('');
    } catch (err) {
      if (err.status === 422) {
        setChatError({
          type: 'moderation',
          text: err.data?.reason || 'Blocked by AI moderation.',
        });
      } else if (err.status === 429) {
        setChatError({
          type: 'ratelimit',
          text: err.message || 'Max 5 messages per 10 seconds.',
        });
      } else {
        setChatError({
          type: 'error',
          text: err.message || 'Failed to send message.',
        });
      }
    } finally {
      setChatSending(false);
    }
  }

  async function submitQuestion(rawQuestion, spoken = false) {
    const trimmed = rawQuestion.trim();
    if (trimmed.length < 2) return;

    setAsking(true);
    setAskError('');

    try {
      const data = await api.askMatch(matchId, trimmed);
      setQaHistory((prev) => [
        {
          id: `${Date.now()}-${Math.random()}`,
          question: data.question,
          answer: data.answer,
          source: data.source,
          matchSeq: data.matchSeq,
        },
        ...prev,
      ]);
      setQuestion('');
      if (spoken) speakText(data.answer);
    } catch (err) {
      setAskError(err.message || 'Could not reach Ask the Match.');
    } finally {
      setAsking(false);
    }
  }

  function handleAskSubmit(e) {
    e.preventDefault();
    submitQuestion(question, false);
  }

  function handleToggleVoice() {
    if (!SpeechRecognition) {
      setAskError('Voice input works best in Chrome or Edge browsers.');
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    setAskError('');
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onerror = (event) => {
      setListening(false);
      setAskError(`Voice error: ${event.error || 'could not capture audio'}`);
    };
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setQuestion(transcript);
        submitQuestion(transcript, true);
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
  }

  return (
    <section
      aria-label="Fan chat and AI match analyst"
      className="flex h-[560px] flex-col rounded-2xl border border-white/10 bg-[#11151d] p-4 shadow-lg sm:p-5"
    >
      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Interactive panel tabs"
        className="mb-3 grid grid-cols-2 gap-1.5 rounded-xl bg-[#0b0e14] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'chat'}
          onClick={() => setTab('chat')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
            tab === 'chat'
              ? 'bg-emerald-500 text-zinc-950'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
          Fan Chat
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'ask'}
          onClick={() => setTab('ask')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
            tab === 'ask'
              ? 'bg-emerald-500 text-zinc-950'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Ask the Match
        </button>
      </div>

      {/* TAB 1: FAN CHAT */}
      {tab === 'chat' ? (
        <div role="tabpanel" className="flex min-h-0 flex-1 flex-col">
          <div className="mb-2 flex items-center justify-between text-[11px] text-zinc-500">
            <span>AI-moderated · Max 5 msgs / 10s</span>
            <span className="score-nums">{messages.length} msgs</span>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto rounded-xl border border-white/5 bg-[#0b0e14] p-3">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-xs text-zinc-500">
                <MessageSquare className="mb-2 h-5 w-5 text-zinc-600" aria-hidden="true" />
                No messages yet. Say hi!
              </div>
            ) : (
              messages.map((msg) => (
                <div key={msg.id} className="rounded-lg bg-[#12161f] px-3 py-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-emerald-400">
                      {msg.userName}
                      {msg.userRole === 'admin' && (
                        <span className="ml-1.5 rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
                          Admin
                        </span>
                      )}
                    </span>
                    <span className="text-[10px] text-zinc-500">
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="mt-1 break-words text-zinc-200">{msg.message}</p>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          {chatError && (
            <div
              role="alert"
              className="mt-2 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] font-medium text-rose-300"
            >
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {chatError.type === 'moderation' ? 'Blocked (422): ' : ''}
                {chatError.type === 'ratelimit' ? 'Slow down (429): ' : ''}
                {chatError.text}
              </span>
            </div>
          )}

          {user ? (
            <form onSubmit={handleSendChat} className="mt-2.5 flex gap-2">
              <label htmlFor="chat-input" className="sr-only">
                Send a fan chat message
              </label>
              <input
                id="chat-input"
                type="text"
                maxLength={300}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Cheer your team..."
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#0b0e14] px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
              />
              <button
                type="submit"
                disabled={chatSending || !chatText.trim()}
                aria-label="Send message"
                className="inline-flex items-center justify-center rounded-xl bg-emerald-500 px-3.5 py-2 text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                {chatSending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="mt-2.5 w-full rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              Log in to join the live fan chat
            </button>
          )}
        </div>
      ) : (
        /* TAB 2: ASK THE MATCH (with Voice!) */
        <div role="tabpanel" className="flex min-h-0 flex-1 flex-col">
          <p className="mb-2 text-[11px] text-zinc-400">
            Grounded strictly in PostgreSQL match data · Tap the mic to ask by voice.
          </p>

          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {QUICK_QUESTIONS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={asking}
                onClick={() => submitQuestion(chip, false)}
                className="rounded-full border border-white/10 bg-[#0b0e14] px-2.5 py-1 text-[10px] font-medium text-zinc-300 transition hover:border-emerald-500/50 hover:text-emerald-300 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                {chip}
              </button>
            ))}
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto rounded-xl border border-white/5 bg-[#0b0e14] p-3">
            {qaHistory.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-xs text-zinc-500">
                <Sparkles className="mb-2 h-5 w-5 text-emerald-500/60" aria-hidden="true" />
                Ask anything about the live match, or tap the mic!
              </div>
            ) : (
              qaHistory.map((item) => (
                <div key={item.id} className="rounded-xl border border-white/5 bg-[#12161f] p-3 text-xs">
                  <p className="font-semibold text-zinc-100">{item.question}</p>
                  <p className="mt-1.5 leading-relaxed text-zinc-300">{item.answer}</p>
                  <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-zinc-500">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 font-bold uppercase ${
                          item.source === 'ai'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-zinc-800 text-zinc-300'
                        }`}
                      >
                        {item.source === 'ai' ? 'Gemini AI' : 'DB Grounded'}
                      </span>
                      <span className="score-nums">Seq #{item.matchSeq}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => speakText(item.answer)}
                      className="rounded p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-emerald-300"
                      aria-label="Read answer aloud"
                      title="Read answer aloud"
                    >
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {askError && (
            <p role="alert" className="mt-2 text-xs font-medium text-rose-300">
              {askError}
            </p>
          )}

          <form onSubmit={handleAskSubmit} className="mt-2.5 flex gap-2">
            <label htmlFor="ask-input" className="sr-only">
              Ask a question about the match
            </label>
            <input
              id="ask-input"
              type="text"
              maxLength={300}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={listening ? 'Listening...' : 'Ask about score, batters, bowlers...'}
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#0b0e14] px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
            <button
              type="button"
              onClick={handleToggleVoice}
              disabled={asking}
              aria-label={listening ? 'Stop voice input' : 'Ask with voice'}
              title={listening ? 'Stop listening' : 'Ask with voice'}
              className={`inline-flex items-center justify-center rounded-xl border px-3 py-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                listening
                  ? 'animate-pulse border-rose-400 bg-rose-500/20 text-rose-300'
                  : 'border-white/10 bg-[#0b0e14] text-zinc-300 hover:border-emerald-500/40 hover:text-emerald-300'
              }`}
            >
              {listening ? (
                <MicOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Mic className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="submit"
              disabled={asking || question.trim().length < 2}
              aria-label="Ask AI"
              className="inline-flex items-center justify-center rounded-xl bg-emerald-500 px-3.5 py-2 text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
            >
              {asking ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}