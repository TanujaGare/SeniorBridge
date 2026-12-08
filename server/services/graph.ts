import type { DB } from '../db.ts';
import { entitySkills } from '../repo.ts';

/**
 * Campus Knowledge Graph built on demand from relational tables:
 *   person ─knows→ skill            (user_skills)
 *   person ─built/interned/…→ experience ─uses→ skill   (mentor_experiences + entity_skills)
 *   person ─wrote→ knowledge ─covers→ skill             (knowledge_entries + entity_skills)
 *   person ─posted→ opportunity ─requires→ skill        (opportunities + entity_skills)
 * Only seniors (who opted into a public mentor profile) and the viewer appear as people.
 */
export type NodeType = 'person' | 'skill' | 'experience' | 'knowledge' | 'opportunity';
export interface GNode {
  id: string;
  type: NodeType;
  label: string;
  sub: string;
  verified: boolean | null;
  link: string | null;
}
interface Adj {
  to: string;
  label: string;
}

const INVERSE: Record<string, string> = {
  knows: 'known by',
  built: 'built by',
  'interned at': 'internship by',
  'competed in': 'competed in by',
  earned: 'earned by',
  uses: 'used in',
  wrote: 'written by',
  covers: 'covered in',
  posted: 'posted by',
  requires: 'required by',
};
const EXP_VERB: Record<string, string> = {
  project: 'built',
  internship: 'interned at',
  hackathon: 'competed in',
  certification: 'earned',
  achievement: 'earned',
};

export class CampusGraph {
  nodes = new Map<string, GNode>();
  adj = new Map<string, Adj[]>();

  addNode(n: GNode) {
    if (!this.nodes.has(n.id)) {
      this.nodes.set(n.id, n);
      this.adj.set(n.id, []);
    }
  }
  addEdge(from: string, to: string, label: string) {
    if (!this.nodes.has(from) || !this.nodes.has(to)) return;
    this.adj.get(from)!.push({ to, label });
    this.adj.get(to)!.push({ to: from, label: INVERSE[label] ?? label });
  }
  degree(id: string) {
    return this.adj.get(id)?.length ?? 0;
  }
  neighbors(id: string) {
    return this.adj.get(id) ?? [];
  }

  /** Breadth-first exploration that records the path explaining why each node is related */
  explore(centerId: string, maxDepth = 2, limitPerType = 10) {
    const center = this.nodes.get(centerId);
    if (!center) return null;
    const seen = new Map<string, { depth: number; path: string[] }>([[centerId, { depth: 0, path: [center.label] }]]);
    let frontier = [centerId];
    for (let d = 1; d <= maxDepth; d++) {
      const next: string[] = [];
      for (const id of frontier) {
        for (const e of this.neighbors(id)) {
          if (seen.has(e.to)) continue;
          seen.set(e.to, { depth: d, path: [...seen.get(id)!.path, e.label, this.nodes.get(e.to)!.label] });
          next.push(e.to);
        }
      }
      frontier = next;
    }
    const related = [...seen.entries()]
      .filter(([id]) => id !== centerId)
      .map(([id, s]) => ({ ...this.nodes.get(id)!, depth: s.depth, path: s.path, connections: this.degree(id) }))
      // closer first, verified before unverified, then better-connected
      .sort(
        (a, b) =>
          a.depth - b.depth || Number(b.verified ?? 0) - Number(a.verified ?? 0) || b.connections - a.connections,
      );
    const perType = new Map<string, number>();
    const kept = related.filter((n) => {
      const c = perType.get(n.type) ?? 0;
      if (c >= limitPerType) return false;
      perType.set(n.type, c + 1);
      return true;
    });
    const keptIds = new Set([centerId, ...kept.map((n) => n.id)]);
    const edges: { from: string; to: string; label: string }[] = [];
    for (const id of keptIds)
      for (const e of this.neighbors(id))
        if (keptIds.has(e.to) && id < e.to) edges.push({ from: id, to: e.to, label: e.label });
    return { center: { ...center, connections: this.degree(centerId) }, related: kept, edges };
  }
}

/** Cached per viewer until the next database write (see DB.memo) */
export function buildGraph(db: DB, viewerId?: number): CampusGraph {
  return db.memo(`graph:${viewerId ?? 0}`, () => computeGraph(db, viewerId));
}

