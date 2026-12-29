import { Router } from 'express';
import { z } from 'zod';
import type { Deps } from '../lib/context.ts';
import { inTransaction } from '../lib/context.ts';
import { ApiError, notFound } from '../lib/errors.ts';
import { requirePhone, requireUser, userOf } from './auth.ts';

export const registration = z.string().max(20).transform((v) => v.toUpperCase().replace(/[^A-Z0-9]/g, ''))
  .refine((v) => v.length >= 4 && v.length <= 10, 'Enter the registration number, like KDL 123A.')
  .transform((v) => v.replace(/^(K[A-Z]{2})(\d{3}[A-Z]?)$/, '$1 $2'));
const input = z.object({
  registration,
  make: z.string().trim().min(1, 'Enter the make.').max(40),
  model: z.string().trim().min(1, 'Enter the model.').max(40),
  categoryId: z.uuid('Choose the vehicle type.'),
  notes: z.string().trim().max(200).optional(),
  isPrimary: z.boolean().default(false),
});
const COLUMNS = `v.id, v.registration, v.make, v.model, v.notes, v.is_primary AS "isPrimary",
  v.category_id AS "categoryId", c.name AS "categoryName"`;

export function vehicleRoutes(deps: Deps) {
  const r = Router();
  const auth = requireUser(deps);
  const list = async (userId: string) => (await deps.pool.query(
    `SELECT ${COLUMNS} FROM vehicles v JOIN vehicle_categories c ON c.id = v.category_id
     WHERE v.customer_id = $1 AND v.archived_at IS NULL ORDER BY v.is_primary DESC, v.created_at`, [userId])).rows;

  r.get('/vehicle-categories', async (_req, res) => {
    res.json({ items: (await deps.pool.query('SELECT id, name FROM vehicle_categories WHERE active ORDER BY sort, name')).rows });
  });
  r.get('/vehicles', auth, async (req, res) => { res.json({ items: await list(userOf(req).id) }); });

  const save = (id: string | null) => async (userId: string, body: unknown) => {
    const v = input.parse(body);
    try {
      return await inTransaction(deps.pool, async (db) => {
        await db.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
        const mine = (await db.query('SELECT id, is_primary FROM vehicles WHERE customer_id = $1 AND archived_at IS NULL', [userId])).rows;
        const current = mine.find((m) => m.id === id);
        if (id && !current) throw notFound('Vehicle');
        if (!(await db.query('SELECT 1 FROM vehicle_categories WHERE id = $1 AND active', [v.categoryId])).rowCount) {
          throw new ApiError(400, 'INVALID_INPUT', 'Choose the vehicle type.');
        }
        const primary = v.isPrimary || mine.length === 0 || Boolean(current?.is_primary);
        if (primary) await db.query('UPDATE vehicles SET is_primary = false WHERE customer_id = $1 AND is_primary', [userId]);
        const values = [userId, v.registration, v.make, v.model, v.categoryId, v.notes || null, primary];
        const { rows } = id
          ? await db.query(`UPDATE vehicles SET registration=$2, make=$3, model=$4, category_id=$5, notes=$6, is_primary=$7
              WHERE customer_id=$1 AND id=$8 RETURNING id`, [...values, id])
          : await db.query(`INSERT INTO vehicles (customer_id, registration, make, model, category_id, notes, is_primary)
              VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, values);
        return rows[0].id as string;
      });
    } catch (e) {
      if ((e as { constraint?: string }).constraint === 'vehicles_registration_once') {
        throw new ApiError(409, 'VEHICLE_EXISTS', 'You already added this vehicle.');
      }
      throw e;
    }
  };
  r.post('/vehicles', auth, requirePhone, async (req, res) => {
    const id = await save(null)(userOf(req).id, req.body);
    res.status(201).json((await list(userOf(req).id)).find((v) => v.id === id));
  });
  r.put('/vehicles/:id', auth, async (req, res) => {
    const id = z.uuid().parse(req.params.id);
    await save(id)(userOf(req).id, req.body);
    res.json((await list(userOf(req).id)).find((v) => v.id === id));
  });
  r.delete('/vehicles/:id', auth, async (req, res) => {
    const id = z.uuid().parse(req.params.id);
    await inTransaction(deps.pool, async (db) => {
      const userId = userOf(req).id;
      await db.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
      const active = await db.query(
        `SELECT 1 FROM bookings WHERE vehicle_id = $1 AND customer_id = $2 AND status NOT IN ('collected','cancelled') LIMIT 1`, [id, userId]);
      if (active.rowCount) throw new ApiError(409, 'VEHICLE_IN_USE', 'This vehicle has an active booking.');
      const gone = await db.query(
        `UPDATE vehicles SET archived_at = $3, is_primary = false WHERE id = $1 AND customer_id = $2 AND archived_at IS NULL`, [id, userId, deps.now()]);
      if (!gone.rowCount) throw notFound('Vehicle');
      await db.query(
        `UPDATE vehicles SET is_primary = true WHERE id = (SELECT id FROM vehicles WHERE customer_id = $1 AND archived_at IS NULL ORDER BY created_at LIMIT 1)
         AND NOT EXISTS (SELECT 1 FROM vehicles WHERE customer_id = $1 AND archived_at IS NULL AND is_primary)`, [userId]);
    });
    res.status(204).end();
  });
  return r;
}
