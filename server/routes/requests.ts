/** Mentorship requests: matching-backed creation, accept/decline and withdrawal */
import { Router, type Request } from 'express';
import { z } from 'zod';
import { parseJson, type Row } from '../db.ts';
import { COMM_METHODS } from '../services/knowledge.ts';
import { scoreMentor } from '../services/matching.ts';
import { normalizeSkills } from '../services/parser.ts';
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
