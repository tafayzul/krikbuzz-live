import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool } from './db.js';

async function seedAdmin() {
  const name = process.env.ADMIN_NAME || 'Krikbuzz Admin';
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';

  if (!email || password.length < 6) {
    console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (min 6 chars) in server/.env first.');
    process.exitCode = 1;
    await pool.end();
    return;
  }

  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'admin')
       ON CONFLICT (email)
       DO UPDATE SET role = 'admin', name = EXCLUDED.name, password_hash = EXCLUDED.password_hash
       RETURNING id, name, email, role`,
      [name, email, passwordHash]
    );
    console.log('Admin account ready:', result.rows[0]);
  } catch (err) {
    console.error('Failed to seed admin:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

seedAdmin();

