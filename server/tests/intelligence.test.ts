import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { createApp } from '../app.ts';
import { DB } from '../db.ts';
import { seedIfEmpty } from '../seed.ts';
import type { Json } from './json.ts';
import type {
  GraphNode,
  MemoryEntry,
  NavigatorResult,
  RankedOpportunity,
  RelatedNode,
} from '../../client/src/lib/types.ts';

type Step = NavigatorResult['steps'][number];

process.env.DISABLE_RATE_LIMIT = 'true';
let server: Server;
let base = '';

before(async () => {
  const db = new DB(':memory:');
  seedIfEmpty(db);
  server = createApp(db).listen(0);
  await new Promise((r) => server.once('listening', r));
  const a = server.address();
  base = `http://127.0.0.1:${typeof a === 'object' && a ? a.port : 0}`;
});
after(() => {
  server.close();
});

async function login(role: 'junior' | 'senior' | 'admin') {
  const r = await fetch(`${base}/api/auth/demo`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role }),
  });
  const cookie = r.headers.get('set-cookie')!.split(';')[0];
  return async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: (await res.json()) as Json };
  };
}

test('knowledge graph links people, skills, experiences, memory and opportunities with explained paths', async () => {
  const call = await login('junior');
  const s = await call('GET', '/api/intel/graph/search?q=sql');
  assert.equal(s.status, 200);
  for (const t of ['person', 'skill', 'experience', 'knowledge', 'opportunity'])
    assert.ok(s.data.counts[t] > 0, `has ${t} nodes`);
  const ex = await call('GET', '/api/intel/graph/explore?node=skill:sql');
  assert.equal(ex.status, 200);
  const types = new Set(ex.data.related.map((n: RelatedNode) => n.type));
  assert.ok(types.has('person') && types.has('knowledge') && types.has('opportunity'));
  assert.ok(
    ex.data.related.every((n: RelatedNode) => n.path.length >= 3),
    'every node carries its explanation path',
  );
  assert.equal((await call('GET', '/api/intel/graph/explore?node=skill:doesnotexist')).status, 404);
  assert.equal((await call('GET', '/api/intel/graph/explore?node=bad')).status, 400);
});

test('juniors never appear in the graph except the viewer', async () => {
  const call = await login('junior');
  const s = await call('GET', '/api/intel/graph/search?q=');
  const people = s.data.nodes.filter((n: GraphNode) => n.type === 'person');
  assert.ok(!people.some((p: GraphNode) => ['Omkar Jadhav', 'Tanvi More', 'Sahil Kale'].includes(p.label)));
});

test('navigator combines skill gap, roadmap, memory, graph seniors, projects and opportunities, all explained', async () => {
  const call = await login('junior');
  const r = await call('POST', '/api/intel/navigator', { goal: 'data analyst internship' });
  assert.equal(r.status, 200);
  const n = r.data.result;
  assert.equal(n.goal.id, 'data-analyst');
  assert.ok(n.steps.length > 0 && n.steps.every((s: Step) => s.why));
  const sqlStep = n.steps.find((s: Step) => s.anyOf.includes('sql'));
  assert.ok(sqlStep.resources.length > 0, 'memory resources found for sql');
  assert.ok(sqlStep.seniors.length > 0 && sqlStep.seniors[0].why, 'seniors found through graph evidence');
  assert.ok(n.projects.length > 0 && n.projects[0].why.startsWith('Practises'));
  assert.ok(n.opportunities.length > 0 && n.opportunities.every((o: RankedOpportunity) => o.reasons.length > 0));
  assert.ok(n.mentors.length > 0);
  assert.ok(n.memory.length > 0 && n.memory[0].why);
  assert.ok(
    n.opportunities.some((o: RankedOpportunity) => o.teaches.length > 0),
    'opportunities that practise gap skills are surfaced',
  );
});

test('recommendations change when the student learns a skill', async () => {
  const call = await login('junior');
  const before = (await call('POST', '/api/intel/navigator', { goal: 'data analyst internship' })).data.result;
  assert.ok(before.steps.some((s: Step) => s.anyOf.includes('sql')));
  assert.equal((await call('POST', '/api/intel/navigator/learned', { skill: 'SQL' })).status, 200);
  const afterRun = (await call('POST', '/api/intel/navigator', { goal: 'data analyst internship' })).data.result;
  assert.ok(!afterRun.steps.some((s: Step) => s.anyOf.includes('sql')), 'sql is no longer a gap');
  assert.ok(afterRun.coverage > before.coverage);
  const goal = (await call('GET', '/api/profile')).data.goal;
  assert.equal(goal, 'Data Analyst Internship', 'goal persisted');
});

