/** Shared HTTP test harness: an in-memory seeded app per test file and a cookie-keeping client */
import { after, before } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { createApp } from '../app.ts';
import { DB } from '../db.ts';
import { seedIfEmpty } from '../seed.ts';
import type { Json } from './json.ts';

export interface TestServer {
  base: string;
  db: DB;
}

/** Starts a fresh seeded app before the file's tests and stops it afterwards */
export function startTestServer(): TestServer {
  const ctx = { base: '' } as TestServer;
  let server: Server;
  before(async () => {
    ctx.db = new DB(':memory:');
    seedIfEmpty(ctx.db);
    server = createApp(ctx.db).listen(0);
    await new Promise((r) => server.once('listening', r));
    const addr = server.address();
    ctx.base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
  });
  after(() => {
    server.close();
  });
  return ctx;
}

/** Minimal cookie-keeping client */
export class Client {
  cookie = '';
  private readonly ctx: TestServer;
  constructor(ctx: TestServer) {
    this.ctx = ctx;
  }

  async call(method: string, path: string, body?: unknown) {
    const res = await fetch(this.ctx.base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(this.cookie ? { Cookie: this.cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data: data as Json, headers: res.headers };
  }
  get = (p: string) => this.call('GET', p);
  post = (p: string, b: unknown = {}) => this.call('POST', p, b);
  put = (p: string, b: unknown) => this.call('PUT', p, b);
  // Like the app's client, DELETE sends an empty JSON body to pass the CSRF content-type check
  del = (p: string) => this.call('DELETE', p, {});
}

/** Registers a new account and returns a signed-in client */
export async function register(
  ctx: TestServer,
  role: 'junior' | 'senior',
  email: string,
  year = role === 'senior' ? 4 : 2,
) {
  const c = new Client(ctx);
  const r = await c.post('/api/auth/register', {
    name: `Test ${role}`,
    email,
    password: 'Passw0rd!',
    role,
    branch: 'CSE',
    year,
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return c;
}

/** Signs in as one of the seeded demo accounts */
export async function demo(ctx: TestServer, role: 'junior' | 'senior' | 'admin') {
  const c = new Client(ctx);
  assert.equal((await c.post('/api/auth/demo', { role })).status, 200);
  return c;
}
