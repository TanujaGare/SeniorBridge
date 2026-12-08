import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useApi, useDebounced } from '../lib/api';
import { useAuth } from '../lib/auth';
import { titleCase } from '../lib/format';
import type { GraphSearch, GraphView, RelatedNode } from '../lib/types';
import { Alert, Badge, Card, Input, PageHeader, Spinner, VerifiedBadge } from '../components/ui';

const TYPE_STYLE: Record<string, { color: string; label: string }> = {
  person: { color: '#2f51d6', label: 'People' },
  skill: { color: '#6a4ce0', label: 'Skills' },
  experience: { color: '#0f766e', label: 'Experiences' },
  knowledge: { color: '#b45309', label: 'Campus Memory' },
  opportunity: { color: '#be185d', label: 'Opportunities' },
};

function RadialGraph({ data, onSelect }: { data: GraphView; onSelect: (id: string) => void }) {
  const size = 560,
    c = size / 2;
  const layout = useMemo(() => {
    const pos = new Map<string, { x: number; y: number }>([[data.center.id, { x: c, y: c }]]);
    for (const depth of [1, 2]) {
      const ring = data.related.filter((n) => n.depth === depth);
      const r = depth === 1 ? 140 : 245;
      ring.forEach((n, i) => {
        const a = (2 * Math.PI * i) / Math.max(ring.length, 1) + (depth === 2 ? Math.PI / Math.max(ring.length, 1) : 0);
        pos.set(n.id, { x: c + r * Math.cos(a), y: c + r * Math.sin(a) });
      });
    }
    return pos;
  }, [data, c]);
  const all = [{ ...data.center, depth: 0 }, ...data.related];
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="h-auto w-full max-w-[560px]"
      role="group"
      aria-label={`Graph around ${data.center.label}: ${data.related.length} connected nodes. The same information is listed below.`}
    >
      {data.edges.map((e) => {
        const a = layout.get(e.from),
          b = layout.get(e.to);
        return a && b ? (
          <line key={`${e.from}-${e.to}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#cbd5e1" strokeWidth="1" />
        ) : null;
      })}
      {all.map((n) => {
        const p = layout.get(n.id);
        if (!p) return null;
        const r = n.depth === 0 ? 16 : n.depth === 1 ? 9 : 6;
        return (
          <g
            key={n.id}
            transform={`translate(${p.x},${p.y})`}
            className="cursor-pointer"
            role="button"
            tabIndex={0}
            aria-label={`Explore ${n.label} (${n.type})`}
            onClick={() => onSelect(n.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect(n.id);
              }
            }}
          >
            <circle
              r={r}
              fill={TYPE_STYLE[n.type].color}
              stroke="white"
              strokeWidth="2"
              opacity={n.depth === 2 ? 0.75 : 1}
            />
            {n.depth < 2 && (
              <text
                y={r + 12}
                textAnchor="middle"
                fontSize={n.depth === 0 ? 13 : 10}
                fill="#0f1b3d"
                fontWeight={n.depth === 0 ? 600 : 400}
              >
                {n.label.length > 22 ? `${n.label.slice(0, 21)}…` : n.label}
              </text>
            )}
            <title>{`${n.label} (${n.type})`}</title>
          </g>
        );
      })}
    </svg>
  );
}

export default function KnowledgeGraph() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const node = params.get('node') ?? (user ? `person:${user.id}` : 'skill:python');
  const searchTerm = useDebounced(q);
  const search = useApi<GraphSearch>(`/intel/graph/search?q=${encodeURIComponent(searchTerm)}`);
  const explore = useApi<GraphView>(`/intel/graph/explore?node=${encodeURIComponent(node)}`);
  const select = (id: string) => setParams({ node: id });
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [node]);

  const grouped = useMemo(() => {
    const g: Record<string, RelatedNode[]> = {};
    for (const n of explore.data?.related ?? []) (g[n.type] ??= []).push(n);
    return g;
  }, [explore.data]);

  return (
    <>
      <PageHeader
        title="Campus Knowledge Graph"
        subtitle={
          search.data
            ? `${Object.values(search.data.counts).reduce((a, b) => a + b, 0)} nodes and ${search.data.edgeCount} relationships built live from profiles, projects, internships, hackathons, Campus Memory and opportunities.`
            : 'Discover people, skills and knowledge through real relationships.'
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <label htmlFor="graph-q" className="text-sm font-medium">
            Search the graph
          </label>
          <div className="relative mt-1.5">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
            <Input
              id="graph-q"
              className="pl-9"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="sql, pytorch, Aditya, hackathon…"
            />
          </div>
          <ul className="mt-3 max-h-[28rem] space-y-1 overflow-y-auto">
            {search.data?.nodes.map((n) => (
              <li key={n.id}>
                <button
                  onClick={() => select(n.id)}
                  aria-current={n.id === node ? 'true' : undefined}
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50 ${n.id === node ? 'bg-brand-50' : ''}`}
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ background: TYPE_STYLE[n.type].color }}
                    aria-hidden
                  />
                  <span className="flex-1 truncate">{n.label}</span>
                  <span className="text-xs text-slate-500">
                    {n.type} · {n.connections}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <ul className="mt-4 flex flex-wrap gap-3 text-xs" aria-label="Legend">
            {Object.entries(TYPE_STYLE).map(([k, v]) => (
              <li key={k} className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: v.color }} aria-hidden />
                {v.label}
              </li>
            ))}
          </ul>
        </Card>

        <div className="space-y-6 lg:col-span-2">
          {explore.loading ? (
            <Spinner />
          ) : explore.error ? (
            <Alert>{explore.error} Pick a node from the search list.</Alert>
          ) : (
            explore.data && (
              <>
                <Card>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-slate-500">
                        {titleCase(explore.data.center.type)} · {explore.data.center.connections} direct links
                      </p>
                      <h2 className="text-lg font-semibold text-navy-900">{explore.data.center.label}</h2>
                      <p className="text-xs text-slate-500">{explore.data.center.sub}</p>
                    </div>
                    {explore.data.center.link && (
                      <Link to={explore.data.center.link} className="text-sm text-brand-600 underline">
                        Open
                      </Link>
                    )}
                  </div>
                  <div className="mt-2 flex justify-center">
                    <RadialGraph data={explore.data} onSelect={select} />
                  </div>
                  <p className="text-center text-xs text-slate-500">
                    Inner ring: directly connected. Outer ring: two steps away. Click any node to explore from it.
                  </p>
                </Card>
                {Object.entries(grouped).map(([type, nodes]) => (
                  <Card key={type}>
                    <h3 className="mb-3 font-semibold text-navy-900" style={{ color: TYPE_STYLE[type].color }}>
                      {TYPE_STYLE[type].label} ({nodes.length})
                    </h3>
                    <ul className="space-y-2.5">
                      {nodes.map((n) => (
                        <li key={n.id} className="text-sm">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              onClick={() => select(n.id)}
                              className="font-medium text-navy-900 underline decoration-slate-300 hover:decoration-navy-900"
                            >
                              {n.label}
                            </button>
                            {n.verified === true && <VerifiedBadge />}
                            {n.verified === false && <Badge>Unverified</Badge>}
                            {n.link && (
                              <Link to={n.link} className="text-xs text-brand-600 underline">
                                open
                              </Link>
                            )}
                          </div>
                          <p className="text-xs text-slate-500">
                            <span className="font-medium text-accent-700">Path: </span>
                            {n.path.join(' → ')}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </Card>
                ))}
              </>
            )
          )}
        </div>
      </div>
    </>
  );
}
