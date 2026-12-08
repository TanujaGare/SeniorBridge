import { Router, type Request } from 'express';
import { z } from 'zod';
import { parseJson, type DB, type Row } from '../db.ts';
import { COMM_METHODS } from '../services/knowledge.ts';
import { scoreMentor } from '../services/matching.ts';
import { normalizeSkills } from '../services/parser.ts';
import { creditsFor } from '../services/rewards.ts';
import { campusDate, isValidDate, toInstant, weekdayOf, addDays } from '../services/time.ts';
import {
  badRequest,
  categorySlug,
  conflict,
  forbidden,
  idParam,
  notFound,
  rateLimit,
  requireAuth,
  requireRole,
  validate,
} from '../http.ts';
import { categoryId, loadMentorCandidates, notify, studentContext } from '../repo.ts';

const OPEN_STATUSES = ['pending', 'accepted', 'scheduled'];
const now = () => new Date().toISOString();

const createSchema = z.object({
  mentorId: z.coerce.number().int().positive(),
  title: z.string().trim().min(5, 'is too short').max(120),
  description: z.string().trim().min(20, 'please describe your need in at least 20 characters').max(2000),
  category: categorySlug,
  skills: z.array(z.string().max(40)).max(10).default([]),
  commMethod: z.enum(COMM_METHODS),
  preferredTime: z.string().trim().max(120).default(''),
  anonymous: z.boolean().default(false),
});

const respondSchema = z.object({
  action: z.enum(['accept', 'reject', 'clarify', 'redirect']),
  note: z.string().trim().max(500).default(''),
  suggestedMentorId: z.coerce.number().int().positive().optional(),
});

/** Shapes a request row for a viewer, hiding the junior's identity when anonymous */
function present(row: Row, viewerId: number) {
  const isMentor = row.mentor_id === viewerId;
  const hideJunior = isMentor && row.is_anonymous && row.status === 'pending';
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    category: { slug: row.category_slug, name: row.category_name },
    skills: parseJson(row.skills, []),
    commMethod: row.comm_method,
    preferredTime: row.preferred_time,
    anonymous: !!row.is_anonymous,
    matchScore: row.match_score,
    clarificationRequested: !!row.clarification_requested,
    mentorNote: row.mentor_note,
    suggestedMentor: row.suggested_mentor_id ? { id: row.suggested_mentor_id, name: row.suggested_name } : null,
    mentor: { id: row.mentor_id, name: row.mentor_name },
    junior: hideJunior
      ? { id: null, name: 'Anonymous junior', branch: row.junior_branch, year: row.junior_year }
      : { id: row.junior_id, name: row.junior_name, branch: row.junior_branch, year: row.junior_year },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    session: row.session_id
      ? { id: row.session_id, startsAt: row.session_starts_at, status: row.session_status }
      : null,
  };
}

const SELECT_REQ = `
  SELECT r.*, c.slug AS category_slug, c.name AS category_name,
         m.name AS mentor_name, j.name AS junior_name, j.branch AS junior_branch, j.year AS junior_year,
         sm.name AS suggested_name,
         (SELECT s.id FROM sessions s WHERE s.request_id = r.id ORDER BY s.id DESC LIMIT 1) AS session_id,
         (SELECT s.starts_at FROM sessions s WHERE s.request_id = r.id ORDER BY s.id DESC LIMIT 1) AS session_starts_at,
         (SELECT s.status FROM sessions s WHERE s.request_id = r.id ORDER BY s.id DESC LIMIT 1) AS session_status
  FROM mentorship_requests r
  JOIN categories c ON c.id = r.category_id
  JOIN users m ON m.id = r.mentor_id
  JOIN users j ON j.id = r.junior_id
  LEFT JOIN users sm ON sm.id = r.suggested_mentor_id`;

function loadOwnRequest(req: Request) {
  const row = req.db.get(`${SELECT_REQ} WHERE r.id = ?`, idParam(req));
  if (!row) throw notFound('Request not found');
  const uid = req.user!.id;
  if (row.junior_id !== uid && row.mentor_id !== uid && req.user!.role !== 'admin') throw forbidden();
  return row;
}

const requestLimiter = rateLimit({
  windowMs: 60 * 60_000,
  max: 15,
  key: (req) => `req:${req.user?.id}`,
  message: 'You have sent many requests this hour. Please wait before sending more.',
});

