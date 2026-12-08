import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type {
  AdminAction,
  AdminCategory,
  AdminUser,
  Experience,
  MentorshipRequest,
  MentorCard,
  MyApplication,
  Notification,
  QuestionDetailResponse,
  QuestionSummary,
  Report,
  Review,
  Session,
} from '../../client/src/lib/types.ts';
import { Client, demo, register, startTestServer } from './harness.ts';

process.env.DISABLE_RATE_LIMIT = 'true';

const ctx = startTestServer();

describe('security headers and error handling', () => {
  test('API responses carry a strict CSP, no-store and anti-framing headers', async () => {
    const { status, headers } = await new Client(ctx).get('/api/health');
    assert.equal(status, 200);
    const csp = headers.get('content-security-policy') ?? '';
    assert.match(csp, /script-src 'self'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.doesNotMatch(csp, /unsafe-inline/);
    assert.equal(headers.get('cache-control'), 'no-store');
    assert.equal(headers.get('x-frame-options'), 'DENY');
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
    assert.equal(headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.match(headers.get('permissions-policy') ?? '', /camera=\(\)/);
    assert.equal(headers.get('x-powered-by'), null);
  });

  test('unknown routes, malformed JSON and oversized bodies get clean errors', async () => {
    assert.equal((await new Client(ctx).get('/api/nope')).status, 404);
    const post = (body: string) =>
      fetch(`${ctx.base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    const bad = await post('{"email":');
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error, 'Malformed JSON body');
    assert.equal((await post(JSON.stringify({ email: 'x'.repeat(60_000) }))).status, 413);
  });

  test('login is throttled per account, independently of other accounts', async () => {
    await register(ctx, 'junior', 'throttle@college.edu');
    process.env.DISABLE_RATE_LIMIT = 'false';
    try {
      const c = new Client(ctx);
      const attempt = (email: string) => c.post('/api/auth/login', { email, password: 'wrong-pass1' });
      for (let i = 0; i < 10; i++) assert.equal((await attempt('throttle@college.edu')).status, 401);
      assert.equal((await attempt('throttle@college.edu')).status, 429);
      // Unknown emails get the same 401 as wrong passwords (no account enumeration)
      const unknown = await attempt('nobody@college.edu');
      assert.equal(unknown.status, 401);
      assert.equal(unknown.data.error, 'Invalid email or password');
    } finally {
      process.env.DISABLE_RATE_LIMIT = 'true';
    }
  });
});

describe('metadata, dashboards, notifications and rewards', () => {
  test('meta lists categories, branches and opportunity types', async () => {
    const { data } = await new Client(ctx).get('/api/meta');
    assert.ok(data.categories.length > 0);
    assert.ok(data.branches.includes('CSE'));
    assert.ok(data.opportunityTypes.includes('hackathon'));
    assert.ok(data.goals.length > 0);
  });

  test('each role gets its own dashboard', async () => {
    for (const role of ['junior', 'senior', 'admin'] as const) {
      const r = await (await demo(ctx, role)).get('/api/dashboard');
      assert.equal(r.status, 200, role);
      assert.equal(r.data.role, role);
    }
    assert.equal((await new Client(ctx).get('/api/dashboard')).status, 401);
  });

  test('notifications can be read one at a time or all at once', async () => {
    const mentor = await register(ctx, 'senior', 'notify.mentor@college.edu');
    const admin = await demo(ctx, 'admin');
    const mentorId = (await mentor.get('/api/auth/me')).data.user.id;
    await admin.post(`/api/admin/mentors/${mentorId}/verify`, { verified: true });
    await admin.post(`/api/admin/mentors/${mentorId}/verify`, { verified: false });
    await admin.post(`/api/admin/mentors/${mentorId}/verify`, { verified: true });

    const list = (await mentor.get('/api/notifications')).data.notifications as Notification[];
    assert.equal(list.length, 2);
    assert.equal((await mentor.get('/api/auth/me')).data.user.unread, 2);
    assert.equal((await mentor.post(`/api/notifications/${list[0].id}/read`)).status, 200);
    assert.equal((await mentor.get('/api/auth/me')).data.user.unread, 1);
    await mentor.post('/api/notifications/read-all');
    assert.equal((await mentor.get('/api/auth/me')).data.user.unread, 0);
  });

  test('rewards are senior-only; the leaderboard is open to everyone signed in', async () => {
    const senior = await demo(ctx, 'senior');
    const mine = await senior.get('/api/rewards/me');
    assert.equal(mine.status, 200);
    assert.ok(Array.isArray(mine.data.history));
    assert.ok(mine.data.rules);
    const junior = await demo(ctx, 'junior');
    assert.equal((await junior.get('/api/rewards/me')).status, 403);
    const board = await junior.get('/api/rewards/leaderboard');
    assert.equal(board.status, 200);
    assert.ok(board.data.mostActive.length > 0);
    assert.ok(board.data.mentorOfMonth);
  });
});

describe('mentor directory and insights', () => {
  test('directory filters by text and category; profiles and openings load', async () => {
    const j = await demo(ctx, 'junior');
    const all = (await j.get('/api/mentors')).data.mentors as MentorCard[];
    assert.ok(all.length > 0);
    const byCategory = (await j.get('/api/mentors?category=ai-ml')).data.mentors as MentorCard[];
    assert.ok(byCategory.every((m) => m.categories.includes('ai-ml')));
    const name = all[0].name.split(' ')[0];
    const byText = (await j.get(`/api/mentors?q=${encodeURIComponent(name)}`)).data.mentors as MentorCard[];
    assert.ok(byText.some((m) => m.id === all[0].id));

    const detail = await j.get(`/api/mentors/${all[0].id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.data.mentor.id, all[0].id);
    assert.ok(Array.isArray(detail.data.reviews));
    assert.ok(Array.isArray((await j.get(`/api/mentors/${all[0].id}/openings`)).data.openings));
    assert.equal((await j.get('/api/mentors/999999')).status, 404);
  });

  test('skill gap maps known goals and explains unknown ones', async () => {
    const j = await demo(ctx, 'junior');
    const goals = (await j.get('/api/insights/goals')).data.goals as { label: string }[];
    const known = await j.post('/api/insights/skill-gap', { goal: goals[0].label, skills: ['python'] });
    assert.ok(known.data.result);
    assert.deepEqual(known.data.skillsUsed, ['python']);
    const unknown = await j.post('/api/insights/skill-gap', { goal: 'professional juggler' });
    assert.equal(unknown.data.result, null);
    assert.ok(unknown.data.goals.length > 0);
  });
});

describe('profile management', () => {
  test('profile updates are validated; mentors manage portfolio and slots', async () => {
    const s = await register(ctx, 'senior', 'profile.senior@college.edu');
    assert.equal((await s.get('/api/profile')).status, 200);
    const profile = { name: 'Profile Senior', branch: 'CSE', year: 3, skills: ['react'], showEmail: true };
    assert.equal((await s.put('/api/profile', profile)).status, 200);
    assert.equal((await s.put('/api/profile', { ...profile, year: 1 })).status, 400, 'seniors must be year 2+');
    assert.equal(
      (await s.put('/api/profile/mentor', { available: true, commMethods: [], maxActive: 3, categories: ['ai-ml'] }))
        .status,
      400,
    );

    const exp = await s.post('/api/profile/experiences', { type: 'project', title: 'Campus app', skills: ['react'] });
    assert.equal(exp.status, 201);
    assert.equal((await s.del(`/api/profile/experiences/${exp.data.id}`)).status, 200);
    assert.equal((await s.del(`/api/profile/experiences/${exp.data.id}`)).status, 404);

    const slotBody = { dayOfWeek: 2, startTime: '17:30', durationMin: 45 };
    const slot = await s.post('/api/profile/slots', slotBody);
    assert.equal(slot.status, 201);
    assert.equal((await s.post('/api/profile/slots', slotBody)).status, 409);
    assert.equal((await s.post('/api/profile/slots', { ...slotBody, startTime: '17:10' })).status, 400);
    assert.equal((await s.del(`/api/profile/slots/${slot.data.id}`)).status, 200);
    assert.equal((await s.del(`/api/profile/slots/${slot.data.id}`)).status, 404);

    const j = await demo(ctx, 'junior');
    assert.equal((await j.post('/api/profile/slots', slotBody)).status, 403, 'juniors have no slots');
  });
});

describe('session rescheduling and cancellation', () => {
  test('a scheduled session can be moved, cancelled once, and rebooked', async () => {
    const junior = await register(ctx, 'junior', 'move.junior@college.edu');
    const mentor = await register(ctx, 'senior', 'move.mentor@college.edu');
    const outsider = await register(ctx, 'junior', 'move.outsider@college.edu');
    const mentorId = (await mentor.get('/api/auth/me')).data.user.id;
    await mentor.put('/api/profile/mentor', {
      available: true,
      commMethods: ['chat'],
      maxActive: 5,
      categories: ['general'],
    });
    await mentor.post('/api/profile/slots', { dayOfWeek: 1, startTime: '16:00', durationMin: 30 });
    await mentor.post('/api/profile/slots', { dayOfWeek: 4, startTime: '16:00', durationMin: 30 });
    const request = await junior.post('/api/requests', {
      mentorId,
      title: 'Plan my semester',
      description: 'Help me balance coursework, clubs and a side project this term.',
      category: 'general',
      commMethod: 'chat',
    });
    assert.equal(request.status, 201, JSON.stringify(request.data));
    await mentor.post(`/api/requests/${request.data.id}/respond`, { action: 'accept' });

    const openings = (await junior.get(`/api/mentors/${mentorId}/openings`)).data.openings;
    const [first, second] = openings;
    const booked = await junior.post('/api/sessions', {
      requestId: request.data.id,
      slotId: first.slotId,
      date: first.date,
    });
    assert.equal(booked.status, 201, JSON.stringify(booked.data));
    const id = booked.data.id;

    assert.equal((await outsider.post(`/api/sessions/${id}/cancel`)).status, 403);
    assert.equal((await junior.post('/api/sessions/999999/cancel')).status, 404);
    const moved = await mentor.post(`/api/sessions/${id}/reschedule`, { slotId: second.slotId, date: second.date });
    assert.equal(moved.status, 200, JSON.stringify(moved.data));
    const sessions = (await junior.get('/api/sessions')).data.sessions as Session[];
    assert.equal(sessions.find((s) => s.id === id)!.startsAt.slice(0, 10) >= first.date, true);

    assert.equal((await junior.post(`/api/sessions/${id}/cancel`)).status, 200);
    assert.equal((await junior.post(`/api/sessions/${id}/cancel`)).status, 400);
    assert.equal(
      (await junior.post(`/api/sessions/${id}/reschedule`, { slotId: first.slotId, date: first.date })).status,
      400,
    );
    // Cancelling returns the request to "accepted", so it can be booked again
    const again = await junior.post('/api/sessions', {
      requestId: request.data.id,
      slotId: first.slotId,
      date: first.date,
    });
    assert.equal(again.status, 201, JSON.stringify(again.data));
  });
});

describe('community questions', () => {
  test('questions can be filtered by category, author and mentor fit', async () => {
    const j = await register(ctx, 'junior', 'filters.junior@college.edu');
    const q = await j.post('/api/questions', {
      title: 'Which ML course should I start with?',
      body: 'Looking for a beginner friendly path into machine learning.',
      category: 'ai-ml',
      anonymous: false,
    });
    assert.equal(q.status, 201);
    const mine = (await j.get('/api/questions?mine=true')).data.questions as QuestionSummary[];
    assert.deepEqual(
      mine.map((x) => x.id),
      [q.data.id],
    );
    const ml = (await j.get('/api/questions?category=ai-ml')).data.questions as QuestionSummary[];
    assert.ok(ml.some((x) => x.id === q.data.id));
    const senior = await demo(ctx, 'senior');
    assert.equal((await senior.get('/api/questions?forMe=true')).status, 200);
    assert.equal((await j.get('/api/questions/999999')).status, 404);
  });
});

describe('administration', () => {
  test('admin can suspend and restore users, but not other admins', async () => {
    const admin = await demo(ctx, 'admin');
    const target = await register(ctx, 'junior', 'suspend.me@college.edu');
    const users = (await admin.get('/api/admin/users')).data.users as AdminUser[];
    const user = users.find((u) => u.email === 'suspend.me@college.edu')!;
    const self = users.find((u) => u.role === 'admin')!;

    assert.equal((await admin.post(`/api/admin/users/${user.id}/status`, { status: 'suspended' })).status, 200);
    assert.equal((await target.get('/api/auth/me')).status, 401, 'suspension applies immediately');
    const login = await new Client(ctx).post('/api/auth/login', {
      email: 'suspend.me@college.edu',
      password: 'Passw0rd!',
    });
    assert.equal(login.status, 403);
    assert.equal((await admin.post(`/api/admin/users/${user.id}/status`, { status: 'active' })).status, 200);
    assert.equal((await admin.post(`/api/admin/users/${self.id}/status`, { status: 'suspended' })).status, 400);
    assert.equal((await admin.post('/api/admin/users/999999/status', { status: 'suspended' })).status, 404);
  });

  test('admin verifies mentors and portfolio entries', async () => {
    const admin = await demo(ctx, 'admin');
    const mentor = await register(ctx, 'senior', 'verify.mentor@college.edu');
    const mentorId = (await mentor.get('/api/auth/me')).data.user.id;
    const exp = await mentor.post('/api/profile/experiences', { type: 'internship', title: 'Summer intern' });

    const listed = (await admin.get(`/api/admin/mentors/${mentorId}/experiences`)).data.experiences as Experience[];
    assert.equal(listed[0].verified, 0);
    assert.equal((await admin.post(`/api/admin/experiences/${exp.data.id}/verify`, { verified: true })).status, 200);
    const after = (await admin.get(`/api/admin/mentors/${mentorId}/experiences`)).data.experiences as Experience[];
    assert.equal(after[0].verified, 1);
    assert.equal((await admin.post('/api/admin/experiences/999999/verify', { verified: true })).status, 404);
    assert.equal((await admin.post('/api/admin/mentors/999999/verify', { verified: true })).status, 404);
  });

  test('reports are resolved (optionally hiding content) or dismissed exactly once', async () => {
    const admin = await demo(ctx, 'admin');
    const author = await register(ctx, 'junior', 'reported.author@college.edu');
    const reporter = await register(ctx, 'junior', 'reporter@college.edu');
    const q = await author.post('/api/questions', {
      title: 'Selling old lab manuals cheap',
      body: 'Message me for the price list of manuals.',
      category: 'general',
      anonymous: false,
    });
    const report = { targetType: 'question', targetId: q.data.id, reason: 'This is spam, not a question.' };
    assert.equal((await reporter.post('/api/reports', report)).status, 201);
    assert.equal((await reporter.post('/api/reports', report)).status, 409);
    assert.equal((await reporter.post('/api/reports', { ...report, targetId: 999999 })).status, 404);
    const reporterId = (await reporter.get('/api/auth/me')).data.user.id;
    assert.equal(
      (await reporter.post('/api/reports', { targetType: 'user', targetId: reporterId, reason: 'testing self' }))
        .status,
      400,
    );

    const reports = (await admin.get('/api/admin/reports')).data.reports as Report[];
    const mine = reports.find((r) => r.target_type === 'question' && r.target_id === q.data.id)!;
    assert.equal(mine.preview, 'Selling old lab manuals cheap');
    const resolve = { action: 'resolve', hideContent: true, note: 'spam' };
    assert.equal((await admin.post(`/api/admin/reports/${mine.id}`, resolve)).status, 200);
    assert.equal((await admin.post(`/api/admin/reports/${mine.id}`, resolve)).status, 409);
    assert.equal((await admin.post('/api/admin/reports/999999', resolve)).status, 404);
    assert.equal((await reporter.get(`/api/questions/${q.data.id}`)).status, 404, 'hidden content is gone');

    const answerReport = await reporter.post('/api/reports', {
      targetType: 'user',
      targetId: (await author.get('/api/auth/me')).data.user.id,
      reason: 'Posting spam repeatedly.',
    });
    assert.equal(answerReport.status, 201);
    const open = ((await admin.get('/api/admin/reports')).data.reports as Report[]).find((r) => r.status === 'open')!;
    assert.equal((await admin.post(`/api/admin/reports/${open.id}`, { action: 'dismiss' })).status, 200);
  });

  test('categories can be created once and toggled; every action is audit-logged', async () => {
    const admin = await demo(ctx, 'admin');
    const created = await admin.post('/api/admin/categories', { name: 'Robotics Club' });
    assert.equal(created.status, 201);
    assert.equal((await admin.post('/api/admin/categories', { name: 'robotics club' })).status, 409);
    assert.equal((await admin.post('/api/admin/categories', { name: '!!!' })).status, 400);
    assert.equal((await admin.post(`/api/admin/categories/${created.data.id}/toggle`)).status, 200);
    const cats = (await admin.get('/api/admin/categories')).data.categories as AdminCategory[];
    assert.equal(cats.find((c) => c.id === created.data.id)!.active, 0);
    assert.equal((await admin.post('/api/admin/categories/999999/toggle')).status, 404);

    const actions = (await admin.get('/api/admin/actions')).data.actions as AdminAction[];
    assert.ok(actions.some((a) => a.action === 'category_created'));
    assert.ok(actions.some((a) => a.action === 'category_toggled'));
    const monitor = await admin.get('/api/admin/monitor');
    assert.equal(monitor.status, 200);
  });
});

describe('mentorship request lifecycle', () => {
  async function setup(tag: string) {
    const junior = await register(ctx, 'junior', `${tag}.junior@college.edu`);
    const mentor = await register(ctx, 'senior', `${tag}.mentor@college.edu`);
    const mentorId = (await mentor.get('/api/auth/me')).data.user.id;
    await mentor.put('/api/profile/mentor', {
      available: true,
      commMethods: ['chat'],
      maxActive: 5,
      categories: ['general'],
    });
    const ask = (title: string) =>
      junior.post('/api/requests', {
        mentorId,
        title,
        description: 'I would like guidance on planning internships and projects.',
        category: 'general',
        commMethod: 'chat',
      });
    return { junior, mentor, mentorId, ask };
  }

  test('mentor can ask for clarification; the junior edits; then the mentor declines', async () => {
    const { junior, mentor, ask } = await setup('clarify');
    const { data } = await ask('Internship planning');
    assert.equal((await mentor.post(`/api/requests/${data.id}/respond`, { action: 'clarify' })).status, 400);
    const clarify = { action: 'clarify', note: 'Which companies interest you?' };
    assert.equal((await mentor.post(`/api/requests/${data.id}/respond`, clarify)).status, 200);
    assert.equal((await junior.put(`/api/requests/${data.id}`, { description: 'too short' })).status, 400);
    const edited = 'Product companies in Pune; I have one React project so far.';
    assert.equal((await junior.put(`/api/requests/${data.id}`, { description: edited })).status, 200);
    const seen = (await mentor.get(`/api/requests/${data.id}`)).data.request;
    assert.equal(seen.description, edited);

    assert.equal((await mentor.post(`/api/requests/${data.id}/respond`, { action: 'reject' })).status, 200);
    assert.equal((await mentor.post(`/api/requests/${data.id}/respond`, { action: 'accept' })).status, 400);
    assert.equal((await junior.put(`/api/requests/${data.id}`, { description: edited })).status, 400);
    assert.equal((await junior.post(`/api/requests/${data.id}/cancel`)).status, 400, 'already closed');
  });

  test('mentor can redirect to another active mentor, but not to themselves', async () => {
    const { junior, mentor, mentorId, ask } = await setup('redirect');
    const other = await register(ctx, 'senior', 'redirect.other@college.edu');
    const otherId = (await other.get('/api/auth/me')).data.user.id;
    const { data } = await ask('Choosing electives');
    const redirect = (id: number) =>
      mentor.post(`/api/requests/${data.id}/respond`, { action: 'redirect', suggestedMentorId: id });
    assert.equal((await redirect(mentorId)).status, 400);
    assert.equal((await redirect(otherId)).status, 200);
    const list = (await junior.get('/api/requests')).data.requests as MentorshipRequest[];
    assert.equal(list.find((r) => r.id === data.id)!.status, 'rejected');
  });

  test('either party can cancel an open request; outsiders cannot see it', async () => {
    const { mentor, ask } = await setup('cancel');
    const { data } = await ask('Resume review');
    const outsider = await register(ctx, 'junior', 'cancel.outsider@college.edu');
    assert.equal((await outsider.get(`/api/requests/${data.id}`)).status, 403);
    assert.equal((await outsider.put(`/api/requests/${data.id}`, { description: 'x'.repeat(30) })).status, 403);
    assert.equal((await mentor.post(`/api/requests/${data.id}/cancel`)).status, 200);
    const list = (await mentor.get('/api/requests')).data.requests as MentorshipRequest[];
    assert.equal(list.find((r) => r.id === data.id)!.status, 'cancelled');
  });
});

describe('feedback responses', () => {
  test('only the reviewed mentor can reply to feedback', async () => {
    const senior = await demo(ctx, 'senior');
    const seniorId = (await senior.get('/api/auth/me')).data.user.id;
    const review = ((await senior.get(`/api/mentors/${seniorId}`)).data.reviews as Review[])[0];
    assert.ok(review, 'seeded demo mentor has reviews');
    const reply = { response: 'Thanks, glad it helped!' };
    assert.equal((await senior.post(`/api/feedback/${review.id}/response`, reply)).status, 200);
    const updated = ((await senior.get(`/api/mentors/${seniorId}`)).data.reviews as Review[])[0];
    assert.equal(updated.mentor_response, reply.response);
    const stranger = await register(ctx, 'senior', 'feedback.stranger@college.edu');
    assert.equal((await stranger.post(`/api/feedback/${review.id}/response`, reply)).status, 403);
    assert.equal((await senior.post('/api/feedback/999999/response', reply)).status, 404);
  });
});

describe('opportunity management', () => {
  test('owners close and reopen postings; applicants track and withdraw applications', async () => {
    const owner = await register(ctx, 'senior', 'opp.owner@college.edu');
    const applicant = await register(ctx, 'junior', 'opp.applicant@college.edu');
    const { data } = await owner.post('/api/opportunities', {
      type: 'hackathon-team',
      title: 'Smart India Hackathon team',
      description: 'Need a backend developer comfortable with Node and SQL.',
      skills: ['node'],
      positions: 2,
      deadline: '2099-01-01',
    });
    const apply = () =>
      applicant.post(`/api/opportunities/${data.id}/apply`, { message: 'I have built two Express APIs.' });
    const setStatus = (c: Client, id: number, status: string) => c.post(`/api/opportunities/${id}/status`, { status });

    assert.equal((await setStatus(applicant, data.id, 'closed')).status, 403);
    const other = await register(ctx, 'senior', 'opp.other@college.edu');
    assert.equal((await setStatus(other, data.id, 'closed')).status, 403);
    assert.equal((await setStatus(owner, 999999, 'closed')).status, 404);
    assert.equal((await setStatus(owner, data.id, 'closed')).status, 200);
    assert.equal((await apply()).status, 400, 'closed postings take no applications');
    assert.equal((await setStatus(owner, data.id, 'open')).status, 200);
    assert.equal((await apply()).status, 201);

    const mine = (await applicant.get('/api/opportunities/applications/mine')).data.applications as MyApplication[];
    assert.equal(mine.length, 1);
    assert.equal(mine[0].status, 'pending');
    const withdraw = () => applicant.post(`/api/opportunities/applications/${mine[0].id}/withdraw`);
    assert.equal((await withdraw()).status, 200);
    assert.equal((await withdraw()).status, 400, 'only pending applications can be withdrawn');
  });
});

describe('question threads', () => {
  test('seniors answer, anonymous askers follow up unnamed, duplicates are blocked', async () => {
    const asker = await register(ctx, 'junior', 'thread.asker@college.edu');
    const bystander = await register(ctx, 'junior', 'thread.bystander@college.edu');
    const senior = await demo(ctx, 'senior');
    const question = {
      title: 'Is competitive programming worth it?',
      body: 'Second year here, unsure whether to spend time on CP or projects.',
      category: 'general',
      anonymous: true,
    };
    const { data } = await asker.post('/api/questions', question);
    assert.equal((await asker.post('/api/questions', question)).status, 409);

    const answer = (c: Client, body: string) => c.post(`/api/questions/${data.id}/answers`, { body });
    assert.equal((await answer(bystander, 'I think projects matter more.')).status, 403);
    assert.equal((await answer(senior, 'Do both, but projects first for internships.')).status, 201);
    assert.equal((await answer(asker, 'Thanks! How many hours a week for CP?')).status, 201);

    const thread = (await bystander.get(`/api/questions/${data.id}`)).data as QuestionDetailResponse;
    assert.equal(thread.question.status, 'answered');
    const followUp = thread.answers.find((a) => a.author.isAsker)!;
    assert.equal(followUp.author.name, 'Anonymous asker');
    assert.equal(followUp.author.id, undefined);
    const own = ((await asker.get(`/api/questions/${data.id}`)).data as QuestionDetailResponse).answers;
    assert.ok(own.some((a) => a.author.name === 'You (anonymous)'));
    assert.equal((await senior.post('/api/questions/999999/answers', { body: 'hello there' })).status, 404);
  });
});