test('unknown goal returns supported goals', async () => {
  const call = await login('junior');
  const r = await call('POST', '/api/intel/navigator', { goal: 'astronaut' });
  assert.equal(r.data.result, null);
  assert.ok(r.data.goals.length > 5);
});

test('campus memory search explains matches and distinguishes verified entries', async () => {
  const call = await login('junior');
  const r = await call('GET', '/api/intel/knowledge?q=sql interview');
  assert.equal(r.status, 200);
  assert.ok(r.data.entries.length > 0);
  assert.ok(r.data.entries[0].reasons.some((x: string) => x.includes('sql') || x.includes('Covers')));
  assert.ok(
    r.data.entries.some((e: MemoryEntry) => e.verified) && r.data.entries.some((e: MemoryEntry) => !e.verified),
  );
  const v = await call('GET', '/api/intel/knowledge?verified=true');
  assert.ok(v.data.entries.every((e: MemoryEntry) => e.verified));
  assert.equal(
    (
      await call('POST', '/api/intel/knowledge', {
        type: 'resource',
        title: 'Juniors cannot post',
        body: 'x'.repeat(50),
      })
    ).status,
    403,
  );
});

test('seniors contribute memory which immediately joins the graph; admin verifies', async () => {
  const senior = await login('senior');
  const bad = await senior('POST', '/api/intel/knowledge', { type: 'resource', title: 'Too short', body: 'short' });
  assert.equal(bad.status, 400);
  const c = await senior('POST', '/api/intel/knowledge', {
    type: 'interview-tips',
    title: 'Kubernetes interview basics for interns',
    body: 'Learn pods, deployments and services. Practise with a local kubernetes cluster and docker images before the interview.',
    batchYear: 2026,
  });
  assert.equal(c.status, 201);
  const junior = await login('junior');
  const g = await junior('GET', '/api/intel/graph/explore?node=skill:kubernetes');
  assert.ok(
    g.data.related.some((n: RelatedNode) => n.id === `knowledge:${c.data.id}`),
    'auto-tagged and linked',
  );
  const h = await junior('POST', `/api/intel/knowledge/${c.data.id}/helpful`);
  assert.equal(h.data.helpful, true);
  assert.equal((await senior('POST', `/api/intel/knowledge/${c.data.id}/helpful`)).status, 403, 'no self-upvote');
  const admin = await login('admin');
  assert.equal(
    (await junior('POST', '/api/intel/admin/verify', { kind: 'knowledge', id: c.data.id, verified: true })).status,
    403,
  );
  assert.equal(
    (await admin('POST', '/api/intel/admin/verify', { kind: 'knowledge', id: c.data.id, verified: true })).status,
    200,
  );
  const e = await junior('GET', `/api/intel/knowledge/${c.data.id}`);
  assert.equal(e.data.entry.verified, true);
});

test('opportunity intelligence lists missing requirements and changes with new opportunities', async () => {
  const junior = await login('junior');
  const before = await junior('GET', '/api/intel/opportunities/recommended');
  assert.ok(
    before.data.opportunities.every((o: RankedOpportunity) => Array.isArray(o.missingRequirements) && o.reasons.length),
  );
  const research = before.data.opportunities.find((o: RankedOpportunity) => o.title.startsWith('Research assistant'));
  if (research) assert.ok(research.missingRequirements.some((m: string) => m.startsWith('Eligibility')));
  const senior = await login('senior');
  const created = await senior('POST', '/api/opportunities', {
    type: 'project',
    title: 'Excel + SQL dashboard for the NSS unit',
    description: 'Build a volunteer-hours dashboard with sql and excel for the NSS unit.',
    skills: ['sql', 'excel'],
    positions: 2,
    deadline: '2099-01-01',
  });
  assert.equal(created.status, 201);
  const all = await junior('GET', '/api/opportunities');
  const added = all.data.opportunities.find((o: RankedOpportunity) => o.id === created.data.id);
  assert.ok(added?.match, 'new opportunity is immediately scored for the junior');
  assert.ok(added.match.missingRequirements.includes('Skill: excel'));
});
