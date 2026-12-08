import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { del, post, put, useApi } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { Experience, ProfileData, Slot } from '../lib/types';
import { COMM_LABEL, DAYS, titleCase } from '../lib/format';
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  PageHeader,
  Select,
  Spinner,
  TagInput,
  Textarea,
  VerifiedBadge,
  useAction,
} from '../components/ui';

function BasicProfile({ p, onSaved }: { p: ProfileData; onSaved: () => void }) {
  const { meta, refresh } = useAuth();
  const [f, setF] = useState({
    name: p.name,
    branch: p.branch ?? 'CSE',
    year: String(p.year ?? 1),
    bio: p.bio,
    goal: p.goal ?? '',
    showEmail: p.showEmail,
  });
  const [skills, setSkills] = useState<string[]>(p.skills);
  const [interests, setInterests] = useState<string[]>(p.interests);
  const { busy, error, success, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await put('/profile', { ...f, year: Number(f.year), skills, interests });
      await refresh();
      onSaved();
    }, 'Profile saved');
  };
  return (
    <Card>
      <h2 className="mb-4 font-semibold text-navy-900">Student profile</h2>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Name" required>
            {(id) => (
              <Input id={id} value={f.name} maxLength={60} onChange={(e) => setF({ ...f, name: e.target.value })} />
            )}
          </Field>
          <Field label="Branch">
            {(id) => (
              <Select id={id} value={f.branch} onChange={(e) => setF({ ...f, branch: e.target.value })}>
                {meta?.branches.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Year">
            {(id) => (
              <Select id={id} value={f.year} onChange={(e) => setF({ ...f, year: e.target.value })}>
                {[1, 2, 3, 4, 5].map((y) => (
                  <option key={y} value={y}>
                    Year {y}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Field label="About you">
          {(id) => (
            <Textarea
              id={id}
              rows={3}
              value={f.bio}
              maxLength={600}
              onChange={(e) => setF({ ...f, bio: e.target.value })}
            />
          )}
        </Field>
        <Field label="Skills" hint="Press Enter after each skill. Used for matching and the skill-gap planner.">
          {(id, d) => <TagInput id={id} aria-describedby={d} value={skills} onChange={setSkills} max={30} />}
        </Field>
        {p.role === 'junior' && (
          <>
            <Field label="Interests">
              {(id) => (
                <TagInput
                  id={id}
                  value={interests}
                  onChange={setInterests}
                  max={30}
                  placeholder="machine learning, hackathons…"
                />
              )}
            </Field>
            <Field label="Career goal" hint="e.g. Data analyst internship. Powers your skill-gap plan.">
              {(id, d) => (
                <Input
                  id={id}
                  aria-describedby={d}
                  list="goals"
                  value={f.goal}
                  maxLength={200}
                  onChange={(e) => setF({ ...f, goal: e.target.value })}
                />
              )}
            </Field>
            <datalist id="goals">
              {meta?.goals.map((g) => (
                <option key={g.id} value={g.label} />
              ))}
            </datalist>
          </>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={f.showEmail}
            onChange={(e) => setF({ ...f, showEmail: e.target.checked })}
          />{' '}
          Show my email on my public profile
        </label>
        <Alert>{error}</Alert>
        <Alert kind="success">{success}</Alert>
        <Button type="submit" loading={busy}>
          Save profile
        </Button>
      </form>
    </Card>
  );
}

function MentorSettings({ m, onSaved }: { m: NonNullable<ProfileData['mentor']>; onSaved: () => void }) {
  const { meta } = useAuth();
  const [f, setF] = useState({
    headline: m.headline,
    available: m.available,
    maxActive: String(m.maxActive),
    commMethods: m.commMethods,
    categories: m.categories,
  });
  const { busy, error, success, run } = useAction();
  const toggle = (k: 'commMethods' | 'categories', v: string) =>
    setF({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] });
  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-navy-900">Mentor settings</h2>
        {m.verified ? <VerifiedBadge label="Verified by admin" /> : <Badge>Awaiting admin verification</Badge>}
      </div>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await put('/profile/mentor', { ...f, maxActive: Number(f.maxActive) });
            onSaved();
          }, 'Mentor settings saved');
        }}
      >
        <Field label="Headline">
          {(id) => (
            <Input
              id={id}
              value={f.headline}
              maxLength={120}
              onChange={(e) => setF({ ...f, headline: e.target.value })}
              placeholder="e.g. ML projects · SIH finalist"
            />
          )}
        </Field>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Guidance categories</legend>
          <div className="flex flex-wrap gap-2">
            {meta?.categories.map((c) => (
              <label
                key={c.slug}
                className={`cursor-pointer rounded-full px-3 py-1 text-sm ring-1 ${f.categories.includes(c.slug) ? 'bg-brand-50 text-brand-700 ring-brand-500' : 'ring-slate-300'}`}
              >
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={f.categories.includes(c.slug)}
                  onChange={() => toggle('categories', c.slug)}
                />
                {c.name}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Communication methods</legend>
          <div className="flex flex-wrap gap-4">
            {meta?.commMethods.map((c) => (
              <label key={c} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={f.commMethods.includes(c)}
                  onChange={() => toggle('commMethods', c)}
                />
                {COMM_LABEL[c]}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Max active mentees" hint="Matching lowers your availability score as you approach this">
            {(id, d) => (
              <Input
                id={id}
                aria-describedby={d}
                type="number"
                min={1}
                max={20}
                value={f.maxActive}
                onChange={(e) => setF({ ...f, maxActive: e.target.value })}
              />
            )}
          </Field>
          <label className="flex items-center gap-2 self-center text-sm">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={f.available}
              onChange={(e) => setF({ ...f, available: e.target.checked })}
            />{' '}
            Accepting new requests
          </label>
        </div>
        <Alert>{error}</Alert>
        <Alert kind="success">{success}</Alert>
        <Button type="submit" loading={busy}>
          Save mentor settings
        </Button>
      </form>
    </Card>
  );
}

function Portfolio({ experiences, onChange }: { experiences: Experience[]; onChange: () => void }) {
  const [f, setF] = useState({ type: 'project', title: '', description: '' });
  const { busy, error, run } = useAction();
  return (
    <Card>
      <h2 className="font-semibold text-navy-900">Experience portfolio</h2>
      <p className="mb-4 text-sm text-slate-600">
        Projects, internships and hackathons improve your match scores. Entries start as self-reported until an
        administrator verifies them.
      </p>
      <ul className="mb-4 divide-y divide-slate-100">
        {experiences.map((e) => (
          <li key={e.id} className="flex items-start justify-between gap-3 py-2">
            <div className="text-sm">
              <span className="font-medium">{e.title}</span> <Badge>{titleCase(e.type)}</Badge>{' '}
              {e.verified ? <VerifiedBadge /> : <span className="text-xs text-slate-500">Self-reported</span>}
              {e.description && <p className="text-slate-600">{e.description}</p>}
            </div>
            <button
              onClick={() =>
                run(async () => {
                  await del(`/profile/experiences/${e.id}`);
                  onChange();
                })
              }
              aria-label={`Delete ${e.title}`}
              className="rounded p-1 text-slate-500 hover:text-red-600"
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="grid gap-3 sm:grid-cols-4"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await post('/profile/experiences', f);
            setF({ ...f, title: '', description: '' });
            onChange();
          });
        }}
      >
        <Field label="Type">
          {(id) => (
            <Select id={id} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
              {['project', 'internship', 'hackathon', 'certification', 'achievement'].map((t) => (
                <option key={t} value={t}>
                  {titleCase(t)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Title">
          {(id) => (
            <Input id={id} value={f.title} maxLength={100} onChange={(e) => setF({ ...f, title: e.target.value })} />
          )}
        </Field>
        <div className="sm:col-span-2">
          <Field label="Description (mention technologies)">
            {(id) => (
              <Input
                id={id}
                value={f.description}
                maxLength={500}
                onChange={(e) => setF({ ...f, description: e.target.value })}
              />
            )}
          </Field>
        </div>
        <div className="sm:col-span-4">
          <Alert>{error}</Alert>
          <Button type="submit" size="sm" loading={busy} className="mt-2">
            Add entry
          </Button>
        </div>
      </form>
    </Card>
  );
}

function Availability({ slots, onChange }: { slots: Slot[]; onChange: () => void }) {
  const [f, setF] = useState({ dayOfWeek: '1', startTime: '18:00', durationMin: '60' });
  const { busy, error, run } = useAction();
  return (
    <Card>
      <h2 className="font-semibold text-navy-900">Weekly availability (IST)</h2>
      <p className="mb-4 text-sm text-slate-600">
        Juniors can book these recurring slots once you accept their request. Booked slots can't be double-booked.
      </p>
      {slots.length === 0 ? (
        <Alert kind="info">No slots yet. Add at least one so juniors can book sessions with you.</Alert>
      ) : (
        <ul className="mb-4 flex flex-wrap gap-2">
          {slots.map((s) => (
            <li key={s.id} className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-sm">
              {DAYS[s.day_of_week]} {s.start_time} · {s.duration_min}m
              <button
                onClick={() =>
                  run(async () => {
                    await del(`/profile/slots/${s.id}`);
                    onChange();
                  })
                }
                aria-label={`Remove ${DAYS[s.day_of_week]} ${s.start_time} slot`}
                className="text-slate-500 hover:text-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="grid gap-3 sm:grid-cols-4"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await post('/profile/slots', {
              dayOfWeek: Number(f.dayOfWeek),
              startTime: f.startTime,
              durationMin: Number(f.durationMin),
            });
            onChange();
          });
        }}
      >
        <Field label="Day">
          {(id) => (
            <Select id={id} value={f.dayOfWeek} onChange={(e) => setF({ ...f, dayOfWeek: e.target.value })}>
              {DAYS.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Start time">
          {(id) => (
            <Input
              id={id}
              type="time"
              step={900}
              value={f.startTime}
              onChange={(e) => setF({ ...f, startTime: e.target.value })}
            />
          )}
        </Field>
        <Field label="Duration">
          {(id) => (
            <Select id={id} value={f.durationMin} onChange={(e) => setF({ ...f, durationMin: e.target.value })}>
              {[30, 45, 60].map((d) => (
                <option key={d} value={d}>
                  {d} min
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="self-end">
          <Button type="submit" size="sm" loading={busy}>
            Add slot
          </Button>
        </div>
      </form>
      <div className="mt-2">
        <Alert>{error}</Alert>
      </div>
    </Card>
  );
}

export default function Profile() {
  const { data, error, loading, reload } = useApi<ProfileData>('/profile');
  const [params] = useSearchParams();
  const [welcome, setWelcome] = useState(false);
  useEffect(() => {
    setWelcome(!!params.get('welcome'));
  }, [params]);
  if (loading && !data) return <Spinner />;
  if (error || !data) return <Alert>{error}</Alert>;
  return (
    <>
      {welcome && (
        <div className="mb-4">
          <Alert kind="success">
            Account created! Complete your profile.{' '}
            {data.role === 'senior'
              ? 'Add categories, portfolio entries and availability so juniors can find you.'
              : 'Add your skills and goal to get better matches.'}
          </Alert>
        </div>
      )}
      <PageHeader title="My profile" subtitle={data.email} />
      <div className="space-y-6">
        <BasicProfile p={data} onSaved={reload} />
        {data.mentor && (
          <>
            <MentorSettings m={data.mentor} onSaved={reload} />
            <Portfolio experiences={data.experiences ?? []} onChange={reload} />
            <Availability slots={data.slots ?? []} onChange={reload} />
          </>
        )}
      </div>
    </>
  );
}
