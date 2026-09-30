import { db } from './db.js';

const env = process.env;
const TZ_OFFSET_H = Number(env.TZ_OFFSET_HOURS ?? 2); // Zambia is UTC+2: limits reset at local midnight
const BASE = { vision: Number(env.DAILY_VISION_LIMIT || 60), text: Number(env.DAILY_TEXT_LIMIT || 100) };
const MULT = { farmer: 1, extension_officer: 3, admin: 5 };
const KINDS = new Set(['vision', 'text']);

const dayKey = () => new Date(Date.now() + TZ_OFFSET_H * 3_600_000).toISOString().slice(0, 10);
export const limitsFor = (role) => {
  const m = MULT[role] || 1;
  return { vision: BASE.vision * m, text: BASE.text * m };
};
export function usageFor(user) {
  const row = db.prepare('SELECT vision, text FROM usage WHERE user_id=? AND day=?').get(user.id, dayKey()) || { vision: 0, text: 0 };
  const L = limitsFor(user.role);
  return { vision: { used: row.vision, limit: L.vision }, text: { used: row.text, limit: L.text } };
}
// Every call is one synchronous block, so check-then-update cannot interleave in a single process.
export function takeQuota(user, kind, n = 1) {
  if (!KINDS.has(kind)) throw new Error('bad quota kind');
  const day = dayKey(), limit = limitsFor(user.role)[kind];
  db.prepare('INSERT OR IGNORE INTO usage(user_id, day) VALUES(?, ?)').run(user.id, day);
  const row = db.prepare(`SELECT ${kind} AS used FROM usage WHERE user_id=? AND day=?`).get(user.id, day);
  if (row.used + n > limit) return false;
  db.prepare(`UPDATE usage SET ${kind} = ${kind} + ? WHERE user_id=? AND day=?`).run(n, user.id, day);
  return true;
}
export function refundQuota(user, kind, n = 1) {
  if (!KINDS.has(kind)) return;
  db.prepare(`UPDATE usage SET ${kind} = MAX(0, ${kind} - ?) WHERE user_id=? AND day=?`).run(n, user.id, dayKey());
}
