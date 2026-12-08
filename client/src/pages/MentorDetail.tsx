import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Briefcase, Code2, Flag, Medal, Trophy } from 'lucide-react';
import { post, useApi } from '../lib/api';
import type { MentorProfileResponse } from '../lib/types';
import { useAuth } from '../lib/auth';
import { COMM_LABEL, fmtDate, fmtDateTime, titleCase, yearLabel } from '../lib/format';
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  SkillChips,
  Spinner,
  Stars,
  TagInput,
  Textarea,
  VerifiedBadge,
  useAction,
} from '../components/ui';

const EXP_ICON = {
  project: Code2,
  internship: Briefcase,
  hackathon: Trophy,
  certification: Medal,
  achievement: Medal,
} as Record<string, typeof Code2>;

export function ReportButton({
  targetType,
  targetId,
  label = 'Report',
}: {
  targetType: string;
  targetId: number;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const { busy, error, success, run } = useAction();
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-700"
      >
        <Flag className="h-3.5 w-3.5" aria-hidden /> {label}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Report to moderators">
        {success ? (
          <Alert kind="success">{success}</Alert>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void run(
                () => post('/reports', { targetType, targetId, reason }),
                'Thanks. An administrator will review this report.',
              );
            }}
          >
            <Field label="What is wrong?" required>
              {(id) => <Textarea id={id} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />}
            </Field>
            <Alert>{error}</Alert>
            <Button type="submit" variant="danger" loading={busy}>
              Submit report
            </Button>
          </form>
        )}
      </Modal>
    </>
  );
}

