import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRequirement, normalizeSkills } from '../services/parser.ts';
import { rankMentors, scoreMentor, type MentorCandidate } from '../services/matching.ts';
import { analyzeSkillGap, findGoal, scoreOpportunity } from '../services/insights.ts';
import { levelFor, badgesFor, type MentorStats } from '../services/rewards.ts';

const mentor = (over: Partial<MentorCandidate>): MentorCandidate => ({
  id: 1,
  name: 'M',
  branch: 'CSE',
  year: 4,
  skills: [],
  categories: [],
  experiences: [],
  available: true,
  active: true,
  slotCount: 4,
  openLoad: 0,
  maxLoad: 5,
  commMethods: ['video-call'],
  ...over,
});

test('parser understands the example natural-language requirement', () => {
  const p = parseRequirement(
    'I am a second-year computer science student. I know basic Python and want to learn machine learning. I am interested in hackathons and want guidance for my first internship.',
  );
  assert.equal(p.year, 2);
  assert.equal(p.branch, 'CSE');
  assert.ok(p.skills.includes('python'));
  assert.ok(p.skills.includes('machine learning'));
  for (const c of ['ai-ml', 'hackathons', 'internships']) assert.ok(p.categories.includes(c), `missing ${c}`);
});

test('parser does not match "ml" inside "html" and handles c++', () => {
  const p = parseRequirement('I know html and c++');
  assert.ok(!p.skills.includes('machine learning'));
  assert.ok(p.skills.includes('c++'));
  assert.ok(p.skills.includes('html'));
});

test('normalizeSkills maps aliases and removes duplicates', () => {
  assert.deepEqual(normalizeSkills(['ReactJS', 'react', ' ML ', 'Postgres']), ['react', 'machine learning', 'sql']);
});

test('ML mentor outranks web mentor for an ML request, with reasons and bounded score', () => {
  const ml = mentor({
    id: 1,
    skills: ['python', 'machine learning'],
    categories: ['ai-ml', 'hackathons'],
    experiences: [
      {
        type: 'project',
        title: 'Crop disease CNN',
        description: 'deep learning machine learning model',
        verified: true,
      },
      { type: 'hackathon', title: 'SIH', description: '', verified: false },
    ],
  });
  const web = mentor({ id: 2, skills: ['react', 'css'], categories: ['web-development'] });
  const q = { skills: ['python', 'machine learning'], categories: ['ai-ml'], branch: 'CSE', year: 2 };
  const { results } = rankMentors([web, ml], q, 0);
  assert.equal(results[0].mentorId, 1);
  assert.ok(results[0].score > results[1].score);
  assert.ok(results[0].score <= 100 && results[1].score >= 0);
  assert.ok(results[0].reasons.length > 0);
  const total = results[0].breakdown.reduce((s, b) => s + b.points, 0);
  assert.ok(Math.abs(total - results[0].score) <= 1, 'score equals sum of breakdown points');
});

test('perfect profile scores 100 and empty profile scores low', () => {
  const perfect = mentor({
    skills: ['python'],
    categories: ['ai-ml'],
    commMethods: ['chat'],
    experiences: [
      { type: 'project', title: 'python app', description: '', verified: true },
      { type: 'project', title: 'python tool', description: '', verified: true },
      { type: 'internship', title: 'x', description: '', verified: true },
      { type: 'internship', title: 'y', description: '', verified: true },
    ],
  });
  const q = { skills: ['python'], categories: ['ai-ml'], branch: 'CSE', commMethod: 'chat' as const };
  assert.equal(scoreMentor(perfect, q).score, 100);
  const empty = mentor({ slotCount: 0, branch: 'Civil' });
  assert.ok(scoreMentor(empty, q).score < 20);
});

test('missing criteria are excluded and weights re-normalised', () => {
  const m = mentor({ skills: ['python'], categories: [] });
  const r = scoreMentor(m, { skills: ['python'], categories: [] });
  assert.ok(!r.breakdown.some((b) => b.criterion === 'category'));
  assert.ok(!r.breakdown.some((b) => b.criterion === 'branch'));
});

test('unavailable, inactive and non-senior mentors are excluded', () => {
  const q = { skills: ['python'], categories: [], year: 3 };
  const { results, excluded } = rankMentors(
    [
      mentor({ id: 1, skills: ['python'], available: false }),
      mentor({ id: 2, skills: ['python'], active: false }),
      mentor({ id: 3, skills: ['python'], year: 3 }),
    ],
    q,
    0,
  );
  assert.equal(results.length, 0);
  assert.deepEqual(excluded.map((e) => e.reason).sort(), [
    'inactive account',
    'mentor marked unavailable',
    'not senior to the student',
  ]);
});

test('related skills earn partial credit', () => {
  const m = mentor({ skills: ['pytorch'] });
  const r = scoreMentor(m, { skills: ['deep learning'], categories: [] });
  const skill = r.breakdown.find((b) => b.criterion === 'skills')!;
  assert.equal(skill.score, 0.5);
});

test('skill gap identifies missing skills for a data analyst goal', () => {
  const goal = findGoal('I want a data analyst internship')!;
  assert.equal(goal.id, 'data-analyst');
  const r = analyzeSkillGap(['python', 'sql'], goal);
  assert.ok(r.have.some((h) => h.skill === 'sql'));
  const missing = r.missing.map((m) => m.skill);
  for (const s of ['statistics', 'data visualization', 'excel'])
    assert.ok(missing.includes(s) || r.partial.some((p) => p.skill === s), s);
  assert.ok(r.coverage > 0 && r.coverage < 100);
});

test('unknown goal returns null', () => {
  assert.equal(findGoal('become an astronaut'), null);
});

test('opportunity scoring rewards skill fit and flags ineligibility', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  const o = {
    id: 1,
    skills: ['python', 'machine learning'],
    branchPref: null,
    minYear: null,
    deadline: '2026-12-03',
    positions: 2,
    accepted: 0,
  };
  const good = scoreOpportunity(
    o,
    { skills: ['python', 'machine learning'], interests: [], branch: 'CSE', year: 2 },
    now,
  );
  const weak = scoreOpportunity(o, { skills: ['autocad'], interests: [], branch: 'CSE', year: 2 }, now);
  assert.ok(good.score > weak.score);
  const inel = scoreOpportunity(
    { ...o, minYear: 3 },
    { skills: ['python'], interests: [], branch: 'CSE', year: 1 },
    now,
  );
  assert.equal(inel.eligible, false);
  assert.ok(inel.score <= 30);
});

test('mentor levels require verified contributions and quality', () => {
  const base: MentorStats = {
    completedSessions: 0,
    credits: 0,
    avgRating: null,
    reviewCount: 0,
    studentsGuided: 0,
    hours: 0,
    categoriesGuided: [],
    verified: false,
  };
  assert.equal(levelFor(base).id, 'beginner');
  assert.equal(levelFor({ ...base, completedSessions: 3, credits: 30 }).id, 'active');
  // Many sessions but poor rating cannot reach Senior Mentor
  assert.equal(levelFor({ ...base, completedSessions: 10, credits: 120, avgRating: 3.2, reviewCount: 5 }).id, 'active');
  assert.equal(levelFor({ ...base, completedSessions: 10, credits: 120, avgRating: 4.6, reviewCount: 5 }).id, 'senior');
  assert.ok(badgesFor({ ...base, completedSessions: 1 }).find((b) => b.id === 'first-session')!.earned);
});
