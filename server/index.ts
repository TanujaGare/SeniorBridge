import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createApp } from './app.ts';
import { DB } from './db.ts';
import { jwtSecret } from './http.ts';
import { seedIfEmpty } from './seed.ts';

jwtSecret(); // fail fast if production secrets are missing

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const db = new DB(process.env.DATABASE_PATH ?? join(root, 'data', 'seniorbridge.db'));
seedIfEmpty(db);

const port = Number(process.env.PORT ?? 3001);
createApp(db, { staticDir: join(root, 'dist') }).listen(port, () => {
  console.info(`SeniorBridge listening on http://localhost:${port}`);
});
