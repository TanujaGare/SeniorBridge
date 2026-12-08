import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { EyeOff, MessageCircleQuestion } from 'lucide-react';
import { post, useApi } from '../lib/api';
import { useAuth } from '../lib/auth';
import { timeAgo } from '../lib/format';
import type { QuestionSummary } from '../lib/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  Empty,
  Field,
  Input,
  PageHeader,
  Select,
  Spinner,
  StatusBadge,
  Textarea,
  useAction,
} from '../components/ui';

function AskForm() {
  const { meta } = useAuth();
  const navigate = useNavigate();
  const [f, setF] = useState({ title: '', body: '', category: 'general', anonymous: true });
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const r = await post<{ id: number; routedTo: number }>('/questions', f);
      navigate(`/questions/${r.id}?routed=${r.routedTo}`);
    });
  };
  return (
    <Card>
      <h2 className="flex items-center gap-2 font-semibold text-navy-900">
        <EyeOff className="h-5 w-5 text-accent-600" aria-hidden /> Ask without hesitation
      </h2>
      <p className="mb-4 text-sm text-slate-600">
        Anonymous questions never show your name to other students or seniors. Moderators can only see identity for
        reported content, and every such access is logged.
      </p>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Question" required>
          {(id) => (
            <Input
              id={id}
              value={f.title}
              maxLength={150}
              onChange={(e) => setF({ ...f, title: e.target.value })}
              placeholder="e.g. Is it okay to start DSA in second year?"
            />
          )}
        </Field>
        <Field label="Details" required>
          {(id) => (
            <Textarea
              id={id}
              rows={3}
              value={f.body}
              maxLength={2000}
              onChange={(e) => setF({ ...f, body: e.target.value })}
            />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category">
            {(id) => (
              <Select id={id} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
                {meta?.categories.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={f.anonymous}
              onChange={(e) => setF({ ...f, anonymous: e.target.checked })}
            />{' '}
            Post anonymously
          </label>
        </div>
        <Alert>{error}</Alert>
        <Button type="submit" loading={busy}>
          Post question
        </Button>
      </form>
    </Card>
  );
}

export default function Questions() {
  const { user, meta } = useAuth();
  const isSenior = user?.role === 'senior';
  const [scope, setScope] = useState(isSenior ? 'forMe' : 'all');
  const [category, setCategory] = useState('');
  const query = `/questions?category=${category}${scope === 'mine' ? '&mine=true' : ''}${scope === 'forMe' ? '&forMe=true' : ''}`;
  const { data, error, loading } = useApi<{ questions: QuestionSummary[] }>(query);
  const scopes = isSenior
    ? [
        ['forMe', 'In my categories'],
        ['all', 'All questions'],
      ]
    : [
        ['all', 'All questions'],
        ['mine', 'My questions'],
      ];

  return (
    <>
      <PageHeader
        title={isSenior ? 'Questions from juniors' : 'Ask seniors'}
        subtitle={
          isSenior
            ? 'Questions are routed to you based on your guidance categories.'
            : 'Quick doubts answered by experienced seniors.'
        }
      />
      <div className="grid gap-6 lg:grid-cols-5">
        {!isSenior && (
          <div className="lg:col-span-2">
            <AskForm />
          </div>
        )}
        <section className={isSenior ? 'lg:col-span-5' : 'lg:col-span-3'} aria-label="Questions">
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <div role="tablist" className="flex gap-2">
              {scopes.map(([k, label]) => (
                <button
                  key={k}
                  role="tab"
                  aria-selected={scope === k}
                  onClick={() => setScope(k)}
                  className={`rounded-full px-3 py-1 text-sm ${scope === k ? 'bg-navy-900 text-white' : 'bg-white ring-1 ring-slate-200'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <Select
              aria-label="Filter by category"
              className="!w-auto"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">All categories</option>
              {meta?.categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          {loading ? (
            <Spinner />
          ) : error ? (
            <Alert>{error}</Alert>
          ) : !data?.questions.length ? (
            <Empty title="No questions yet" icon={MessageCircleQuestion} />
          ) : (
            <ul className="space-y-3">
              {data.questions.map((q) => (
                <li key={q.id}>
                  <Card as="article" className="!p-4">
                    <Link to={`/questions/${q.id}`} className="font-medium text-navy-900 hover:underline">
                      {q.title}
                    </Link>
                    <p className="mt-1 line-clamp-2 text-sm text-slate-600">{q.body}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <StatusBadge status={q.status} />
                      <Badge>{q.category.name}</Badge>
                      <span>
                        {q.askedBy} · {timeAgo(q.createdAt)} · {q.answerCount} answer(s)
                      </span>
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
