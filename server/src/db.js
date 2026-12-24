import pg from 'pg';

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is missing in server/.env');
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

// Prevents the Node server from crashing if Neon disconnects an idle connection
pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err.message);
});

export const query = (text, params) => pool.query(text, params);