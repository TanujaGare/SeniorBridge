import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, CircleDashed, CircleAlert, Flag } from 'lucide-react';
import { api, post } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Alert, Button, Card, Field, PageHeader, TagInput, useAction } from '../components/ui';

export default function Growth() {
  const { meta } = useAuth();
  const [goal, setGoal] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [result, setResult] = useState<any>(null);
  const [message, setMessage] = useState<string | null>(null);
  const { busy, error, run } = useAction();

  // Pre-fill from the student's profile
  useEffect(() => {
    api('/profile').then((p) => { setSkills(p.skills); if (p.goal) setGoal(p.goal); }).catch(() => undefined);
  }, []);

  const analyze = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const r = await post('/insights/skill-gap', { goal, skills });
      setResult(r.result);
      setMessage(r.result ? null : r.message);
    });
  };

  const findMentorsLink = result
    ? `/match?skills=${encodeURIComponent(result.missing.map((m: any) => m.skill.split(' / ')[0]).join(','))}`
    : '/match';

  return (
    <>
      <PageHeader title="Skill-gap planner" subtitle="Compare your current skills with a career goal. Requirements come from a transparent, predefined skill map, not live industry data." />
      <Card>
        <form onSubmit={analyze} className="grid gap-4 md:grid-cols-2">
          <Field label="Your goal" hint="Pick a goal or type one (e.g. “data analyst internship”)" required>
            {(id, d) => (
              <>
                <input id={id} aria-describedby={d} list="goal-list" value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={200}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100" />
                <datalist id="goal-list">{meta?.goals.map((g) => <option key={g.id} value={g.label} />)}</datalist>
              </>
            )}
          </Field>
          <Field label="Your current skills">{(id) => <TagInput id={id} value={skills} onChange={setSkills} placeholder="python, sql…" max={30} />}</Field>
          <div className="md:col-span-2">
            <Alert>{error}</Alert>
            <Button type="submit" loading={busy} className="mt-2">Analyse my skill gap</Button>
          </div>
        </form>
      </Card>

      {message && <div className="mt-6"><Alert kind="info">{message} Available goals: {meta?.goals.map((g) => g.label).join(', ')}.</Alert></div>}

      {result && (
        <section className="mt-6 grid gap-6 lg:grid-cols-3" aria-live="polite">
          <Card className="lg:col-span-1">
            <h2 className="font-semibold text-navy-900">{result.goal.label}</h2>
            <p className="mt-4 text-4xl font-bold text-navy-900">{result.coverage}%</p>
            <p className="text-sm text-slate-600">readiness based on required skills</p>
            <div className="mt-3 h-2 rounded-full bg-slate-100" role="progressbar" aria-valuenow={result.coverage} aria-valuemin={0} aria-valuemax={100} aria-label="Readiness">
              <div className="h-2 rounded-full bg-brand-600" style={{ width: `${result.coverage}%` }} />
            </div>
            <h3 className="mt-6 flex items-center gap-2 text-sm font-semibold text-navy-900"><Flag className="h-4 w-4" aria-hidden /> Milestones</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">{result.milestones.map((m: string) => <li key={m}>{m}</li>)}</ul>
            {result.missing.length > 0 && (
              <Link to={findMentorsLink} className="mt-6 inline-block rounded-lg bg-navy-900 px-4 py-2 text-sm font-medium text-white">Find mentors for my gaps</Link>
            )}
          </Card>
          <Card className="lg:col-span-2">
            <h2 className="mb-3 font-semibold text-navy-900">Skill breakdown</h2>
            <ul className="space-y-3">
              {result.missing.map((m: any) => (
                <li key={m.skill} className="flex gap-3"><CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden />
                  <div><p className="text-sm font-medium text-slate-800">Learn: {m.skill}</p><p className="text-xs text-slate-600">{m.why}</p></div></li>
              ))}
              {result.partial.map((m: any) => (
                <li key={m.skill} className="flex gap-3"><CircleDashed className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" aria-hidden />
                  <div><p className="text-sm font-medium text-slate-800">Strengthen: {m.skill} <span className="font-normal text-slate-500">(related: you know {m.via})</span></p><p className="text-xs text-slate-600">{m.why}</p></div></li>
              ))}
              {result.have.map((m: any) => (
                <li key={m.skill} className="flex gap-3"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden />
                  <div><p className="text-sm font-medium text-slate-800">You have: {m.skill}</p><p className="text-xs text-slate-600">{m.why}</p></div></li>
              ))}
            </ul>
          </Card>
        </section>
      )}
      {!result && !message && meta && (
        <p className="mt-6 text-sm text-slate-600">Supported goals: {meta.goals.map((g) => g.label).join(' · ')}</p>
      )}
    </>
  );
}
