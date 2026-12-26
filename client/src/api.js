const rawApiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const rawWsUrl = import.meta.env.VITE_WS_URL || 'ws://localhost:5000';

export const API_URL = rawApiUrl.replace(/\/+$/, '');
export const WS_URL = rawWsUrl.replace(/\/+$/, '');

async function apiRequest(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const err = new Error(data.error || `Request failed (${response.status})`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export const api = {
  signup: (payload) => apiRequest('/api/auth/signup', { method: 'POST', body: payload }),
  login: (payload) => apiRequest('/api/auth/login', { method: 'POST', body: payload }),
  getMatches: () => apiRequest('/api/matches'),
  getBalls: (matchId, since = 0) =>
    apiRequest(`/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`),
  simulateMatch: (matchId, action, token) =>
    apiRequest(`/api/matches/${encodeURIComponent(matchId)}/simulate`, {
      method: 'POST',
      body: { action },
      token,
    }),
  submitPrediction: (matchId, payload, token) =>
    apiRequest(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
      method: 'POST',
      body: payload,
      token,
    }),
  getLeaderboard: (matchId) =>
    apiRequest(`/api/matches/${encodeURIComponent(matchId)}/leaderboard`),
  getChat: (matchId) => apiRequest(`/api/matches/${encodeURIComponent(matchId)}/chat`),
  sendChat: (matchId, message, token) =>
    apiRequest(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
      method: 'POST',
      body: { text: message },
      token,
    }),
  askMatch: (matchId, question) =>
    apiRequest(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
      method: 'POST',
      body: { question },
    }),
  getScorecard: (matchId, innings) =>
    apiRequest(
      `/api/matches/${encodeURIComponent(matchId)}/scorecard${
        innings ? `?innings=${encodeURIComponent(innings)}` : ''
      }`
    ),
  getSummary: (matchId, innings) =>
    apiRequest(
      `/api/matches/${encodeURIComponent(matchId)}/summary${
        innings ? `?innings=${encodeURIComponent(innings)}` : ''
      }`
    ),
  getPoll: (matchId) =>
    apiRequest(`/api/matches/${encodeURIComponent(matchId)}/predictions/poll`),
};