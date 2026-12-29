import type { Db } from './context.ts';
export const audit = (db: Db, e: { actor: string | null; action: string; type: string; id: string; reason?: string | null; details?: object }) =>
  db.query('INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, reason, details) VALUES ($1,$2,$3,$4,$5,$6)',
    [e.actor, e.action, e.type, e.id, e.reason ?? null, e.details ?? {}]);
