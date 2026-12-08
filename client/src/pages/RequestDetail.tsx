import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, post, put, useApi } from '../lib/api';
import { useAuth } from '../lib/auth';
import { COMM_LABEL, fmtDateTime, timeAgo, yearLabel } from '../lib/format';
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  PageHeader,
  Select,
  SkillChips,
  Spinner,
  StatusBadge,
  Textarea,
  useAction,
} from '../components/ui';
import type { MatchResponse, MatchedMentor, MentorshipRequest } from '../lib/types';
import SlotPicker from '../components/SlotPicker';

function MentorActions({ r, reload }: { r: MentorshipRequest; reload: () => void }) {
  const [note, setNote] = useState('');
  const [mode, setMode] = useState<'none' | 'clarify' | 'redirect' | 'reject'>('none');
  const [suggested, setSuggested] = useState('');
  const [mentors, setMentors] = useState<MatchedMentor[]>([]);
  const { busy, error, run } = useAction();
  const act = (action: string, extra: object = {}) =>
    run(async () => {
      await post(`/requests/${r.id}/respond`, { action, note, ...extra });
      reload();
    });

  const openRedirect = async () => {
    setMode('redirect');
    // Suggest mentors the engine ranks for this request's skills/category
    const m = await post<Pick<MatchResponse, 'results'>>('/mentors/match', {
      skills: r.skills,
      categories: [r.category.slug],
      useProfile: false,
      limit: 6,
    }).catch(() => ({ results: [] as MatchedMentor[] }));
    setMentors(m.results.filter((x) => x.mentor.id !== r.mentor.id));
  };

  return (
    <Card>
      <h2 className="font-semibold text-navy-900">Respond</h2>
      <Field label="Note to the junior (optional)">
        {(id) => (
          <Textarea
            id={id}
            rows={3}
            value={note}
            maxLength={500}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Happy to help! Please bring your current resume."
          />
        )}
      </Field>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button loading={busy && mode === 'none'} onClick={() => act('accept')}>
          Accept
        </Button>
        <Button variant="secondary" onClick={() => setMode('clarify')}>
          Ask for clarification
        </Button>
        <Button variant="secondary" onClick={openRedirect}>
          Suggest another mentor
        </Button>
        <Button variant="ghost" className="!text-red-700" onClick={() => setMode('reject')}>
          Decline
        </Button>
      </div>
      {mode === 'clarify' && (
        <div className="mt-4 space-y-2">
          <p className="text-sm text-slate-600">Write what you need to know in the note above, then send.</p>
          <Button loading={busy} onClick={() => act('clarify')} disabled={note.trim().length < 2}>
            Send clarification request
          </Button>
        </div>
      )}
      {mode === 'reject' && (
        <div className="mt-4">
          <Button variant="danger" loading={busy} onClick={() => act('reject')}>
            Confirm decline
          </Button>
        </div>
      )}
      {mode === 'redirect' && (
        <div className="mt-4 space-y-2">
          <Field label="Suggest a better-fit mentor">
            {(id) => (
              <Select id={id} value={suggested} onChange={(e) => setSuggested(e.target.value)}>
                <option value="">Select a mentor</option>
                {mentors.map((x) => (
                  <option key={x.mentor.id} value={x.mentor.id}>
                    {x.mentor.name} ({x.score}% fit)
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Button
            loading={busy}
            disabled={!suggested}
            onClick={() => act('redirect', { suggestedMentorId: Number(suggested) })}
          >
            Suggest & close request
          </Button>
        </div>
      )}
      <div className="mt-3">
        <Alert>{error}</Alert>
      </div>
    </Card>
  );
}

export default function RequestDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [params] = useSearchParams();
  const { data, error, loading, reload } = useApi<{ request: MentorshipRequest }>(`/requests/${id}`);
  const [edit, setEdit] = useState('');
  const action = useAction();

  if (loading) return <Spinner />;
  if (error || !data) return <Alert>{error}</Alert>;
  const r = data.request;
  const isMentor = user?.id === r.mentor.id;
  const isJunior = !isMentor;
  const open = ['pending', 'accepted', 'scheduled'].includes(r.status);

  const book = (o: { slotId: number; date: string }) =>
    action.run(async () => {
      await post('/sessions', { requestId: r.id, ...o });
      await reload();
    }, 'Session booked! Both of you have been notified.');

  return (
    <>
      {params.get('sent') && r.status === 'pending' && (
        <div className="mb-4">
          <Alert kind="success">Request sent. The mentor has been notified.</Alert>
        </div>
      )}
      <PageHeader
        title={r.title}
        subtitle={
          <>
            {r.category.name} · created {timeAgo(r.createdAt)}
          </>
        }
        actions={<StatusBadge status={r.status} />}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <p className="whitespace-pre-line text-sm text-slate-700">{r.description}</p>
            {r.skills.length > 0 && (
              <div className="mt-4">
                <SkillChips skills={r.skills} />
              </div>
            )}
            <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="inline text-slate-500">Communication: </dt>
                <dd className="inline">{COMM_LABEL[r.commMethod]}</dd>
              </div>
              {r.preferredTime && (
                <div>
                  <dt className="inline text-slate-500">Preferred time: </dt>
                  <dd className="inline">{r.preferredTime}</dd>
                </div>
              )}
              {r.matchScore != null && (
                <div>
                  <dt className="inline text-slate-500">Compatibility at request time: </dt>
                  <dd className="inline">{r.matchScore}%</dd>
                </div>
              )}
            </dl>
          </Card>

          {r.mentorNote && (
            <Alert kind={r.clarificationRequested ? 'info' : 'success'}>
              <strong>{r.clarificationRequested ? 'Mentor asked for clarification: ' : 'Mentor note: '}</strong>
              {r.mentorNote}
            </Alert>
          )}
          {r.suggestedMentor && (
            <Alert kind="info">
              The mentor suggested{' '}
              <Link to={`/mentors/${r.suggestedMentor.id}`} className="font-medium underline">
                {r.suggestedMentor.name}
              </Link>{' '}
              as a better fit.
            </Alert>
          )}

          {isJunior && r.status === 'pending' && r.clarificationRequested && (
            <Card>
              <h2 className="font-semibold text-navy-900">Add details</h2>
              <Field label="Updated description">
                {(fid) => (
                  <Textarea
                    id={fid}
                    defaultValue={r.description}
                    onChange={(e) => setEdit(e.target.value)}
                    maxLength={2000}
                  />
                )}
              </Field>
              <Button
                className="mt-3"
                loading={action.busy}
                onClick={() =>
                  action.run(async () => {
                    await put(`/requests/${r.id}`, { description: edit || r.description });
                    await reload();
                  }, 'Details sent to the mentor')
                }
              >
                Send update
              </Button>
            </Card>
          )}

          {isMentor && r.status === 'pending' && <MentorActions r={r} reload={reload} />}

          {r.status === 'accepted' && (
            <Card>
              <h2 className="mb-1 font-semibold text-navy-900">Schedule the session</h2>
              <p className="mb-4 text-sm text-slate-600">
                Pick one of {isMentor ? 'your' : `${r.mentor.name}'s`} available slots. Double booking is prevented
                automatically.
              </p>
              <SlotPicker mentorId={r.mentor.id} onPick={book} busy={action.busy} />
            </Card>
          )}
          {r.session && (
            <Card>
              <h2 className="font-semibold text-navy-900">Session</h2>
              <p className="mt-1 text-sm text-slate-700">
                {fmtDateTime(r.session.startsAt)} · <StatusBadge status={r.session.status} />
              </p>
              <Link to="/sessions" className="mt-2 inline-block text-sm text-brand-600 underline">
                Manage in Sessions
              </Link>
            </Card>
          )}
          <Alert>{action.error}</Alert>
          <Alert kind="success">{action.success}</Alert>
        </div>

        <div className="space-y-6">
          <Card>
            <h2 className="font-semibold text-navy-900">{isMentor ? 'From' : 'Mentor'}</h2>
            {isMentor ? (
              <p className="mt-1 text-sm">
                {r.junior.name}
                {r.junior.branch && (
                  <>
                    {' '}
                    · {r.junior.branch} · {yearLabel(r.junior.year)}
                  </>
                )}
                {r.anonymous && r.status === 'pending' && (
                  <span className="mt-1 block text-xs text-slate-500">Identity is revealed if you accept.</span>
                )}
              </p>
            ) : (
              <Link to={`/mentors/${r.mentor.id}`} className="mt-1 block text-sm font-medium text-brand-600 underline">
                {r.mentor.name}
              </Link>
            )}
            {r.anonymous && (
              <Badge tone="purple" className="mt-2">
                Sent anonymously
              </Badge>
            )}
          </Card>
          {open && (
            <Button
              variant="secondary"
              className="w-full"
              loading={action.busy}
              onClick={() => {
                if (confirm('Cancel this request? Any scheduled session will also be cancelled.'))
                  void action.run(async () => {
                    await api(`/requests/${r.id}/cancel`, { method: 'POST', body: {} });
                    await reload();
                  });
              }}
            >
              Cancel request
            </Button>
          )}
          <Link to="/requests" className="block text-sm text-brand-600 underline">
            Back to requests
          </Link>
        </div>
      </div>
    </>
  );
}
