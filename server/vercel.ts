/**
 * Vercel serverless entry. Each function instance opens SQLite in the writable
 * /tmp directory and seeds the demo data on cold start (see README limitations).
 */
import { createApp } from './app.ts';
import { DB } from './db.ts';
import { seedIfEmpty } from './seed.ts';

const db = new DB(process.env.DATABASE_PATH ?? '/tmp/seniorbridge.db');
seedIfEmpty(db);

export default createApp(db);
