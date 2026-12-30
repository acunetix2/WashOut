// The API as a Neon Function. neon.ts in the project folder points here. `npm run api` uses server.ts instead.
import { attachDatabasePool, waitUntil } from '@neon/functions';
import { storage } from './config.ts';
import { toFetch } from './lib/fetchHandler.ts';
import { localStorage } from './lib/storage.ts';
import { createService } from './service.ts';

if (storage === localStorage) throw new Error('Set the five R2_ values: files saved inside a function are lost');
const { app, pool } = createService({ connections: 5, background: waitUntil });
attachDatabasePool(pool);
const handler = toFetch(app);
export default { fetch: handler.fetch };
