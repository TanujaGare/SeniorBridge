import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { createApp } from '../app.ts';
import { DB } from '../db.ts';
import { seedIfEmpty } from '../seed.ts';
import type { Json } from './json.ts';
import type { AdminAction, ListedOpportunity, MatchedMentor, Session } from '../../client/src/lib/types.ts';

process.env.DISABLE_RATE_LIMIT = 'true';

let server: Server;
let base = '';
let db: DB;

before(async () => {
  db = new DB(':memory:');
  seedIfEmpty(db);
  server = createApp(db).listen(0);
  await new Promise((r) => server.once('listening', r));
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
});
after(() => {
  server.close();
});

/** Minimal cookie-keeping client */
class Client {
  cookie = '';
  async call(method: string, path: string, body?: unknown) {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(this.cookie ? { Cookie: this.cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data: data as Json };
  }
  get = (p: string) => this.call('GET', p);
  post = (p: string, b: unknown = {}) => this.call('POST', p, b);
  put = (p: string, b: unknown) => this.call('PUT', p, b);
}

async function register(role: 'junior' | 'senior', email: string, year = role === 'senior' ? 4 : 2) {
  const c = new Client();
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

describe('authentication', () => {
  test('registration validates input', async () => {
    const c = new Client();
    const weak = await c.post('/api/auth/register', {
      name: 'A',
      email: 'bad',
      password: '123',
      role: 'junior',
      branch: 'CSE',
      year: 1,
    });
    assert.equal(weak.status, 400);
    const admin = await c.post('/api/auth/register', {
      name: 'Evil',
      email: 'evil@x.com',
      password: 'Passw0rd!',
      role: 'admin',
      branch: 'CSE',
      year: 1,
    });
    assert.equal(admin.status, 400, 'cannot self-register as admin');
  });

  test('register, me, logout, login, duplicate email, wrong password', async () => {
    const c = await register('junior', 'auth.test@college.edu');
    assert.equal((await c.get('/api/auth/me')).data.user.role, 'junior');
    await c.post('/api/auth/logout');
    c.cookie = '';
    assert.equal((await c.get('/api/auth/me')).status, 401);
    assert.equal(
      (await c.post('/api/auth/login', { email: 'auth.test@college.edu', password: 'wrong123' })).status,
      401,
    );
    assert.equal(
      (await c.post('/api/auth/login', { email: 'AUTH.test@college.edu', password: 'Passw0rd!' })).status,
      200,
    );
    const dup = await new Client().post('/api/auth/register', {
      name: 'Dup',
      email: 'auth.test@college.edu',
      password: 'Passw0rd!',
      role: 'junior',
      branch: 'CSE',
      year: 1,
    });
    assert.equal(dup.status, 409);
  });

  test('non-JSON mutating requests are rejected (CSRF guard)', async () => {
    const res = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'email=a',
    });
    assert.equal(res.status, 415);
  });
});

describe('role permissions', () => {
  test('junior cannot access admin or senior-only endpoints', async () => {
    const j = await register('junior', 'perm.junior@college.edu');
    assert.equal((await j.get('/api/admin/analytics')).status, 403);
    assert.equal(
      (
        await j.post('/api/opportunities', {
          type: 'project',
          title: 'Hack',
          description: 'x'.repeat(30),
          positions: 1,
          deadline: '2099-01-01',
        })
      ).status,
      403,
    );
    assert.equal((await new Client().get('/api/requests')).status, 401);
  });

  test('senior cannot create mentorship requests or answer as junior-only', async () => {
    const s = await register('senior', 'perm.senior@college.edu');
    assert.equal((await s.post('/api/requests', {})).status, 403);
  });

  test('admin demo login works and analytics are computed', async () => {
    const a = new Client();
    assert.equal((await a.post('/api/auth/demo', { role: 'admin' })).status, 200);
    const r = await a.get('/api/admin/analytics');
    assert.equal(r.status, 200);
    assert.ok(r.data.totals.completedSessions >= 10);
    assert.ok(Array.isArray(r.data.demandSupply));
  });
});

