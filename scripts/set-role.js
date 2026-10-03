// Usage: npm run set-role -- someone@example.com extension_officer
import { db, pool } from '../db.js';
const [email, role] = process.argv.slice(2);
const ROLES = ['farmer', 'extension_officer', 'admin'];
if (!email || !ROLES.includes(role)) {
  console.error(`Usage: npm run set-role -- <email> <${ROLES.join('|')}>`);
  process.exit(1);
}
const r = await db.prepare('UPDATE users SET role=? WHERE email=?').run(role, email.trim().toLowerCase());
console.log(r.changes ? `${email} is now ${role}` : `No user with email ${email}`);
await pool.end();
process.exit(r.changes ? 0 : 1);