export function requestRoutes() {
  const r = Router();
  r.use(requireAuth);

  r.get('/', (req, res) => {
    const uid = req.user!.id;
    const rows = req.db.all(
      `${SELECT_REQ} WHERE r.junior_id = ? OR r.mentor_id = ? ORDER BY r.updated_at DESC LIMIT 200`,
      uid,
      uid,
    );
    res.json({ requests: rows.map((row) => present(row, uid)) });
  });

  r.get('/:id', (req, res) => {
    res.json({ request: present(loadOwnRequest(req), req.user!.id) });
  });

  r.post('/', requireRole('junior'), requestLimiter, (req, res) => {
    const b = validate(createSchema, req.body);
    const db = req.db;
    const uid = req.user!.id;
    const mentor = loadMentorCandidates(db).find((m) => m.id === b.mentorId);
    if (!mentor || !mentor.active) throw notFound('Mentor not found');
    if (!mentor.available) throw badRequest('This mentor is currently not accepting requests');
    if (
      db.get(
        `SELECT 1 FROM mentorship_requests WHERE junior_id = ? AND mentor_id = ? AND status IN ('pending','accepted','scheduled')`,
        uid,
        b.mentorId,
      )
    ) {
      throw conflict('You already have an open request with this mentor');
    }
    const ctx = studentContext(db, uid);
    const skills = normalizeSkills(b.skills);
    // Store the compatibility score at request time for transparency
    const score = scoreMentor(mentor, {
      skills,
      categories: [b.category],
      branch: ctx.branch,
      year: ctx.year,
      commMethod: b.commMethod,
    }).score;
    const { id } = db.run(
      `INSERT INTO mentorship_requests (junior_id, mentor_id, category_id, title, description, skills, comm_method,
                           preferred_time, is_anonymous, match_score) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      uid,
      b.mentorId,
      categoryId(db, b.category),
      b.title,
      b.description,
      JSON.stringify(skills),
      b.commMethod,
      b.preferredTime,
      b.anonymous ? 1 : 0,
      score,
    );
    notify(
      db,
      b.mentorId,
      `New mentorship request: "${b.title}"${b.anonymous ? ' (anonymous)' : ` from ${req.user!.name}`}`,
      `/requests/${id}`,
    );
    res.status(201).json({ id, matchScore: score });
  });

  /** Junior edits the request after a clarification ask */
  r.put('/:id', requireRole('junior'), (req, res) => {
    const row = loadOwnRequest(req);
    if (row.junior_id !== req.user!.id) throw forbidden();
    if (row.status !== 'pending') throw badRequest('Only pending requests can be edited');
    const b = validate(z.object({ description: z.string().trim().min(20).max(2000) }), req.body);
    req.db.run(
      'UPDATE mentorship_requests SET description = ?, clarification_requested = 0, updated_at = ? WHERE id = ?',
      b.description,
      now(),
      row.id,
    );
    notify(req.db, row.mentor_id, `Request "${row.title}" was updated with more details`, `/requests/${row.id}`);
    res.json({ ok: true });
  });

  r.post('/:id/respond', requireRole('senior'), (req, res) => {
    const row = loadOwnRequest(req);
    if (row.mentor_id !== req.user!.id) throw forbidden('Only the requested mentor can respond');
    if (row.status !== 'pending') throw badRequest(`Request is already ${row.status}`);
    const b = validate(respondSchema, req.body);
    const db = req.db;
    const link = `/requests/${row.id}`;
    switch (b.action) {
      case 'accept':
        db.run(
          `UPDATE mentorship_requests SET status = 'accepted', mentor_note = ?, clarification_requested = 0, updated_at = ? WHERE id = ?`,
          b.note,
          now(),
          row.id,
        );
        notify(db, row.junior_id, `${req.user!.name} accepted your request "${row.title}". Pick a session slot!`, link);
        break;
      case 'reject':
        db.run(
          `UPDATE mentorship_requests SET status = 'rejected', mentor_note = ?, updated_at = ? WHERE id = ?`,
          b.note,
          now(),
          row.id,
        );
        notify(db, row.junior_id, `Your request "${row.title}" was declined. Try another recommended mentor.`, link);
        break;
      case 'clarify':
        if (!b.note) throw badRequest('note: tell the junior what to clarify');
        db.run(
          `UPDATE mentorship_requests SET clarification_requested = 1, mentor_note = ?, updated_at = ? WHERE id = ?`,
          b.note,
          now(),
          row.id,
        );
        notify(db, row.junior_id, `${req.user!.name} asked for more details on "${row.title}"`, link);
        break;
      case 'redirect': {
        const target = b.suggestedMentorId
          ? db.get(
              `SELECT u.id, u.name FROM users u JOIN mentor_profiles mp ON mp.user_id = u.id
                    WHERE u.id = ? AND u.role = 'senior' AND u.status = 'active'`,
              b.suggestedMentorId,
            )
          : undefined;
        if (!target || target.id === row.mentor_id || target.id === row.junior_id)
          throw badRequest('Choose a different active mentor to suggest');
        db.run(
          `UPDATE mentorship_requests SET status = 'rejected', mentor_note = ?, suggested_mentor_id = ?, updated_at = ? WHERE id = ?`,
          b.note || `Suggested ${target.name} as a better fit`,
          target.id,
          now(),
          row.id,
        );
        notify(
          db,
          row.junior_id,
          `${req.user!.name} suggested ${target.name} for "${row.title}"`,
          `/mentors/${target.id}`,
        );
        break;
      }
    }
    res.json({ ok: true });
  });

  r.post('/:id/cancel', (req, res) => {
    const row = loadOwnRequest(req);
    if (!OPEN_STATUSES.includes(row.status)) throw badRequest(`Request is already ${row.status}`);
    req.db.tx(() => {
      req.db.run(`UPDATE mentorship_requests SET status = 'cancelled', updated_at = ? WHERE id = ?`, now(), row.id);
      req.db.run(`UPDATE sessions SET status = 'cancelled' WHERE request_id = ? AND status = 'scheduled'`, row.id);
    });
    const other = row.junior_id === req.user!.id ? row.mentor_id : row.junior_id;
    notify(req.db, other, `Request "${row.title}" was cancelled`, `/requests/${row.id}`);
    res.json({ ok: true });
  });

  return r;
}

// ------------------------------------------------------------------ sessions

const bookSchema = z.object({
  requestId: z.coerce.number().int().positive(),
  slotId: z.coerce.number().int().positive(),
  date: z.string().refine(isValidDate, 'must be a valid YYYY-MM-DD date'),
  meetingNote: z.string().trim().max(300).default(''),
});

const feedbackSchema = z.object({
  overall: z.coerce.number().int().min(1).max(5),
  helpfulness: z.coerce.number().int().min(1).max(5),
  relevance: z.coerce.number().int().min(1).max(5),
  communication: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).default(''),
});

/** Validates a slot booking and returns the UTC start instant; throws on any conflict */
export function resolveBooking(
  db: DB,
  mentorId: number,
  juniorId: number,
  slotId: number,
  date: string,
  ignoreSessionId = 0,
) {
  const slot = db.get('SELECT * FROM availability_slots WHERE id = ? AND mentor_id = ?', slotId, mentorId);
  if (!slot) throw badRequest('That slot does not belong to this mentor');
  if (weekdayOf(date) !== slot.day_of_week) throw badRequest("The chosen date does not fall on the slot's weekday");
  const start = toInstant(date, slot.start_time);
  if (start.getTime() - Date.now() < 60 * 60_000)
    throw badRequest('Sessions must be booked at least 1 hour in advance');
  if (date > addDays(campusDate(), 30)) throw badRequest('Sessions can be booked up to 30 days ahead');
  const end = new Date(start.getTime() + slot.duration_min * 60_000);
  // Overlap check against both participants' scheduled sessions
  const clash = db.get(
    `SELECT id, mentor_id FROM sessions WHERE status = 'scheduled' AND id <> ? AND (mentor_id = ? OR junior_id = ? OR mentor_id = ? OR junior_id = ?)
                        AND starts_at < ? AND datetime(starts_at, '+' || duration_min || ' minutes') > datetime(?)`,
    ignoreSessionId,
    mentorId,
    mentorId,
    juniorId,
    juniorId,
    end.toISOString(),
    start.toISOString(),
  );
  if (clash) throw conflict('That time is already booked. Please choose another slot.');
  return { startsAt: start.toISOString(), durationMin: slot.duration_min as number };
}

function loadOwnSession(req: Request) {
  const s = req.db.get(
    `SELECT s.*, r.title, r.category_id, c.slug AS category_slug FROM sessions s
                        JOIN mentorship_requests r ON r.id = s.request_id JOIN categories c ON c.id = r.category_id
                        WHERE s.id = ?`,
    idParam(req),
  );
  if (!s) throw notFound('Session not found');
  if (s.mentor_id !== req.user!.id && s.junior_id !== req.user!.id) throw forbidden();
  return s;
}

export function sessionRoutes() {
  const r = Router();
  r.use(requireAuth);

  r.get('/', (req, res) => {
    const uid = req.user!.id;
    const rows = req.db.all(
      `SELECT s.*, r.title, c.name AS category_name, m.name AS mentor_name, j.name AS junior_name,
                                    f.id AS feedback_id, f.overall AS feedback_overall, mc.amount AS credits
                             FROM sessions s JOIN mentorship_requests r ON r.id = s.request_id
                             JOIN categories c ON c.id = r.category_id
                             JOIN users m ON m.id = s.mentor_id JOIN users j ON j.id = s.junior_id
                             LEFT JOIN feedback f ON f.session_id = s.id
                             LEFT JOIN mentor_credits mc ON mc.session_id = s.id
                             WHERE s.mentor_id = ? OR s.junior_id = ? ORDER BY s.starts_at DESC LIMIT 200`,
      uid,
      uid,
    );
    res.json({
      sessions: rows.map((s) => ({
        id: s.id,
        requestId: s.request_id,
        title: s.title,
        category: s.category_name,
        startsAt: s.starts_at,
        durationMin: s.duration_min,
        status: s.status,
        mentorConfirmed: !!s.mentor_confirmed,
        juniorConfirmed: !!s.junior_confirmed,
        meetingNote: s.meeting_note,
        mentor: { id: s.mentor_id, name: s.mentor_name },
        junior: { id: s.junior_id, name: s.junior_name },
        role: s.mentor_id === uid ? 'mentor' : 'junior',
        started: new Date(s.starts_at).getTime() <= Date.now(),
        feedback: s.feedback_id ? { id: s.feedback_id, overall: s.feedback_overall } : null,
        credits: s.credits ?? null,
      })),
    });
  });

  r.post('/', (req, res) => {
    const b = validate(bookSchema, req.body);
    const db = req.db;
    const rq = db.get('SELECT * FROM mentorship_requests WHERE id = ?', b.requestId);
    if (!rq) throw notFound('Request not found');
    if (rq.junior_id !== req.user!.id && rq.mentor_id !== req.user!.id) throw forbidden();
    if (rq.status !== 'accepted')
      throw badRequest(
        rq.status === 'pending' ? 'The mentor must accept the request before booking' : `Request is ${rq.status}`,
      );
    const id = db.tx(() => {
      const { startsAt, durationMin } = resolveBooking(db, rq.mentor_id, rq.junior_id, b.slotId, b.date);
      const { id } = db.run(
        'INSERT INTO sessions (request_id, mentor_id, junior_id, starts_at, duration_min, meeting_note) VALUES (?, ?, ?, ?, ?, ?)',
        rq.id,
        rq.mentor_id,
        rq.junior_id,
        startsAt,
        durationMin,
        b.meetingNote,
      );
      db.run(`UPDATE mentorship_requests SET status = 'scheduled', updated_at = ? WHERE id = ?`, now(), rq.id);
      return id;
    });
    const other = req.user!.id === rq.junior_id ? rq.mentor_id : rq.junior_id;
    notify(db, other, `Session booked for "${rq.title}"`, '/sessions');
    res.status(201).json({ id });
  });

  r.post('/:id/reschedule', (req, res) => {
    const s = loadOwnSession(req);
    if (s.status !== 'scheduled') throw badRequest('Only scheduled sessions can be rescheduled');
    const b = validate(bookSchema.omit({ requestId: true }), req.body);
    req.db.tx(() => {
      const { startsAt, durationMin } = resolveBooking(req.db, s.mentor_id, s.junior_id, b.slotId, b.date, s.id);
      req.db.run(
        'UPDATE sessions SET starts_at = ?, duration_min = ?, mentor_confirmed = 0, junior_confirmed = 0 WHERE id = ?',
        startsAt,
        durationMin,
        s.id,
      );
    });
    notify(
      req.db,
      req.user!.id === s.junior_id ? s.mentor_id : s.junior_id,
      `Session "${s.title}" was rescheduled`,
      '/sessions',
    );
    res.json({ ok: true });
  });

  r.post('/:id/cancel', (req, res) => {
    const s = loadOwnSession(req);
    if (s.status !== 'scheduled') throw badRequest('Only scheduled sessions can be cancelled');
    req.db.tx(() => {
      req.db.run(`UPDATE sessions SET status = 'cancelled' WHERE id = ?`, s.id);
      // The request goes back to "accepted" so a new slot can be booked
      req.db.run(
        `UPDATE mentorship_requests SET status = 'accepted', updated_at = ? WHERE id = ? AND status = 'scheduled'`,
        now(),
        s.request_id,
      );
    });
    notify(
      req.db,
      req.user!.id === s.junior_id ? s.mentor_id : s.junior_id,
      `Session "${s.title}" was cancelled`,
      '/sessions',
    );
    res.json({ ok: true });
  });

  /**
   * Completion requires BOTH participants to confirm after the session start
   * time. Credits are awarded once (unique session_id) inside the same transaction.
   */
  r.post('/:id/confirm', (req, res) => {
    const s = loadOwnSession(req);
    if (s.status !== 'scheduled') throw badRequest(`Session is already ${s.status}`);
    if (new Date(s.starts_at).getTime() > Date.now())
      throw badRequest('A session can only be confirmed after it has started');
    const isMentor = s.mentor_id === req.user!.id;
    const result = req.db.tx(() => {
      req.db.run(`UPDATE sessions SET ${isMentor ? 'mentor_confirmed' : 'junior_confirmed'} = 1 WHERE id = ?`, s.id);
      const fresh = req.db.get('SELECT mentor_confirmed, junior_confirmed FROM sessions WHERE id = ?', s.id)!;
      if (!(fresh.mentor_confirmed && fresh.junior_confirmed)) return { completed: false, credits: 0 };
      req.db.run(`UPDATE sessions SET status = 'completed' WHERE id = ?`, s.id);
      req.db.run(
        `UPDATE mentorship_requests SET status = 'completed', updated_at = ? WHERE id = ?`,
        now(),
        s.request_id,
      );
      const amount = creditsFor(s.category_slug);
      const { changes } = req.db.run(
        'INSERT OR IGNORE INTO mentor_credits (mentor_id, session_id, amount, reason) VALUES (?, ?, ?, ?)',
        s.mentor_id,
        s.id,
        amount,
        `Completed session: ${s.title}`.slice(0, 200),
      );
      return { completed: true, credits: changes ? amount : 0 };
    });
    if (result.completed) {
      notify(
        req.db,
        s.mentor_id,
        `Session "${s.title}" completed — you earned ${result.credits} mentorship credits`,
        '/achievements',
      );
      notify(
        req.db,
        s.junior_id,
        `Session "${s.title}" completed. Please leave feedback for your mentor.`,
        '/sessions',
      );
    } else {
      notify(
        req.db,
        isMentor ? s.junior_id : s.mentor_id,
        `Please confirm that the session "${s.title}" took place`,
        '/sessions',
      );
    }
    res.json(result);
  });

  r.post('/:id/feedback', requireRole('junior'), (req, res) => {
    const s = loadOwnSession(req);
    if (s.junior_id !== req.user!.id) throw forbidden('Only the mentee can review this session');
    if (s.status !== 'completed') throw badRequest('Feedback can be given only after the session is completed');
    const b = validate(feedbackSchema, req.body);
    if (req.db.get('SELECT 1 FROM feedback WHERE session_id = ?', s.id))
      throw conflict('You already reviewed this session');
    req.db.run(
      `INSERT INTO feedback (session_id, junior_id, mentor_id, overall, helpfulness, relevance, communication, comment)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      s.id,
      s.junior_id,
      s.mentor_id,
      b.overall,
      b.helpfulness,
      b.relevance,
      b.communication,
      b.comment,
    );
    notify(req.db, s.mentor_id, `You received ${b.overall}★ feedback for "${s.title}"`, '/achievements');
    res.status(201).json({ ok: true });
  });

  return r;
}

export function feedbackRoutes() {
  const r = Router();
  r.use(requireAuth);
  r.post('/:id/response', requireRole('senior'), (req, res) => {
    const f = req.db.get('SELECT * FROM feedback WHERE id = ?', idParam(req));
    if (!f) throw notFound('Feedback not found');
    if (f.mentor_id !== req.user!.id) throw forbidden();
    const { response } = validate(z.object({ response: z.string().trim().min(2).max(500) }), req.body);
    req.db.run('UPDATE feedback SET mentor_response = ? WHERE id = ?', response, f.id);
    res.json({ ok: true });
  });
  return r;
}