describe('matching', () => {
  test('natural language matching returns ranked, explained results from DB', async () => {
    const j = new Client();
    await j.post('/api/auth/demo', { role: 'junior' });
    const r = await j.post('/api/mentors/match', {
      text: 'second year, want to learn machine learning with python and do hackathons',
    });
    assert.equal(r.status, 200);
    assert.ok(r.data.results.length > 0);
    assert.equal(r.data.results[0].mentor.name, 'Aditya Patil');
    const scores = r.data.results.map((x: MatchedMentor) => x.score);
    assert.deepEqual(
      scores,
      [...scores].sort((a, b) => b - a),
    );
    assert.ok(r.data.results.every((x: MatchedMentor) => x.reasons.length > 0 && x.breakdown.length > 0));
    assert.ok(
      !r.data.results.some((x: MatchedMentor) => x.mentor.name === 'Meera Iyer'),
      'unavailable mentor excluded',
    );
  });

  test('empty requirement is rejected; no-match returns suggestions', async () => {
    const j = new Client();
    await j.post('/api/auth/demo', { role: 'junior' });
    assert.equal((await j.post('/api/mentors/match', { text: 'hello' })).status, 400);
    const r = await j.post('/api/mentors/match', { text: '', skills: ['quantum basket weaving'], useProfile: false });
    assert.equal(r.status, 200);
    assert.equal(r.data.results.length, 0);
    assert.ok(r.data.suggestions.length > 0);
  });

  test('skill gap uses profile skills', async () => {
    const j = new Client();
    await j.post('/api/auth/demo', { role: 'junior' });
    const r = await j.post('/api/insights/skill-gap', { goal: 'data analyst internship' });
    assert.equal(r.status, 200);
    assert.ok(r.data.result.missing.length > 0);
  });
});

