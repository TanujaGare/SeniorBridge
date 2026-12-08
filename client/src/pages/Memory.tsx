import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookOpen, Search, ThumbsUp } from 'lucide-react';
import { post, useApi, useDebounced } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDate, titleCase } from '../lib/format';
import type { MemoryDetail, MemoryEntry } from '../lib/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  Empty,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  SkillChips,
  Spinner,
  TagInput,
  Textarea,
  useAction,
} from '../components/ui';
import { ReportButton } from './MentorDetail';
import { Trust } from './Navigator';

const TYPES = [
  'internship-experience',
  'interview-tips',
  'hackathon-learning',
  'project-doc',
  'resource',
  'placement-experience',
];

function Contribute({ onDone }: { onDone: () => void }) {
  const { meta } = useAuth();
  const [f, setF] = useState({
    type: 'internship-experience',
    title: '',
    body: '',
    organization: '',
    batchYear: String(new Date().getFullYear()),
    url: '',
    category: '',
  });
  const [skills, setSkills] = useState<string[]>([]);
  const { busy, error, run } = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await post('/intel/knowledge', {
        ...f,
        skills,
        batchYear: f.batchYear ? Number(f.batchYear) : null,
        category: f.category || null,
      });
      onDone();
    });
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Type" required>
          {(id) => (
            <Select id={id} value={f.type} onChange={set('type')}>
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  {titleCase(t)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Category">
          {(id) => (
            <Select id={id} value={f.category} onChange={set('category')}>
              <option value="">None</option>
              {meta?.categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <Field label="Title" required>
        {(id) => (
          <Input
            id={id}
            value={f.title}
            maxLength={150}
            onChange={set('title')}
            placeholder="e.g. My data analyst internship interview rounds"
          />
        )}
      </Field>
      <Field
        label="What should future students know?"
        hint="At least 40 characters. Rounds, questions, mistakes, resources, timelines."
        required
      >
        {(id, d) => (
          <Textarea id={id} aria-describedby={d} rows={6} value={f.body} maxLength={5000} onChange={set('body')} />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Company / event">
          {(id) => <Input id={id} value={f.organization} maxLength={80} onChange={set('organization')} />}
        </Field>
        <Field label="Batch year">
          {(id) => (
            <Input id={id} type="number" min={2000} max={2100} value={f.batchYear} onChange={set('batchYear')} />
          )}
        </Field>
        <Field label="Link (optional)">
          {(id) => (
            <Input id={id} type="url" value={f.url} maxLength={300} onChange={set('url')} placeholder="https://" />
          )}
        </Field>
      </div>
      <Field label="Skills covered" hint="Skills mentioned in your text are detected automatically too">
        {(id, d) => <TagInput id={id} aria-describedby={d} value={skills} onChange={setSkills} max={12} />}
      </Field>
      <Alert>{error}</Alert>
      <Button type="submit" loading={busy}>
        Publish to Campus Memory
      </Button>
      <p className="text-xs text-slate-500">Entries show as “Unverified” until a campus administrator reviews them.</p>
    </form>
  );
}

function EntryDetail({ id, onClose, onChange }: { id: number; onClose: () => void; onChange: () => void }) {
  const { data, error, loading, reload } = useApi<MemoryDetail>(`/intel/knowledge/${id}`);
  const helpful = useAction();
  return (
    <Modal open onClose={onClose} title={data?.entry.title ?? 'Campus Memory'}>
      {loading ? (
        <Spinner />
      ) : error || !data ? (
        <Alert>{error}</Alert>
      ) : (
        <div className="space-y-4">
          <p className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <Badge tone="purple">{titleCase(data.entry.type)}</Badge>
            <Trust verified={data.entry.verified} />
            by{' '}
            {data.entry.author.role === 'senior' ? (
              <Link to={`/mentors/${data.entry.author.id}`} className="underline">
                {data.entry.author.name}
              </Link>
            ) : (
              data.entry.author.name
            )}
            {data.entry.batchYear && ` · batch ${data.entry.batchYear}`}
            {data.entry.organization && ` · ${data.entry.organization}`} · {fmtDate(data.entry.createdAt)}
          </p>
          <p className="whitespace-pre-line text-sm text-slate-800">{data.entry.body}</p>
          {data.entry.url && (
            <a
              href={data.entry.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="text-sm text-brand-600 underline"
            >
              External link
            </a>
          )}
          <SkillChips skills={data.entry.skills} />
          <div className="flex flex-wrap items-center gap-3">
            {!data.entry.isMine && (
              <Button
                size="sm"
                variant={data.entry.myHelpful ? 'accent' : 'secondary'}
                loading={helpful.busy}
                onClick={() =>
                  helpful.run(async () => {
                    await post(`/intel/knowledge/${id}/helpful`);
                    await reload();
                    onChange();
                  })
                }
              >
                <ThumbsUp className="h-4 w-4" aria-hidden /> Helpful ({data.entry.helpful})
              </Button>
            )}
            <ReportButton targetType="knowledge" targetId={id} />
          </div>
          {data.related.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Related through the knowledge graph
              </p>
              <ul className="mt-2 space-y-1.5 text-sm">
                {data.related.map((n) => (
                  <li key={n.id}>
                    <Link
                      to={n.link ?? `/graph?node=${encodeURIComponent(n.id)}`}
                      onClick={onClose}
                      className="text-brand-700 underline"
                    >
                      {n.label}
                    </Link>{' '}
                    <span className="text-xs text-slate-500">
                      ({n.type}) · {n.path.slice(1, -1).join(' → ')}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Link
            to={`/graph?node=knowledge:${id}`}
            onClick={onClose}
            className="inline-block text-sm text-brand-600 underline"
          >
            Explore in the knowledge graph
          </Link>
        </div>
      )}
    </Modal>
  );
}

export default function Memory() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [contributing, setContributing] = useState(false);
  const searchTerm = useDebounced(q);
  const { data, error, loading, reload } = useApi<{ entries: MemoryEntry[] }>(
    `/intel/knowledge?q=${encodeURIComponent(searchTerm)}&type=${type}&verified=${verifiedOnly}`,
  );
  const entryId = Number(params.get('entry')) || null;
  const canContribute = user?.role === 'senior' || user?.role === 'admin';

  return (
    <>
      <PageHeader
        title="Campus Knowledge Memory"
        subtitle="Internship experiences, interview tips, hackathon learnings, project docs and resources preserved from seniors and graduating batches. Searchable for every future student."
        actions={canContribute && <Button onClick={() => setContributing(true)}>Share your knowledge</Button>}
      />
      <Card className="mb-6">
        <div className="grid gap-4 md:grid-cols-4">
          <div className="md:col-span-2">
            <Field label="Search">
              {(id) => (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
                  <Input
                    id={id}
                    className="pl-9"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="e.g. sql interview, data analyst, hackathon pitch"
                  />
                </div>
              )}
            </Field>
          </div>
          <Field label="Type">
            {(id) => (
              <Select id={id} value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">All types</option>
                {TYPES.map((t) => (
                  <option key={t} value={t}>
                    {titleCase(t)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={verifiedOnly}
              onChange={(e) => setVerifiedOnly(e.target.checked)}
            />{' '}
            Verified only
          </label>
        </div>
      </Card>

      {loading ? (
        <Spinner />
      ) : error ? (
        <Alert>{error}</Alert>
      ) : !data?.entries.length ? (
        <Empty title="Nothing found" icon={BookOpen}>
          Try a broader search
          {canContribute ? ', or be the first to share this knowledge' : ', or ask seniors in the Q&A'}.
        </Empty>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {data.entries.map((k) => (
            <li key={k.id}>
              <Card as="article" className="h-full">
                <p className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge tone="purple">{titleCase(k.type)}</Badge>
                  <Trust verified={k.verified} />
                  {k.batchYear && <span className="text-slate-500">Batch {k.batchYear}</span>}
                </p>
                <button
                  onClick={() => setParams({ entry: String(k.id) })}
                  className="mt-2 text-left font-semibold text-navy-900 hover:underline"
                >
                  {k.title}
                </button>
                <p className="mt-1 line-clamp-3 text-sm text-slate-600">{k.body}</p>
                <p className="mt-2 text-xs text-slate-500">
                  by {k.author.name}
                  {k.organization && ` · ${k.organization}`} · <ThumbsUp className="inline h-3 w-3" aria-hidden />{' '}
                  {k.helpful}
                </p>
                <div className="mt-2">
                  <SkillChips skills={k.skills} />
                </div>
                {q && k.reasons.length > 0 && (
                  <p className="mt-2 text-xs text-slate-600">
                    <span className="font-medium text-accent-700">Why it matched: </span>
                    {k.reasons.join(' · ')}
                  </p>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Modal open={contributing} onClose={() => setContributing(false)} title="Share knowledge with future batches">
        {contributing && (
          <Contribute
            onDone={() => {
              setContributing(false);
              void reload();
            }}
          />
        )}
      </Modal>
      {entryId && <EntryDetail id={entryId} onClose={() => setParams({})} onChange={reload} />}
    </>
  );
}