function computeGraph(db: DB, viewerId?: number): CampusGraph {
  const g = new CampusGraph();
  const people = db.all(
    `SELECT u.id, u.name, u.branch, u.year, u.role, mp.verified FROM users u
                         LEFT JOIN mentor_profiles mp ON mp.user_id = u.id
                         WHERE u.status = 'active' AND (u.role = 'senior' OR u.id = ?)`,
    viewerId ?? 0,
  );
  for (const p of people) {
    g.addNode({
      id: `person:${p.id}`,
      type: 'person',
      label: p.id === viewerId ? `${p.name} (you)` : p.name,
      sub: `${p.branch ?? ''} · year ${p.year ?? '?'}${p.role === 'senior' ? ' · senior' : ''}`,
      verified: p.role === 'senior' ? !!p.verified : null,
      link: p.role === 'senior' ? `/mentors/${p.id}` : null,
    });
  }
  const skillNode = (name: string) => {
    g.addNode({ id: `skill:${name}`, type: 'skill', label: name, sub: 'skill', verified: null, link: null });
    return `skill:${name}`;
  };
  for (const r of db.all(`SELECT us.user_id, s.name FROM user_skills us JOIN skills s ON s.id = us.skill_id`)) {
    if (g.nodes.has(`person:${r.user_id}`)) g.addEdge(`person:${r.user_id}`, skillNode(r.name), 'knows');
  }

  const expSkills = entitySkills(db, 'experience');
  for (const e of db.all('SELECT id, user_id, type, title, verified FROM mentor_experiences')) {
    if (!g.nodes.has(`person:${e.user_id}`)) continue;
    g.addNode({
      id: `experience:${e.id}`,
      type: 'experience',
      label: e.title,
      sub: e.type,
      verified: !!e.verified,
      link: `/mentors/${e.user_id}`,
    });
    g.addEdge(`person:${e.user_id}`, `experience:${e.id}`, EXP_VERB[e.type] ?? 'built');
    for (const s of expSkills.get(e.id) ?? []) g.addEdge(`experience:${e.id}`, skillNode(s), 'uses');
  }

  const kSkills = entitySkills(db, 'knowledge');
  for (const k of db.all(
    `SELECT id, author_id, type, title, verified, batch_year FROM knowledge_entries WHERE status = 'published'`,
  )) {
    g.addNode({
      id: `knowledge:${k.id}`,
      type: 'knowledge',
      label: k.title,
      sub: `${k.type}${k.batch_year ? ` · batch ${k.batch_year}` : ''}`,
      verified: !!k.verified,
      link: `/memory?entry=${k.id}`,
    });
    g.addEdge(`person:${k.author_id}`, `knowledge:${k.id}`, 'wrote');
    for (const s of kSkills.get(k.id) ?? []) g.addEdge(`knowledge:${k.id}`, skillNode(s), 'covers');
  }

  const oSkills = entitySkills(db, 'opportunity');
  for (const o of db.all(
    `SELECT id, owner_id, type, title, verified FROM opportunities WHERE status = 'open' AND deadline >= date('now')`,
  )) {
    g.addNode({
      id: `opportunity:${o.id}`,
      type: 'opportunity',
      label: o.title,
      sub: o.type,
      verified: !!o.verified,
      link: '/opportunities',
    });
    g.addEdge(`person:${o.owner_id}`, `opportunity:${o.id}`, 'posted');
    for (const s of oSkills.get(o.id) ?? []) g.addEdge(`opportunity:${o.id}`, skillNode(s), 'requires');
  }
  return g;
}

/**
 * Evidence that a senior can help with a skill, gathered through graph edges:
 * direct "knows" plus experiences that "use" the skill (verified ranked first).
 */
export function seniorsForSkills(g: CampusGraph, skills: string[], excludeId?: number) {
  const byPerson = new Map<string, { node: GNode; evidence: string[]; score: number }>();
  for (const s of skills) {
    const sid = `skill:${s}`;
    for (const e of g.neighbors(sid)) {
      const n = g.nodes.get(e.to)!;
      if (n.type === 'person' && n.verified !== null) {
        const p = byPerson.get(n.id) ?? { node: n, evidence: [], score: 0 };
        p.evidence.push(`knows ${s}`);
        p.score += 1;
        byPerson.set(n.id, p);
      }
      if (n.type === 'experience') {
        for (const pe of g.neighbors(n.id)) {
          const owner = g.nodes.get(pe.to)!;
          if (owner.type !== 'person') continue;
          const p = byPerson.get(owner.id) ?? { node: owner, evidence: [], score: 0 };
          p.evidence.push(`${n.sub} "${n.label}" uses ${s}${n.verified ? ' (verified)' : ' (self-reported)'}`);
          p.score += n.verified ? 2 : 1.5;
          byPerson.set(owner.id, p);
        }
      }
    }
  }
  return [...byPerson.values()]
    .filter((p) => p.node.id !== `person:${excludeId}`)
    .sort((a, b) => b.score - a.score || Number(b.node.verified) - Number(a.node.verified));
}
