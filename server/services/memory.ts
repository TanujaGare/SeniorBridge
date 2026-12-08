import type { DB, Row } from '../db.ts';
import { entitySkills } from '../repo.ts';
import { normalizeSkills, parseRequirement } from './parser.ts';

/** Campus Knowledge Memory: preserved learnings from seniors and graduating batches */
export const KNOWLEDGE_TYPES = [
  'internship-experience',
  'interview-tips',
  'hackathon-learning',
  'project-doc',
  'resource',
  'placement-experience',
] as const;

export interface KnowledgeEntry {
  id: number;
  type: string;
  title: string;
  body: string;
  organization: string;
  batchYear: number | null;
  url: string;
  category: { slug: string; name: string } | null;
  verified: boolean;
  helpful: number;
  author: { id: number; name: string; role: string };
  skills: string[];
  createdAt: string;
}

export interface ViewerKnowledgeEntry extends KnowledgeEntry {
  myHelpful: boolean;
  isMine: boolean;
}

/** All published entries with skills and helpful counts; cached until the next write */
function loadEntries(db: DB): KnowledgeEntry[] {
  return db.memo('knowledge-entries', () => {
    const rows =
      db.all<Row>(`SELECT k.*, u.name AS author_name, u.role AS author_role, c.name AS category_name, c.slug AS category_slug,
        COALESCE(h.n, 0) AS helpful
      FROM knowledge_entries k
      JOIN users u ON u.id = k.author_id
      LEFT JOIN categories c ON c.id = k.category_id
      LEFT JOIN (SELECT entry_id, COUNT(*) AS n FROM knowledge_helpful GROUP BY entry_id) h ON h.entry_id = k.id
      WHERE k.status = 'published'`);
    const skills = entitySkills(db, 'knowledge');
    return rows.map((k) => ({
      id: k.id,
      type: k.type,
      title: k.title,
      body: k.body,
      organization: k.organization,
      batchYear: k.batch_year,
      url: k.url,
      category: k.category_slug ? { slug: k.category_slug, name: k.category_name } : null,
      verified: !!k.verified,
      helpful: k.helpful,
      author: { id: k.author_id, name: k.author_name, role: k.author_role },
      skills: skills.get(k.id) ?? [],
      createdAt: k.created_at,
    }));
  });
}

/** Entries personalised for one viewer (own entries, own helpful votes) */
export function loadKnowledge(db: DB, viewerId: number): ViewerKnowledgeEntry[] {
  const mine = new Set(
    db
      .all<{ entry_id: number }>('SELECT entry_id FROM knowledge_helpful WHERE user_id = ?', viewerId)
      .map((r) => r.entry_id),
  );
  return loadEntries(db).map((e) => ({ ...e, myHelpful: mine.has(e.id), isMine: e.author.id === viewerId }));
}

export const SEARCH_WEIGHTS = {
  skill: 5,
  title: 3,
  organization: 2,
  body: 1,
  verified: 2,
  helpfulPerVote: 0.5,
  helpfulCap: 5,
} as const;

/**
 * Transparent relevance ranking: skill matches, title / organisation / body token hits,
 * a verified boost and helpful votes. Every hit carries the reasons it matched.
 */
export function searchKnowledge<T extends KnowledgeEntry>(entries: T[], q: string, filterSkills: string[] = []) {
  const w = SEARCH_WEIGHTS;
  const query = q.toLowerCase().trim();
  const tokens = query.split(/[^a-z0-9+#.]+/).filter((t) => t.length > 1);
  const qSkills = normalizeSkills([...parseRequirement(query).skills, ...filterSkills]);
  return entries
    .map((e) => {
      let score = 0;
      const reasons: string[] = [];
      const skillHits = e.skills.filter((s) => qSkills.includes(s));
      if (skillHits.length) {
        score += w.skill * skillHits.length;
        reasons.push(`Covers ${skillHits.join(', ')}`);
      }
      const title = e.title.toLowerCase(),
        org = e.organization.toLowerCase(),
        body = e.body.toLowerCase();
      const titleHits = tokens.filter((t) => title.includes(t));
      if (titleHits.length) {
        score += w.title * titleHits.length;
        reasons.push(`Title mentions "${titleHits.join('", "')}"`);
      }
      const orgHits = tokens.filter((t) => org.includes(t));
      if (orgHits.length) {
        score += w.organization * orgHits.length;
        reasons.push(`From ${e.organization}`);
      }
      const bodyHits = tokens.filter((t) => body.includes(t) && !titleHits.includes(t));
      if (bodyHits.length) {
        score += w.body * bodyHits.length;
        reasons.push(`Discusses "${bodyHits.slice(0, 3).join('", "')}"`);
      }
      const relevant = score > 0 || (!query && !qSkills.length);
      if (e.verified) {
        score += w.verified;
        reasons.push('Verified by campus admin');
      }
      if (e.helpful) {
        score += Math.min(e.helpful, w.helpfulCap) * w.helpfulPerVote;
        reasons.push(`${e.helpful} student(s) found this helpful`);
      }
      return { ...e, relevance: Math.round(score * 10) / 10, reasons, relevant };
    })
    .filter((e) => e.relevant)
    .sort((a, b) => b.relevance - a.relevance || b.id - a.id);
}
