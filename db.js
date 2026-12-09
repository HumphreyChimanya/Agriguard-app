import pg from 'pg';

const { Pool } = pg;
const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL is required, e.g. postgres://user:pass@localhost:5432/mbewu. See .env.example.');
}
// Heroku Postgres requires SSL but presents a cert that isn't in Node's CA store.
// Detected via DYNO (Heroku sets this on every dyno), not NODE_ENV=production - the
// Dockerfile also sets NODE_ENV=production for a plain local/Docker Postgres with no SSL.
const useSsl = process.env.PGSSLMODE !== 'disable' && (Boolean(process.env.DYNO) || process.env.PGSSLMODE === 'require' || /sslmode=require/.test(connectionString));
export const pool = new Pool({
  connectionString,
  max: Number(process.env.PG_POOL_MAX || 10),
  ssl: useSsl ? { rejectUnauthorized: false } : false,
});
// Without this, an idle pooled connection that drops (network blip, Postgres restart,
// a host recycling connections) crashes the whole process instead of just that query.
pool.on('error', (err) => console.error('[pg pool]', err.message));

// Thin shim so call sites keep the familiar prepare(sql).get/all/run(...args) shape
// from the previous node:sqlite backend, just async. `?` placeholders become $1, $2, ...
const toPg = (sql) => { let i = 0; return sql.replace(/\?/g, () => `$${++i}`); };
export const db = {
  prepare(sql) {
    const text = toPg(sql);
    return {
      async get(...params) { return (await pool.query(text, params)).rows[0]; },
      async all(...params) { return (await pool.query(text, params)).rows; },
      async run(...params) {
        const r = await pool.query(text, params);
        return { changes: r.rowCount, lastInsertRowid: r.rows[0]?.id };
      },
    };
  },
};

await pool.query(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  pass_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'farmer',
  lang TEXT NOT NULL DEFAULT 'en',
  farm_name TEXT NOT NULL DEFAULT '',
  drone_onboarded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  last_login TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at BIGINT NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS fields (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  crop TEXT NOT NULL,
  ha REAL NOT NULL,
  erosion REAL,
  moisture REAL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS fields_user ON fields(user_id);

CREATE TABLE IF NOT EXISTS diagnoses (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  field_id INTEGER REFERENCES fields(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS diagnoses_user ON diagnoses(user_id, id DESC);

CREATE TABLE IF NOT EXISTS listings (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  category TEXT NOT NULL,
  product TEXT NOT NULL,
  qty REAL NOT NULL,
  unit TEXT NOT NULL,
  price REAL,
  location TEXT NOT NULL,
  phone TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  expires_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS listings_active ON listings(status, expires_at, id DESC);
CREATE INDEX IF NOT EXISTS listings_user ON listings(user_id);

CREATE TABLE IF NOT EXISTS listing_reports (
  listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  PRIMARY KEY (listing_id, user_id)
);

CREATE TABLE IF NOT EXISTS usage (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  vision INTEGER NOT NULL DEFAULT 0,
  text INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
`);

// housekeeping
await pool.query('DELETE FROM sessions WHERE expires_at < $1', [Date.now()]);
await pool.query('DELETE FROM usage WHERE day < $1', [new Date(Date.now() - 8 * 86_400_000).toISOString().slice(0, 10)]);