function RequestForm({ mentor, onDone }: { mentor: MentorProfileResponse['mentor']; onDone: (id: number) => void }) {
  const { meta } = useAuth();
  const [params] = useSearchParams();
  const firstCat = params.get('category') || mentor.categories[0]?.slug || '';
  const [form, setForm] = useState({
    title: '',
    description: params.get('text') ?? '',
    category: firstCat,
    commMethod: mentor.commMethods[0] ?? 'video-call',
    preferredTime: '',
    anonymous: false,
  });
  const [skills, setSkills] = useState<string[]>((params.get('skills') ?? '').split(',').filter(Boolean));
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const r = await post<{ id: number }>('/requests', { ...form, skills, mentorId: mentor.id });
      onDone(r.id);
    });
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Request title" required>
        {(id) => (
          <Input
            id={id}
            value={form.title}
            maxLength={120}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="e.g. Roadmap for my first ML internship"
          />
        )}
      </Field>
      <Field
        label="Describe your problem"
        hint="At least 20 characters. What have you tried? What do you want to achieve?"
        required
      >
        {(id, d) => (
          <Textarea
            id={id}
            aria-describedby={d}
            value={form.description}
            maxLength={2000}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Guidance category" required>
          {(id) => (
            <Select id={id} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {meta?.categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Communication method" required>
          {(id) => (
            <Select id={id} value={form.commMethod} onChange={(e) => setForm({ ...form, commMethod: e.target.value })}>
              {meta?.commMethods.map((c) => (
                <option key={c} value={c} disabled={!mentor.commMethods.includes(c)}>
                  {COMM_LABEL[c]}
                  {!mentor.commMethods.includes(c) ? ' (not offered)' : ''}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <Field label="Required skills">
        {(id) => <TagInput id={id} value={skills} onChange={setSkills} max={10} placeholder="python, dsa…" />}
      </Field>
      <Field label="Preferred availability (optional)">
        {(id) => (
          <Input
            id={id}
            value={form.preferredTime}
            maxLength={120}
            onChange={(e) => setForm({ ...form, preferredTime: e.target.value })}
            placeholder="e.g. weekday evenings"
          />
        )}
      </Field>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={form.anonymous}
          onChange={(e) => setForm({ ...form, anonymous: e.target.checked })}
          className="mt-1 h-4 w-4"
        />
        <span>
          Send anonymously{' '}
          <span className="block text-xs text-slate-500">
            Your name is hidden until the mentor accepts (they need to know who they are meeting).
          </span>
        </span>
      </label>
      <Alert>{error}</Alert>
      <Button type="submit" loading={busy}>
        Send request
      </Button>
    </form>
  );
}

export default function MentorDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [requestOpen, setRequestOpen] = useState(false);
  const { data, error, loading } = useApi<MentorProfileResponse>(`/mentors/${id}`);
  useEffect(() => {
    if (params.get('request') && user?.role === 'junior') setRequestOpen(true);
  }, [params, user]);

  if (loading) return <Spinner />;
  if (error || !data) return <Alert>{error}</Alert>;
  const m = data.mentor;
  const free = data.openings.filter((o) => !o.booked).slice(0, 8);

  return (
    <>
      <PageHeader
        title={m.name}
        subtitle={
          <>
            {m.branch} · {yearLabel(m.year)} · {m.headline}
          </>
        }
        actions={
          user?.role === 'junior' &&
          (m.available ? (
            <Button onClick={() => setRequestOpen(true)}>Request guidance</Button>
          ) : (
            <Badge tone="amber">Not accepting requests right now</Badge>
          ))
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <div className="flex flex-wrap items-center gap-3">
              {m.verified ? <VerifiedBadge label="Verified mentor profile" /> : <Badge>Profile not yet verified</Badge>}
              <Badge tone="purple">{data.level.name}</Badge>
              <Stars value={data.stats.avgRating} />{' '}
              <span className="text-sm text-slate-600">({data.stats.reviewCount} reviews)</span>
            </div>
            {m.bio && <p className="mt-3 text-sm text-slate-700">{m.bio}</p>}
            <h2 className="mt-4 text-sm font-semibold text-navy-900">Skills</h2>
            <div className="mt-2">
              <SkillChips skills={m.skills} />
            </div>
            <h2 className="mt-4 text-sm font-semibold text-navy-900">Guides in</h2>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {m.categories.map((c) => (
                <Badge key={c.slug} tone="blue">
                  {c.name}
                </Badge>
              ))}
            </div>
            <p className="mt-4 text-sm text-slate-600">
              Meets via: {m.commMethods.map((c: string) => COMM_LABEL[c]).join(', ')}
              {m.email && <> · Contact: {m.email}</>}
            </p>
          </Card>

          <Card>
            <h2 className="mb-3 font-semibold text-navy-900">Experience portfolio</h2>
            {m.experiences.length === 0 ? (
              <p className="text-sm text-slate-600">No entries yet.</p>
            ) : (
              <ul className="space-y-3">
                {m.experiences.map((e) => {
                  const Icon = EXP_ICON[e.type] ?? Code2;
                  return (
                    <li key={e.id} className="flex gap-3">
                      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-accent-600" aria-hidden />
                      <div>
                        <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-800">
                          {e.title} <Badge>{titleCase(e.type)}</Badge>
                          {e.verified ? (
                            <VerifiedBadge />
                          ) : (
                            <span className="text-xs text-slate-500">Self-reported</span>
                          )}
                        </p>
                        {e.description && <p className="text-sm text-slate-600">{e.description}</p>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card>
            <h2 className="mb-3 font-semibold text-navy-900">Feedback from juniors</h2>
            {data.ratingBreakdown?.helpfulness != null && (
              <p className="mb-3 text-xs text-slate-600">
                Averages: helpfulness {Number(data.ratingBreakdown.helpfulness).toFixed(1)} · relevance{' '}
                {Number(data.ratingBreakdown.relevance).toFixed(1)} · communication{' '}
                {Number(data.ratingBreakdown.communication).toFixed(1)}. Only mentees of completed sessions can review.
              </p>
            )}
            {data.reviews.length === 0 ? (
              <p className="text-sm text-slate-600">No reviews yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.reviews.map((r) => (
                  <li key={r.id} className="py-3">
                    <div className="flex items-center justify-between">
                      <Stars value={r.overall} />
                      <span className="text-xs text-slate-500">{fmtDate(r.created_at)}</span>
                    </div>
                    {r.comment && <p className="mt-1 text-sm text-slate-700">“{r.comment}”</p>}
                    {r.mentor_response && (
                      <p className="mt-1 border-l-2 border-brand-100 pl-3 text-sm text-slate-600">
                        Mentor: {r.mentor_response}
                      </p>
                    )}
                    <div className="mt-1">
                      <ReportButton targetType="feedback" targetId={r.id} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <h2 className="font-semibold text-navy-900">Mentorship record</h2>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-slate-500">Sessions</dt>
                <dd className="text-lg font-semibold">{data.stats.completedSessions}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Hours</dt>
                <dd className="text-lg font-semibold">{data.stats.hours}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Students</dt>
                <dd className="text-lg font-semibold">{data.stats.studentsGuided}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Credits</dt>
                <dd className="text-lg font-semibold">{data.stats.credits}</dd>
              </div>
            </dl>
            <ul className="mt-4 flex flex-wrap gap-1.5">
              {data.badges
                .filter((b) => b.earned)
                .map((b) => (
                  <li key={b.id}>
                    <Badge tone="purple">{b.name}</Badge>
                  </li>
                ))}
            </ul>
          </Card>
          <Card>
            <h2 className="font-semibold text-navy-900">Weekly availability</h2>
            <p className="mt-1 text-xs text-slate-500">
              Times shown in campus time (IST). Slots can be booked after a request is accepted.
            </p>
            {free.length === 0 ? (
              <p className="mt-3 text-sm text-slate-600">No open slots in the next 2 weeks.</p>
            ) : (
              <ul className="mt-3 space-y-1.5 text-sm">
                {free.map((o) => (
                  <li key={o.startsAt} className="rounded-lg bg-slate-50 px-3 py-1.5">
                    {fmtDateTime(o.startsAt)} · {o.durationMin} min
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <div className="flex justify-between">
            <Link to={user?.role === 'junior' ? '/match' : '/mentors'} className="text-sm text-brand-600 underline">
              Back
            </Link>
            <ReportButton targetType="user" targetId={m.id} label="Report profile" />
          </div>
        </div>
      </div>

      <Modal open={requestOpen} onClose={() => setRequestOpen(false)} title={`Request guidance from ${m.name}`}>
        <RequestForm mentor={m} onDone={(rid) => navigate(`/requests/${rid}?sent=1`)} />
      </Modal>
    </>
  );
}
