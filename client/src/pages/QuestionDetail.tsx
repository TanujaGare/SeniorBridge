import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { post, useApi } from '../lib/api';
import { useAuth } from '../lib/auth';
import { timeAgo } from '../lib/format';
import type { QuestionDetailResponse } from '../lib/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  PageHeader,
  Spinner,
  StatusBadge,
  Textarea,
  useAction,
} from '../components/ui';
import { ReportButton } from './MentorDetail';

export default function QuestionDetail() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { data, error, loading, reload } = useApi<QuestionDetailResponse>(`/questions/${id}`);
  const [body, setBody] = useState('');
  const action = useAction();

  if (loading) return <Spinner />;
  if (error || !data) return <Alert>{error}</Alert>;
  const q = data.question;
  const canAnswer = user?.role === 'senior' || q.isMine;

  return (
    <>
      {params.get('routed') && (
        <div className="mb-4">
          <Alert kind="success">
            Question posted and routed to {params.get('routed')} senior(s) who guide in this area.
          </Alert>
        </div>
      )}
      <PageHeader
        title={q.title}
        subtitle={
          <>
            {q.askedBy} · {timeAgo(q.createdAt)}
          </>
        }
        actions={
          <>
            <Badge>{q.category.name}</Badge>
            <StatusBadge status={q.status} />
          </>
        }
      />
      <Card>
        <p className="whitespace-pre-line text-sm text-slate-700">{q.body}</p>
        {!q.isMine && (
          <div className="mt-3">
            <ReportButton targetType="question" targetId={q.id} />
          </div>
        )}
      </Card>

      <h2 className="mb-3 mt-8 font-semibold text-navy-900">{data.answers.length} answer(s)</h2>
      <ul className="space-y-3">
        {data.answers.map((a) => (
          <li key={a.id}>
            <Card as="article" className={`!p-4 ${a.author.isAsker ? '!bg-slate-50' : ''}`}>
              <p className="mb-1 flex items-center gap-2 text-xs text-slate-500">
                <span className="font-medium text-slate-700">{a.author.name}</span>
                {a.author.isAsker ? <Badge>Follow-up</Badge> : <Badge tone="blue">Senior</Badge>} ·{' '}
                {timeAgo(a.createdAt)}
              </p>
              <p className="whitespace-pre-line text-sm text-slate-700">{a.body}</p>
              {a.author.id && !a.author.isAsker && (
                <Link to={`/mentors/${a.author.id}`} className="mt-1 inline-block text-xs text-brand-600 underline">
                  View mentor profile
                </Link>
              )}
              {!a.isMine && (
                <div className="mt-2">
                  <ReportButton targetType="answer" targetId={a.id} />
                </div>
              )}
            </Card>
          </li>
        ))}
      </ul>

      {canAnswer ? (
        <Card className="mt-6">
          <Field label={q.isMine ? 'Post a follow-up' : 'Your answer'}>
            {(fid) => <Textarea id={fid} value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} />}
          </Field>
          <div className="mt-3 space-y-2">
            <Alert>{action.error}</Alert>
            <Button
              loading={action.busy}
              onClick={() =>
                action.run(async () => {
                  await post(`/questions/${q.id}/answers`, { body });
                  setBody('');
                  await reload();
                })
              }
            >
              {q.isMine ? 'Post follow-up' : 'Post answer'}
            </Button>
          </div>
        </Card>
      ) : (
        <p className="mt-6 text-sm text-slate-500">Only seniors can answer. The asker can post follow-ups.</p>
      )}
      <Link to="/questions" className="mt-6 inline-block text-sm text-brand-600 underline">
        Back to questions
      </Link>
    </>
  );
}
