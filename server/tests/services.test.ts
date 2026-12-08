import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { createApp } from '../app.ts';
import { DB } from '../db.ts';
import { seedIfEmpty } from '../seed.ts';
import { CampusGraph, seniorsForSkills, type GNode } from '../services/graph.ts';
import { searchKnowledge, type KnowledgeEntry } from '../services/memory.ts';

process.env.DISABLE_RATE_LIMIT = 'true';

const entry = (over: Partial<KnowledgeEntry>): KnowledgeEntry => ({
  id: 1,
  type: 'interview-tips',
  title: 'Untitled',
  body: '',
  organization: '',
  batchYear: 2025,
  url: '',
  category: null,
  verified: false,
  helpful: 0,
  author: { id: 1, name: 'A', role: 'senior' },
  skills: [],
  createdAt: '2026-01-01',
  ...over,
});
const node = (id: string, type: GNode['type'], verified: boolean | null = null): GNode => ({
  id,
  type,
  label: id.split(':')[1],
  sub: type,
  verified,
  link: null,
});

describe('read-model cache (DB.memo)', () => {
  test('reuses a computed value until a write changes rows, then recomputes', () => {
    const db = new DB(':memory:');
    seedIfEmpty(db);
    let computed = 0;
    const read = () => db.memo('probe', () => ++computed);
    assert.equal(read(), 1);
    assert.equal(read(), 1, 'second read is served from cache');
    db.run(`UPDATE users SET bio = bio WHERE id = -1`); // touches no rows
    assert.equal(read(), 1, 'no-op writes keep the cache');
    db.run(`UPDATE users SET bio = 'changed' WHERE id = (SELECT MIN(id) FROM users)`);
    assert.equal(read(), 2, 'a real write invalidates the cache');
  });
});

describe('Campus Memory search ranking', () => {
  const entries = [
    entry({ id: 1, title: 'SQL interview questions', skills: ['sql'] }),
    entry({ id: 2, title: 'Hackathon pitch tips', body: 'mentions sql once', skills: ['public speaking'] }),
    entry({ id: 3, title: 'Unrelated', body: 'nothing here' }),
  ];

  test('skill and title matches outrank body-only matches, and every hit is explained', () => {
    const out = searchKnowledge(entries, 'sql');
    assert.deepEqual(
      out.map((e) => e.id),
      [1, 2],
    );
    assert.ok(out[0].reasons.some((r) => r.includes('Covers sql')));
    assert.ok(out[1].reasons.some((r) => r.startsWith('Discusses')));
    assert.ok(out.every((e) => e.reasons.length > 0));
  });

  test('verification and helpful votes break ties but cannot make irrelevant entries match', () => {
    const verified = [
      entry({ id: 1, title: 'Excel tips' }),
      entry({ id: 2, title: 'Excel tips', verified: true, helpful: 50 }),
      entry({ id: 3, verified: true }),
    ];
    const out = searchKnowledge(verified, 'excel');
    assert.deepEqual(
      out.map((e) => e.id),
      [2, 1],
    );
    assert.ok(out[0].reasons.includes('Verified by campus admin'));
    assert.ok(out[0].relevance - out[1].relevance <= 2 + 5 * 0.5, 'helpful bonus is capped');
  });

  test('an empty query lists everything', () => {
    assert.equal(searchKnowledge(entries, '').length, 3);
  });
});

describe('knowledge graph engine', () => {
  const g = new CampusGraph();
  for (const n of [
    node('person:1', 'person', true),
    node('person:2', 'person', false),
    node('skill:sql', 'skill'),
    node('experience:9', 'experience', true),
    node('knowledge:4', 'knowledge', false),
  ])
    g.addNode(n);
  g.addEdge('person:1', 'skill:sql', 'knows');
  g.addEdge('person:2', 'experience:9', 'built');
  g.addEdge('experience:9', 'skill:sql', 'uses');
  g.addEdge('knowledge:4', 'skill:sql', 'covers');
  g.addEdge('person:1', 'skill:missing', 'knows'); // ignored: unknown node

  test('edges are bidirectional and edges to unknown nodes are ignored', () => {
    assert.equal(g.degree('skill:sql'), 3);
    assert.equal(g.degree('person:1'), 1);
  });

  test('explore records a human-readable path for every related node', () => {
    const out = g.explore('person:1', 2, 10)!;
    const k = out.related.find((n) => n.id === 'knowledge:4')!;
    assert.equal(k.depth, 2);
    assert.equal(k.path[0], '1');
    assert.equal(k.path.at(-1), '4');
    assert.equal(g.explore('person:404'), null);
  });

  test('seniorsForSkills weighs verified experience above a bare skill claim', () => {
    const ranked = seniorsForSkills(g, ['sql']);
    const p2 = ranked.find((p) => p.node.id === 'person:2')!;
    assert.ok(p2.evidence.some((e) => e.includes('experience "9" uses sql (verified)')));
    assert.equal(ranked[0].node.id, 'person:2');
  });
});

describe('HTTP hardening', () => {
  let server: Server;
  let base = '';
  before(async () => {
    const db = new DB(':memory:');
    seedIfEmpty(db);
    server = createApp(db).listen(0);
    await new Promise((r) => server.once('listening', r));
    const addr = server.address();
    base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
  });
  after(() => {
    server.close();
  });

  test('security headers are set and the framework is not disclosed', async () => {
    const res = await fetch(`${base}/api/health`);
    assert.match(res.headers.get('content-security-policy') ?? '', /default-src 'self'/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-powered-by'), null);
  });

  test('session cookie is httpOnly and SameSite', async () => {
    const res = await fetch(`${base}/api/auth/demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'junior' }),
    });
    const cookie = res.headers.get('set-cookie') ?? '';
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
  });

  test('malformed and oversized bodies are rejected without leaking internals', async () => {
    const post = (body: string) =>
      fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    const bad = await post('{"email":');
    assert.equal(bad.status, 400);
    assert.deepEqual(await bad.json(), { error: 'Malformed JSON body' });
    const big = await post(JSON.stringify({ email: 'x'.repeat(60_000) }));
    assert.equal(big.status, 413);
  });

  test('SQL metacharacters in login input are treated as data', async () => {
    const res = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: "' OR 1=1 --@x.edu", password: "' OR '1'='1" }),
    });
    assert.ok(res.status === 400 || res.status === 401);
  });
});
