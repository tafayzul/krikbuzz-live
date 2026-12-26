import { WebSocketServer, WebSocket } from 'ws';
import { query } from './db.js';
import { formatBall } from './lib/cricket.js';

// Map of matchId -> Set of client state objects
const rooms = new Map();
let onClientConnectHook = null;

export function setOnClientConnect(fn) {
  onClientConnectHook = fn;
}

function getRoom(matchId) {
  if (!rooms.has(matchId)) {
    rooms.set(matchId, new Set());
  }
  return rooms.get(matchId);
}

function sendRaw(ws, serialized) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(serialized);
  }
}

function sendJson(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function getClientCount(matchId) {
  return rooms.get(matchId)?.size || 0;
}

export function broadcast(matchId, payload) {
  const room = rooms.get(matchId);
  if (!room) return;

  // Serialize once instead of once per client (faster for 50+ fans!)
  const serialized = JSON.stringify(payload);
  for (const client of room) {
    sendRaw(client.ws, serialized);
  }
}

export function broadcastBall(matchId, ball) {
  const room = rooms.get(matchId);
  if (!room) return;

  const message = { type: 'ball', ...ball, replayed: false };
  const serialized = JSON.stringify(message);

  for (const client of room) {
    if (client.replaying) {
      // Hold live balls until DB replay finishes to preserve strict order
      client.buffer.push(message);
    } else if (ball.seq > client.lastSentSeq) {
      client.lastSentSeq = ball.seq;
      sendRaw(client.ws, serialized);
    }
  }
}

export function attachWebSocketServer(httpServer) {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const matchId = (url.searchParams.get('matchId') || 'demo').trim();
    const rawSince = Number.parseInt(url.searchParams.get('since') || '0', 10);
    const since = Number.isFinite(rawSince) && rawSince > 0 ? rawSince : 0;

    const client = {
      ws,
      matchId,
      isAlive: true,
      replaying: true,
      buffer: [],
      lastSentSeq: since,
    };

    const room = getRoom(matchId);
    room.add(client);

    // Auto-start demo simulator whenever a viewer or test connects (still pauses after 10m idle!)
    if (typeof onClientConnectHook === 'function') {
      try {
        onClientConnectHook(matchId);
      } catch (err) {
        console.error('onClientConnect hook error:', err.message);
      }
    }

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('close', () => {
      room.delete(client);
      if (room.size === 0) {
        rooms.delete(matchId);
      }
    });

    ws.on('error', (err) => {
      console.error('WebSocket client error:', err.message);
    });

    try {
      const result = await query(
        `SELECT * FROM balls
         WHERE match_id = $1 AND seq > $2
         ORDER BY seq ASC
         LIMIT 1000`,
        [matchId, since]
      );

      for (const row of result.rows) {
        const ball = formatBall(row);
        if (ball.seq > client.lastSentSeq) {
          client.lastSentSeq = ball.seq;
          sendJson(ws, { type: 'ball', ...ball, replayed: true });
        }
      }

      // Flush live balls that arrived while we queried PostgreSQL
      client.buffer.sort((a, b) => a.seq - b.seq);
      for (const liveMsg of client.buffer) {
        if (liveMsg.seq > client.lastSentSeq) {
          client.lastSentSeq = liveMsg.seq;
          sendJson(ws, liveMsg);
        }
      }
      client.buffer = [];
      client.replaying = false;

      sendJson(ws, {
        type: 'sync_complete',
        matchId,
        lastSeq: client.lastSentSeq,
      });
    } catch (err) {
      console.error('WebSocket replay error:', err.message);
      client.replaying = false;
      client.buffer = [];
      sendJson(ws, { type: 'error', message: 'Failed to replay missed balls' });
    }
  });

  // Heartbeat cleans up dead/dropped connections every 30s (saves RAM on Render free tier)
  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const client of room) {
        if (!client.isAlive) {
          client.ws.terminate();
          room.delete(client);
          continue;
        }
        client.isAlive = false;
        client.ws.ping();
      }
    }
  }, 30000);

  wss.on('close', () => clearInterval(heartbeat));

  return wss;
}