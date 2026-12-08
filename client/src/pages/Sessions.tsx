import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock } from 'lucide-react';
import { post, useApi } from '../lib/api';
import { fmtDateTime } from '../lib/format';
import type { Session } from '../lib/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  Empty,
  Field,
  Modal,
  PageHeader,
  Spinner,
  StarInput,
  StatusBadge,
  Textarea,
  useAction,
} from '../components/ui';
import SlotPicker from '../components/SlotPicker';

function FeedbackForm({ session, onDone }: { session: Session; onDone: () => void }) {
  const [f, setF] = useState({ overall: 0, helpfulness: 0, relevance: 0, communication: 0, comment: '' });
  const { busy, error, run, setError } = useAction();
  const submit = () => {
    if ([f.overall, f.helpfulness, f.relevance, f.communication].some((n) => n === 0))
      return setError('Please rate all four aspects');
    void run(async () => {
      await post(`/sessions/${session.id}/feedback`, f);
      onDone();
    });
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <StarInput label="Overall" value={f.overall} onChange={(n) => setF({ ...f, overall: n })} />
        <StarInput label="Helpfulness" value={f.helpfulness} onChange={(n) => setF({ ...f, helpfulness: n })} />
        <StarInput label="Relevance of guidance" value={f.relevance} onChange={(n) => setF({ ...f, relevance: n })} />
        <StarInput label="Communication" value={f.communication} onChange={(n) => setF({ ...f, communication: n })} />
      </div>
      <Field label="Written feedback (optional)">
        {(id) => (
          <Textarea
            id={id}
            value={f.comment}
            maxLength={1000}
            onChange={(e) => setF({ ...f, comment: e.target.value })}
          />
        )}
      </Field>
      <Alert>{error}</Alert>
      <Button onClick={submit} loading={busy}>
        Submit feedback
      </Button>
      <p className="text-xs text-slate-500">
        One review per completed session. Mentors cannot edit or rate themselves.
      </p>
    </div>
  );
}

export default function Sessions() {
  const { data, error, loading, reload } = useApi<{ sessions: Session[] }>('/sessions');
  const [feedbackFor, setFeedbackFor] = useState<Session | null>(null);
  const [rescheduleFor, setRescheduleFor] = useState<Session | null>(null);
  const action = useAction();

  const confirm = (s: Session) =>
    action.run(async () => {
      const r = await post(`/sessions/${s.id}/confirm`);
      await reload();
      return r;
    }, 'Confirmation recorded. Once both participants confirm, the session is completed and credits are awarded.');

  if (loading) return <Spinner />;
  if (error) return <Alert>{error}</Alert>;
  const sessions = data?.sessions ?? [];
  const groups = {
    'Needs confirmation': sessions.filter((s) => s.status === 'scheduled' && s.started),
    Upcoming: sessions.filter((s) => s.status === 'scheduled' && !s.started).reverse(),
    Completed: sessions.filter((s) => s.status === 'completed'),
    Cancelled: sessions.filter((s) => s.status === 'cancelled'),
  };

  return (
    <>
      <PageHeader
        title="Sessions"
        subtitle="All times are campus time (IST). A session completes only when both mentor and junior confirm it happened."
      />
      <div className="mb-4 space-y-2">
        <Alert>{action.error}</Alert>
        <Alert kind="success">{action.success}</Alert>
      </div>
      {sessions.length === 0 && (
        <Empty title="No sessions yet" icon={CalendarClock}>
          Sessions appear after a mentor accepts a request and a slot is booked.{' '}
          <Link to="/requests" className="underline">
            View requests
          </Link>
        </Empty>
      )}
      {Object.entries(groups).map(
        ([title, list]) =>
          list.length > 0 && (
            <section key={title} className="mb-8" aria-labelledby={`h-${title}`}>
              <h2 id={`h-${title}`} className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
                {title}
              </h2>
              <ul className="space-y-3">
                {list.map((s) => {
                  const mine = s.role === 'mentor' ? s.mentorConfirmed : s.juniorConfirmed;
                  const theirs = s.role === 'mentor' ? s.juniorConfirmed : s.mentorConfirmed;
                  return (
                    <li key={s.id}>
                      <Card as="article" className="!p-4">
                        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                          <div>
                            <Link to={`/requests/${s.requestId}`} className="font-medium text-navy-900 hover:underline">
                              {s.title}
                            </Link>
                            <p className="text-sm text-slate-600">
                              {fmtDateTime(s.startsAt)} · {s.durationMin} min · {s.category} · with{' '}
                              {s.role === 'mentor' ? s.junior.name : s.mentor.name}
                            </p>
                            <div className="mt-1 flex flex-wrap gap-2">
                              <StatusBadge status={s.status} />
                              {s.status === 'scheduled' && s.started && (
                                <Badge tone={mine ? 'green' : 'amber'}>
                                  {mine ? 'You confirmed' : 'Awaiting your confirmation'}
                                </Badge>
                              )}
                              {s.status === 'scheduled' && s.started && (
                                <Badge tone={theirs ? 'green' : 'slate'}>
                                  {theirs ? 'Other side confirmed' : 'Other side pending'}
                                </Badge>
                              )}
                              {s.credits != null && <Badge tone="purple">+{s.credits} credits</Badge>}
                              {s.feedback && <Badge tone="green">Rated {s.feedback.overall}★</Badge>}
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {s.status === 'scheduled' && s.started && !mine && (
                              <Button size="sm" loading={action.busy} onClick={() => confirm(s)}>
                                Confirm it happened
                              </Button>
                            )}
                            {s.status === 'scheduled' && !s.started && (
                              <>
                                <Button size="sm" variant="secondary" onClick={() => setRescheduleFor(s)}>
                                  Reschedule
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="!text-red-700"
                                  loading={action.busy}
                                  onClick={() => {
                                    if (window.confirm('Cancel this session?'))
                                      void action.run(async () => {
                                        await post(`/sessions/${s.id}/cancel`);
                                        await reload();
                                      }, 'Session cancelled. You can book a new slot from the request.');
                                  }}
                                >
                                  Cancel
                                </Button>
                              </>
                            )}
                            {s.status === 'completed' && s.role === 'junior' && !s.feedback && (
                              <Button size="sm" variant="accent" onClick={() => setFeedbackFor(s)}>
                                Give feedback
                              </Button>
                            )}
                          </div>
                        </div>
                      </Card>
                    </li>
                  );
                })}
              </ul>
            </section>
          ),
      )}

      <Modal open={!!feedbackFor} onClose={() => setFeedbackFor(null)} title="How was your session?">
        {feedbackFor && (
          <FeedbackForm
            session={feedbackFor}
            onDone={() => {
              setFeedbackFor(null);
              void reload();
            }}
          />
        )}
      </Modal>
      <Modal open={!!rescheduleFor} onClose={() => setRescheduleFor(null)} title="Reschedule session">
        {rescheduleFor && (
          <SlotPicker
            mentorId={rescheduleFor.mentor.id}
            cta="Move session here"
            busy={action.busy}
            onPick={(o) =>
              void action.run(async () => {
                await post(`/sessions/${rescheduleFor.id}/reschedule`, o);
                setRescheduleFor(null);
                await reload();
              }, 'Session rescheduled')
            }
          />
        )}
        <div className="mt-3">
          <Alert>{action.error}</Alert>
        </div>
      </Modal>
    </>
  );
}
