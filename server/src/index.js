import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { query } from './db.js';
import authRoutes from './routes/auth.js';
import matchRoutes from './routes/matches.js';
import predictionRoutes from './routes/predictions.js';
import chatRoutes from './routes/chat.js';
import askRoutes from './routes/ask.js';
import extrasRoutes from './routes/extras.js';
import { attachWebSocketServer, broadcast, setOnClientConnect } from './ws.js';
import { setSimulatorHooks, startSimulator } from './simulator.js';
import { scoreCompletedOver } from './lib/predictions.js';
import { generateBallCommentary } from './lib/ai.js';

const app = express();
const PORT = process.env.PORT || 5000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json());

app.get('/api/health', async (req, res) => {
  try {
    const result = await query('SELECT NOW() AS db_time');
    res.json({
      status: 'ok',
      service: 'krikbuzz-live-api',
      database: 'connected',
      dbTime: result.rows[0].db_time,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Health check DB error:', err.message);
    res.status(500).json({
      status: 'error',
      service: 'krikbuzz-live-api',
      database: 'disconnected',
      timestamp: new Date().toISOString(),
    });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/matches', matchRoutes);
app.use('/api/matches', predictionRoutes);
app.use('/api/matches', chatRoutes);
app.use('/api/matches', askRoutes);
app.use('/api/matches', extrasRoutes);

async function handleBallCommentary(ball) {
  const { text, source } = await generateBallCommentary(ball);
  await query(
    'UPDATE balls SET commentary = $1 WHERE match_id = $2 AND seq = $3',
    [text, ball.matchId, ball.seq]
  );
  broadcast(ball.matchId, {
    type: 'commentary',
    matchId: ball.matchId,
    seq: ball.seq,
    commentary: text,
    source,
  });
}

setSimulatorHooks({
  onOverComplete: scoreCompletedOver,
  onBallEmitted: handleBallCommentary,
});

// Ensure the demo match is always live whenever any viewer or test connects via WebSocket
// (still auto-pauses after 10 minutes with 0 viewers to save Neon free-tier CU-hours!)
setOnClientConnect((matchId) => {
  if (matchId === 'demo') {
    startSimulator('demo');
  }
});

const server = http.createServer(app);
attachWebSocketServer(server);

server.on('error', (err) => {
  console.error('Server failed to start:', err.message);
  process.exit(1);
});

server.listen(PORT, () => {
  console.log(`HTTP server running on http://localhost:${PORT}`);
  console.log(`WebSocket ready at ws://localhost:${PORT}/ws?matchId=demo&since=0`);
});