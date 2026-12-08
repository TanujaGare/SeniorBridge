import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase } from 'lucide-react';
import { post, useApi, useDebounced } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDate, titleCase } from '../lib/format';
import type { ListedOpportunity, MyApplication, Opportunity } from '../lib/types';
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
  ScoreRing,
  Select,
  SkillChips,
  Spinner,
  StatusBadge,
  Textarea,
  VerifiedBadge,
  useAction,
} from '../components/ui';
import { ReportButton } from './MentorDetail';

function ApplyModal({
  opp,
  onClose,
  onDone,
}: {
  opp: Pick<Opportunity, 'id' | 'title'>;
  onClose: () => void;
  onDone: () => void;
}) {
  const [message, setMessage] = useState('');
  const { busy, error, run } = useAction();
  return (
    <Modal open onClose={onClose} title={`Apply: ${opp.title}`}>
      <Field
        label="Why are you interested?"
        hint="Mention relevant skills or what you want to learn (10+ characters)"
        required
      >
        {(id, d) => (
          <Textarea
            id={id}
            aria-describedby={d}
            value={message}
            maxLength={800}
            onChange={(e) => setMessage(e.target.value)}
          />
        )}
      </Field>
      <div className="mt-3 space-y-2">
        <Alert>{error}</Alert>
        <Button
          loading={busy}
          onClick={() =>
            run(async () => {
              await post(`/opportunities/${opp.id}/apply`, { message });
              onDone();
            })
          }
        >
          Submit application
        </Button>
      </div>
    </Modal>
  );
}

export default function Opportunities() {
  const { user, meta } = useAuth();
  const isJunior = user?.role === 'junior';
  const [type, setType] = useState('');
  const [skill, setSkill] = useState('');
  const skillTerm = useDebounced(skill);
  const { data, error, loading, reload } = useApi<{ opportunities: ListedOpportunity[] }>(
    `/opportunities?type=${type}&skill=${encodeURIComponent(skillTerm)}`,
  );
  const apps = useApi<{ applications: MyApplication[] }>(isJunior ? '/opportunities/applications/mine' : null);
  const [applyTo, setApplyTo] = useState<ListedOpportunity | null>(null);
  const withdraw = useAction();

  return (
    <>
      <PageHeader
        title="Opportunities hub"
        subtitle={
          isJunior
            ? 'Hackathon teams, projects and learning groups posted by seniors, ranked by how well they fit your skills.'
            : 'Recruit collaborators and build communities.'
        }
        actions={
          !isJunior && (
            <Link
              to="/opportunities/manage"
              className="rounded-lg bg-navy-900 px-4 py-2 text-sm font-medium text-white"
            >
              Post & manage
            </Link>
          )
        }
      />
      <p className="mb-4 text-xs text-slate-500">
        Campus opportunities posted by seniors and the T&P cell. “Verified by campus” means an administrator reviewed
        the posting; unverified posts are student-run.
      </p>
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <Field label="Type">
          {(id) => (
            <Select id={id} value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">All types</option>
              {meta?.opportunityTypes.map((t) => (
                <option key={t} value={t}>
                  {titleCase(t)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Skill or keyword">
          {(id) => <Input id={id} value={skill} onChange={(e) => setSkill(e.target.value)} placeholder="e.g. python" />}
        </Field>
      </div>

      {loading ? (
        <Spinner />
      ) : error ? (
        <Alert>{error}</Alert>
      ) : !data?.opportunities.length ? (
        <Empty title="No open opportunities match" icon={Briefcase} />
      ) : (
        <ul className="space-y-4">
          {data.opportunities.map((o) => (
            <li key={o.id}>
              <Card as="article">
                <div className="flex flex-col gap-4 sm:flex-row">
                  {o.match && <ScoreRing score={o.match.score} size={56} />}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold text-navy-900">{o.title}</h2>
                      <Badge tone="purple">{titleCase(o.type)}</Badge>
                      {o.match && !o.match.eligible && <Badge tone="amber">Not eligible</Badge>}
                      {o.verified ? <VerifiedBadge label="Verified by campus" /> : <Badge>Unverified</Badge>}
                    </div>
                    <p className="text-sm text-slate-600">
                      by {o.owner.name} · deadline {fmtDate(o.deadline)} · {o.positions - o.accepted} of {o.positions}{' '}
                      position(s) open
                      {o.branchPref && ` · prefers ${o.branchPref}`}
                      {o.minYear && ` · year ${o.minYear}+`}
                    </p>
                    <p className="mt-2 text-sm text-slate-700">{o.description}</p>
                    <div className="mt-3">
                      <SkillChips skills={o.skills} highlight={o.match?.matchedSkills ?? []} />
                    </div>
                    {!!o.match?.reasons.length && (
                      <p className="mt-2 text-xs text-slate-600">
                        <span className="font-medium text-accent-700">Why it matches: </span>
                        {o.match.reasons.join('; ')}
                      </p>
                    )}
                    {!!o.match?.missingRequirements.length && (
                      <p className="mt-1 text-xs text-amber-800">
                        <span className="font-medium">Missing requirements: </span>
                        {o.match.missingRequirements.join(', ')}
                      </p>
                    )}
                    <div className="mt-2">
                      <ReportButton targetType="opportunity" targetId={o.id} />
                    </div>
                  </div>
                  <div className="shrink-0">
                    {isJunior &&
                      (o.myApplication && o.myApplication !== 'withdrawn' ? (
                        <StatusBadge status={o.myApplication} />
                      ) : (
                        <Button size="sm" disabled={!!o.match && !o.match.eligible} onClick={() => setApplyTo(o)}>
                          Apply
                        </Button>
                      ))}
                    {o.isOwner && <Badge tone="blue">Your post</Badge>}
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {isJunior && (
        <section className="mt-10" aria-labelledby="my-apps">
          <h2 id="my-apps" className="mb-3 font-semibold text-navy-900">
            My applications
          </h2>
          <Alert>{withdraw.error}</Alert>
          {!apps.data?.applications.length ? (
            <p className="text-sm text-slate-600">You haven't applied to anything yet.</p>
          ) : (
            <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
              {apps.data.applications.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                  <span>
                    <span className="font-medium">{a.title}</span>{' '}
                    <span className="text-slate-500">· {a.owner_name}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <StatusBadge status={a.status} />
                    {a.status === 'pending' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={withdraw.busy}
                        onClick={() =>
                          withdraw.run(async () => {
                            await post(`/opportunities/applications/${a.id}/withdraw`);
                            await Promise.all([apps.reload(), reload()]);
                          })
                        }
                      >
                        Withdraw
                      </Button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {applyTo && (
        <ApplyModal
          opp={applyTo}
          onClose={() => setApplyTo(null)}
          onDone={() => {
            setApplyTo(null);
            void reload();
            void apps.reload();
          }}
        />
      )}
    </>
  );
}
