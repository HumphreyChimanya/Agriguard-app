import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { db } from './db.js';

const scrypt = promisify(crypto.scrypt);
const N = 16384, R = 8, P = 1, KEYLEN = 64, MAXMEM = 64 * 1024 * 1024;

export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw, salt, KEYLEN, { N, r: R, p: P, maxmem: MAXMEM });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}
export async function verifyPassword(pw, stored) {
  const parts = String(stored).split('$');
  if (parts[0] !== 'scrypt' || parts.length !== 6) return false;
  const [, n, r, p, s, k] = parts;
  const expected = Buffer.from(k, 'base64');
  const key = await scrypt(pw, Buffer.from(s, 'base64'), expected.length, { N: +n, r: +r, p: +p, maxmem: MAXMEM });
  return crypto.timingSafeEqual(key, expected);
}
// Used to spend the same time on unknown emails as on wrong passwords.
export const DUMMY_HASH = await hashPassword(crypto.randomBytes(12).toString('hex'));

/* ---- sessions ---- */
const DAY = 86_400_000, LIFETIME = 14 * DAY;
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

export async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  await db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)').run(sha(token), userId, now + LIFETIME, now);
  return token;
}
export async function deleteSession(token) {
  if (token) await db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(token));
}
export async function deleteUserSessions(userId) {
  await db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId);
}
export async function sessionUser(token) {
  if (!token || token.length > 100) return null;
  const row = await db.prepare('SELECT s.token_hash AS th, s.expires_at AS exp, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash=?').get(sha(token));
  if (!row) return null;
  if (Number(row.exp) < Date.now()) { await deleteSession(token); return null; }
  if (Number(row.exp) - Date.now() < LIFETIME / 2) await db.prepare('UPDATE sessions SET expires_at=? WHERE token_hash=?').run(Date.now() + LIFETIME, row.th);
  return row;
}
export const publicUser = (u) => ({
  id: u.id, email: u.email, name: u.name, role: u.role, lang: u.lang,
  farmName: u.farm_name, droneOnboarded: !!u.drone_onboarded,
});

/* ---- cookies ---- */
export const COOKIE = 'mbewu_sid';
function parseCookies(h = '') {
  const out = {};
  for (const part of h.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
const cookieOpts = (req) => ({ httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/' });
export const setSessionCookie = (req, res, token) => res.cookie(COOKIE, token, { ...cookieOpts(req), maxAge: LIFETIME });
export const clearSessionCookie = (req, res) => res.clearCookie(COOKIE, cookieOpts(req));

/* ---- middleware ---- */
export async function attachUser(req, res, next) {
  const t = parseCookies(req.headers.cookie || '')[COOKIE];
  req.sessionToken = t || null;
  try { req.user = await sessionUser(t); next(); } catch (e) { next(e); }
}
export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please sign in to continue.' });
  next();
}
// Cookies are SameSite=Lax. This adds a second layer: state-changing requests must carry a custom
// header (which browsers will not send cross-site without a CORS preflight) and a matching Origin.
export function csrfGuard(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  if (req.get('x-requested-with') !== 'mbewu') return res.status(403).json({ error: 'Blocked: missing request header.' });
  const origin = req.get('origin');
  if (origin) {
    let ok = false;
    try { ok = new URL(origin).host === req.get('host'); } catch { /* invalid origin */ }
    if (!ok) return res.status(403).json({ error: 'Blocked: cross-site request.' });
  }
  next();
}

/* ---- login throttling (in memory; fine for one instance) ---- */
const WINDOW = 15 * 60_000, MAX_FAILS = 5;
const fails = new Map();
export function throttleWait(key) {
  const f = fails.get(key);
  if (!f) return 0;
  if (Date.now() - f.first > WINDOW) { fails.delete(key); return 0; }
  return f.n >= MAX_FAILS ? Math.ceil((f.first + WINDOW - Date.now()) / 1000) : 0;
}
export function throttleFail(key) {
  const f = fails.get(key);
  if (!f || Date.now() - f.first > WINDOW) fails.set(key, { n: 1, first: Date.now() });
  else f.n++;
}
export const throttleClear = (key) => fails.delete(key);
setInterval(() => { for (const [k, f] of fails) if (Date.now() - f.first > WINDOW) fails.delete(k); }, WINDOW).unref();
setInterval(() => { db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now()).catch((e) => console.error('[sessions cleanup]', e.message)); }, 3_600_000).unref();

/* ---- password rules ---- */
const COMMON = new Set(['password', '12345678', '123456789', 'qwertyui', 'password1', 'iloveyou', 'zambia123', 'lusaka123', '11111111', 'abcd1234']);
export function checkPassword(pw, email) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Use a password with at least 8 characters.';
  if (pw.length > 128) return 'That password is too long (128 characters at most).';
  if (COMMON.has(pw.toLowerCase())) return 'That password is too common. Choose something less guessable.';
  if (email && pw.toLowerCase() === email.toLowerCase()) return 'Your password cannot be your email address.';
  return null;
}
