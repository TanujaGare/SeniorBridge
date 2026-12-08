import { parseJson, type DB, type Row } from './db.ts';
import { notFound } from './http.ts';
import type { MentorCandidate, MentorExperience } from './services/matching.ts';
import { normalizeSkills, parseRequirement } from './services/parser.ts';
import type { MentorStats } from './services/rewards.ts';

export function setUserSkills(db: DB, userId: number, skills: string[]) {
  db.run('DELETE FROM user_skills WHERE user_id = ?', userId);
  for (const name of normalizeSkills(skills).slice(0, 30)) {
    db.run('INSERT OR IGNORE INTO skills (name) VALUES (?)', name);
    const s = db.get<{ id: number }>('SELECT id FROM skills WHERE name = ?', name)!;
    db.run('INSERT OR IGNORE INTO user_skills (user_id, skill_id) VALUES (?, ?)', userId, s.id);
  }
}

export function getUserSkills(db: DB, userId: number): string[] {
  return db
    .all<{ name: string }>(
      'SELECT s.name FROM user_skills us JOIN skills s ON s.id = us.skill_id WHERE us.user_id = ? ORDER BY s.name',
      userId,
    )
    .map((r) => r.name);
}

export function setMentorCategories(db: DB, userId: number, slugs: string[]) {
  db.run('DELETE FROM mentor_categories WHERE user_id = ?', userId);
  for (const slug of slugs) {
    db.run(
      `INSERT OR IGNORE INTO mentor_categories (user_id, category_id)
            SELECT ?, id FROM categories WHERE slug = ? AND active = 1`,
      userId,
      slug,
    );
  }
}

export function categoryId(db: DB, slug: string): number {
  const c = db.get<{ id: number }>('SELECT id FROM categories WHERE slug = ? AND active = 1', slug);
  if (!c) throw notFound('Unknown or inactive guidance category');
  return c.id;
}

export function notify(db: DB, userId: number, message: string, link = '') {
  db.run('INSERT INTO notifications (user_id, message, link) VALUES (?, ?, ?)', userId, message.slice(0, 300), link);
}

export function logAdmin(db: DB, adminId: number, action: string, targetType: string, targetId: number, note = '') {
  db.run(
    'INSERT INTO admin_actions (admin_id, action, target_type, target_id, note) VALUES (?, ?, ?, ?, ?)',
    adminId,
    action,
    targetType,
    targetId,
    note.slice(0, 500),
  );
}

const groupBy = <T extends Row>(rows: T[], key: string) => {
  const m = new Map<number, T[]>();
  for (const r of rows) {
    const k = r[key] as number;
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(r);
  }
  return m;
};

/** Loads every active senior as a matching candidate using 5 set-based queries (no N+1) */
export type CandidateWithProfile = MentorCandidate & { headline: string; verified: boolean };

export function loadMentorCandidates(db: DB): CandidateWithProfile[] {
  return db.memo('mentor-candidates', () => queryMentorCandidates(db));
}

function queryMentorCandidates(db: DB): CandidateWithProfile[] {
  const mentors = db.all(`SELECT u.id, u.name, u.branch, u.year, u.status, mp.headline, mp.available, mp.comm_methods,
                                 mp.max_active, mp.verified
                          FROM users u JOIN mentor_profiles mp ON mp.user_id = u.id
                          WHERE u.role = 'senior'`);
  const skills = groupBy(
    db.all(`SELECT us.user_id, s.name FROM user_skills us JOIN skills s ON s.id = us.skill_id
                                 JOIN users u ON u.id = us.user_id WHERE u.role = 'senior'`),
    'user_id',
  );
  const cats = groupBy(
    db.all(`SELECT mc.user_id, c.slug FROM mentor_categories mc JOIN categories c ON c.id = mc.category_id
                               WHERE c.active = 1`),
    'user_id',
  );
  const exps = groupBy(db.all('SELECT user_id, type, title, description, verified FROM mentor_experiences'), 'user_id');
  const slots = new Map(
    db
      .all<{ mentor_id: number; n: number }>(
        'SELECT mentor_id, COUNT(*) AS n FROM availability_slots GROUP BY mentor_id',
      )
      .map((r) => [r.mentor_id, r.n]),
  );
  const load = new Map(
    db
      .all<{ mentor_id: number; n: number }>(
        `SELECT mentor_id, COUNT(*) AS n FROM mentorship_requests WHERE status IN ('accepted','scheduled') GROUP BY mentor_id`,
      )
      .map((r) => [r.mentor_id, r.n]),
  );

  return mentors.map((m) => ({
    id: m.id,
    name: m.name,
    branch: m.branch,
    year: m.year,
    headline: m.headline,
    verified: !!m.verified,
    active: m.status === 'active',
    available: !!m.available,
    skills: (skills.get(m.id) ?? []).map((r) => r.name),
    categories: (cats.get(m.id) ?? []).map((r) => r.slug),
    experiences: (exps.get(m.id) ?? []).map((e) => ({ ...e, verified: !!e.verified }) as MentorExperience),
    slotCount: slots.get(m.id) ?? 0,
    openLoad: load.get(m.id) ?? 0,
    maxLoad: m.max_active,
    commMethods: parseJson<string[]>(m.comm_methods, []),
  }));
}