describe('end-to-end mentorship workflow', () => {
  test('request → accept → book → double-booking blocked → cannot complete early', async () => {
    const junior = await register('junior', 'flow.junior@college.edu');
    const junior2 = await register('junior', 'flow.junior2@college.edu');
    const mentor = await register('senior', 'flow.mentor@college.edu');
    const mentorId = (await mentor.get('/api/auth/me')).data.user.id;
    assert.equal(
      (
        await mentor.put('/api/profile/mentor', {
          headline: 'ML',
          available: true,
          commMethods: ['video-call'],
          maxActive: 5,
          categories: ['ai-ml'],
        })
      ).status,
      200,
    );
    const slot = await mentor.post('/api/profile/slots', { dayOfWeek: 3, startTime: '18:00', durationMin: 60 });
    assert.equal(slot.status, 201);

    const reqBody = {
      mentorId,
      title: 'Help with ML basics',
      description: 'I want to understand ML basics and choose a first project.',
      category: 'ai-ml',
      skills: ['python'],
      commMethod: 'video-call',
      anonymous: true,
    };
    const created = await junior.post('/api/requests', reqBody);
    assert.equal(created.status, 201, JSON.stringify(created.data));
    assert.equal(typeof created.data.matchScore, 'number');
    assert.equal((await junior.post('/api/requests', reqBody)).status, 409, 'duplicate open request blocked');

    // Anonymous identity hidden from mentor while pending
    const seen = await mentor.get(`/api/requests/${created.data.id}`);
    assert.equal(seen.data.request.junior.name, 'Anonymous junior');
    assert.equal(seen.data.request.junior.id, null);

    // Junior cannot book before acceptance; other junior cannot respond
    const openings = (await junior.get(`/api/mentors/${mentorId}/openings`)).data.openings;
    assert.ok(openings.length > 0);
    const o = openings[0];
    assert.equal(
      (await junior.post('/api/sessions', { requestId: created.data.id, slotId: o.slotId, date: o.date })).status,
      400,
    );
    assert.equal((await junior2.post(`/api/requests/${created.data.id}/respond`, { action: 'accept' })).status, 403);

    assert.equal(
      (await mentor.post(`/api/requests/${created.data.id}/respond`, { action: 'accept', note: 'Happy to help' }))
        .status,
      200,
    );
    const booked = await junior.post('/api/sessions', { requestId: created.data.id, slotId: o.slotId, date: o.date });
    assert.equal(booked.status, 201, JSON.stringify(booked.data));

    // Second junior tries the same slot -> double booking prevented
    const r2 = await junior2.post('/api/requests', { ...reqBody, anonymous: false });
    await mentor.post(`/api/requests/${r2.data.id}/respond`, { action: 'accept' });
    const clash = await junior2.post('/api/sessions', { requestId: r2.data.id, slotId: o.slotId, date: o.date });
    assert.equal(clash.status, 409);

    // Wrong weekday rejected
    const wrongDay = new Date(`${o.date}T12:00:00Z`);
    wrongDay.setUTCDate(wrongDay.getUTCDate() + 1);
    assert.equal(
      (
        await junior2.post('/api/sessions', {
          requestId: r2.data.id,
          slotId: o.slotId,
          date: wrongDay.toISOString().slice(0, 10),
        })
      ).status,
      400,
    );

    // Cannot confirm a future session (prevents fake completions)
    assert.equal((await mentor.post(`/api/sessions/${booked.data.id}/confirm`)).status, 400);
    // Cannot review an incomplete session
    assert.equal(
      (
        await junior.post(`/api/sessions/${booked.data.id}/feedback`, {
          overall: 5,
          helpfulness: 5,
          relevance: 5,
          communication: 5,
        })
      ).status,
      400,
    );
  });

  test('two-party confirmation awards credits exactly once and feedback is unique', async () => {
    const junior = new Client();
    await junior.post('/api/auth/demo', { role: 'junior' });
    const mentor = new Client();
    await mentor.post('/api/auth/demo', { role: 'senior' });
    const before = (await mentor.get('/api/rewards/me')).data.stats.credits;
    const sessions = (await junior.get('/api/sessions')).data.sessions;
    const pending = sessions.find((s: Session) => s.status === 'scheduled' && s.started && s.mentorConfirmed);
    assert.ok(pending, 'seeded past session exists');

    const outsider = await register('junior', 'outsider@college.edu');
    assert.equal((await outsider.post(`/api/sessions/${pending.id}/confirm`)).status, 403);

    const r = await junior.post(`/api/sessions/${pending.id}/confirm`);
    assert.equal(r.status, 200);
    assert.equal(r.data.completed, true);
    assert.equal(r.data.credits, 15); // project guidance
    assert.equal((await junior.post(`/api/sessions/${pending.id}/confirm`)).status, 400, 'no double completion');
    const afterCredits = (await mentor.get('/api/rewards/me')).data.stats.credits;
    assert.equal(afterCredits - before, 15);

    const fb = { overall: 5, helpfulness: 5, relevance: 4, communication: 5, comment: 'Great' };
    assert.equal(
      (await mentor.post(`/api/sessions/${pending.id}/feedback`, fb)).status,
      403,
      'mentor cannot rate self',
    );
    assert.equal((await junior.post(`/api/sessions/${pending.id}/feedback`, { ...fb, overall: 9 })).status, 400);
    assert.equal((await junior.post(`/api/sessions/${pending.id}/feedback`, fb)).status, 201);
    assert.equal(
      (await junior.post(`/api/sessions/${pending.id}/feedback`, fb)).status,
      409,
      'duplicate review blocked',
    );
  });
});

