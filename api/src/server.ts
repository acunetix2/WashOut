import { config } from './config.ts';
import { createService } from './service.ts';

const { app, pool } = createService({ connections: 15 });
pool.on('error', (e) => console.error('postgres', e.message));
const server = app.listen(config.PORT, () => console.log(`WashOut API on http://localhost:${config.PORT}`));
// Longer than phones and load balancers keep idle connections, so a reused one is not cut off mid-request.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 70_000;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.close(async () => { await pool.end(); process.exit(0); }));
}