export function mentorStats(db: DB, mentorId: number): MentorStats {
  const s = db.get(
    `SELECT COUNT(*) AS n, COALESCE(SUM(duration_min), 0) AS mins, COUNT(DISTINCT junior_id) AS students
                    FROM sessions WHERE mentor_id = ? AND status = 'completed'`,
    mentorId,
  )!;
  const credits = db.get('SELECT COALESCE(SUM(amount), 0) AS c FROM mentor_credits WHERE mentor_id = ?', mentorId)!.c;
  const fb = db.get('SELECT AVG(overall) AS avg, COUNT(*) AS n FROM feedback WHERE mentor_id = ?', mentorId)!;
  const cats = db
    .all<{ name: string }>(
      `SELECT DISTINCT c.name FROM sessions s JOIN mentorship_requests r ON r.id = s.request_id
                                         JOIN categories c ON c.id = r.category_id
                                         WHERE s.mentor_id = ? AND s.status = 'completed'`,
      mentorId,
    )
    .map((r) => r.name);
  const verified = !!db.get('SELECT verified FROM mentor_profiles WHERE user_id = ?', mentorId)?.verified;
  return {
    completedSessions: s.n,
    hours: Math.round((s.mins / 60) * 10) / 10,
    studentsGuided: s.students,
    credits,
    avgRating: fb.n ? Math.round(fb.avg * 10) / 10 : null,
    reviewCount: fb.n,
    categoriesGuided: cats,
    verified,
  };
}

export type StudentContext = ReturnType<typeof studentContext>;

export function studentContext(db: DB, userId: number) {
  const u = db.get('SELECT id, branch, year, interests, goal FROM users WHERE id = ?', userId);
  if (!u) throw notFound('User not found');
  return {
    branch: u.branch as string | null,
    year: u.year as number | null,
    goal: u.goal as string,
    skills: getUserSkills(db, userId),
    interests: parseJson<string[]>(u.interests, []),
  };
}

/**
 * Knowledge-graph edges: links an experience / knowledge entry / opportunity to
 * skills (explicit tags + skills detected in its text). Re-run on every write so
 * the graph always reflects current data.
 */
export function tagEntitySkills(
  db: DB,
  type: 'experience' | 'knowledge' | 'opportunity',
  id: number,
  explicit: string[],
  text: string,
) {
  db.run('DELETE FROM entity_skills WHERE entity_type = ? AND entity_id = ?', type, id);
  const skills = normalizeSkills([...explicit, ...parseRequirement(text).skills]).slice(0, 20);
  for (const name of skills) {
    db.run('INSERT OR IGNORE INTO skills (name) VALUES (?)', name);
    db.run(
      `INSERT OR IGNORE INTO entity_skills (entity_type, entity_id, skill_id) SELECT ?, ?, id FROM skills WHERE name = ?`,
      type,
      id,
      name,
    );
  }
  return skills;
}

export function entitySkills(db: DB, type: string): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const r of db.all<{ entity_id: number; name: string }>(
    'SELECT es.entity_id, s.name FROM entity_skills es JOIN skills s ON s.id = es.skill_id WHERE es.entity_type = ?',
    type,
  )) {
    out.set(r.entity_id, [...(out.get(r.entity_id) ?? []), r.name]);
  }
  return out;
}