describe('anonymous questions and moderation', () => {
  test('anonymous question hides identity; abuse is blocked; admin reveal requires report', async () => {
    const j = await register('junior', 'q.junior@college.edu');
    const other = await register('junior', 'q.other@college.edu');
    assert.equal(
      (
        await j.post('/api/questions', {
          title: 'You are all stupid people here',
          body: 'some body text',
          category: 'general',
          anonymous: true,
        })
      ).status,
      400,
    );
    const q = await j.post('/api/questions', {
      title: 'How to manage time in first year?',
      body: 'I feel overwhelmed with labs and assignments.',
      category: 'general',
      anonymous: true,
    });
    assert.equal(q.status, 201);
    const view = await other.get(`/api/questions/${q.data.id}`);
    assert.equal(view.data.question.askedBy, 'Anonymous junior');
    assert.ok(!JSON.stringify(view.data).includes('q.junior@college.edu'));
    assert.ok(!JSON.stringify(view.data).includes('Test junior'));
    assert.equal((await other.post(`/api/questions/${q.data.id}/answers`, { body: 'I am not senior' })).status, 403);
    assert.equal(
      (await j.post(`/api/questions/${q.data.id}/answers`, { body: 'Follow-up: also about clubs' })).status,
      201,
    );

    const admin = new Client();
    await admin.post('/api/auth/demo', { role: 'admin' });
    assert.equal(
      (await admin.post(`/api/admin/questions/${q.data.id}/reveal`, { reason: 'Checking a safety concern here' }))
        .status,
      400,
    );
    assert.equal(
      (
        await other.post('/api/reports', {
          targetType: 'question',
          targetId: q.data.id,
          reason: 'Inappropriate content',
        })
      ).status,
      201,
    );
    assert.equal(
      (
        await other.post('/api/reports', {
          targetType: 'question',
          targetId: q.data.id,
          reason: 'Inappropriate content',
        })
      ).status,
      409,
    );
    const rev = await admin.post(`/api/admin/questions/${q.data.id}/reveal`, {
      reason: 'Checking a safety concern here',
    });
    assert.equal(rev.status, 200);
    const log = await admin.get('/api/admin/actions');
    assert.ok(log.data.actions.some((a: AdminAction) => a.action === 'anonymous_identity_revealed'));
  });
});

describe('opportunities', () => {
  test('senior posts, junior applies once, owner decides, positions enforced', async () => {
    const s = await register('senior', 'opp.senior@college.edu');
    const j1 = await register('junior', 'opp.j1@college.edu');
    const j2 = await register('junior', 'opp.j2@college.edu');
    assert.equal(
      (
        await s.post('/api/opportunities', {
          type: 'project',
          title: 'Old',
          description: 'x'.repeat(30),
          positions: 1,
          deadline: '2020-01-01',
        })
      ).status,
      400,
    );
    const o = await s.post('/api/opportunities', {
      type: 'project',
      title: 'Build a campus app',
      description: 'Looking for a React developer for a campus app.',
      skills: ['react'],
      positions: 1,
      deadline: '2099-01-01',
    });
    assert.equal(o.status, 201);
    const list = await j1.get('/api/opportunities');
    assert.ok(list.data.opportunities.find((x: ListedOpportunity) => x.id === o.data.id).match);
    assert.equal(
      (await j1.post(`/api/opportunities/${o.data.id}/apply`, { message: 'I know React well and want to help.' }))
        .status,
      201,
    );
    assert.equal(
      (await j1.post(`/api/opportunities/${o.data.id}/apply`, { message: 'I know React well and want to help.' }))
        .status,
      409,
    );
    assert.equal(
      (await j2.post(`/api/opportunities/${o.data.id}/apply`, { message: 'Interested in learning React.' })).status,
      201,
    );
    const mine = await s.get('/api/opportunities/mine');
    const apps = mine.data.opportunities[0].applications;
    assert.equal(apps.length, 2);
    assert.equal(
      (await j1.post(`/api/opportunities/applications/${apps[0].id}/decide`, { status: 'accepted' })).status,
      403,
    );
    assert.equal(
      (await s.post(`/api/opportunities/applications/${apps[0].id}/decide`, { status: 'accepted' })).status,
      200,
    );
    assert.equal(
      (await s.post(`/api/opportunities/applications/${apps[1].id}/decide`, { status: 'accepted' })).status,
      400,
      'positions full',
    );
  });
});

describe('account management', () => {
  test('deactivation anonymises data and blocks login', async () => {
    const c = await register('junior', 'bye@college.edu');
    assert.equal((await c.post('/api/profile/deactivate', { password: 'nope' })).status, 401);
    assert.equal((await c.post('/api/profile/deactivate', { password: 'Passw0rd!' })).status, 200);
    assert.equal(
      (await new Client().post('/api/auth/login', { email: 'bye@college.edu', password: 'Passw0rd!' })).status,
      401,
    );
    assert.ok(!db.get(`SELECT 1 FROM users WHERE email = 'bye@college.edu'`));
  });

  test('demo accounts cannot be deactivated', async () => {
    const c = new Client();
    await c.post('/api/auth/demo', { role: 'junior' });
    assert.equal((await c.post('/api/profile/deactivate', { password: 'x' })).status, 400);
  });
});
