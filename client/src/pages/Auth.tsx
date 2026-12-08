import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { GraduationCap, UserRound } from 'lucide-react';
import { post } from '../lib/api';
import { useAuth, type Role, type User } from '../lib/auth';
import { Alert, Button, Field, Input, Select, useAction } from '../components/ui';
import { Logo } from '../components/Layout';
import { usePageTitle } from '../lib/usePageTitle';

function AuthShell({ title, subtitle, children }: { title: string; subtitle: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-surface px-4 py-10">
      <main className="w-full max-w-md">
        <Link to="/" className="mb-8 flex justify-center">
          <Logo />
        </Link>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h1 className="text-xl font-semibold text-navy-900">{title}</h1>
          <p className="mb-6 mt-1 text-sm text-slate-600">{subtitle}</p>
          {children}
        </div>
      </main>
    </div>
  );
}

export function DemoButtons() {
  const { refresh, meta } = useAuth();
  const navigate = useNavigate();
  const { busy, error, run } = useAction();
  if (meta && !meta.demoMode) return null;
  const go = (role: Role) =>
    run(async () => {
      await post('/auth/demo', { role });
      await refresh();
      navigate(role === 'admin' ? '/admin' : '/dashboard');
    });
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">One-click demo (sample data)</p>
      <div className="grid grid-cols-3 gap-2">
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => go('junior')}>
          Junior
        </Button>
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => go('senior')}>
          Senior
        </Button>
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => go('admin')}>
          Admin
        </Button>
      </div>
      <Alert>{error}</Alert>
    </div>
  );
}

export function Login() {
  usePageTitle('Sign in');
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, run } = useAction();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const { user } = await post<{ user: User }>('/auth/login', { email, password });
      await refresh();
      navigate(user.role === 'admin' ? '/admin' : '/dashboard');
    });
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle={
        <>
          New here?{' '}
          <Link to="/register" className="font-medium text-brand-600 underline">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="College email" required>
          {(id) => (
            <Input
              id={id}
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Field>
        <Field label="Password" required>
          {(id) => (
            <Input
              id={id}
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        <Alert>{error}</Alert>
        <Button type="submit" loading={busy} className="w-full">
          Log in
        </Button>
      </form>
      <div className="mt-6 border-t border-slate-200 pt-5">
        <DemoButtons />
      </div>
    </AuthShell>
  );
}

export function Register() {
  usePageTitle('Create account');
  const { refresh, meta } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: '' as Role | '',
    branch: 'CSE',
    year: '2',
  });
  const { busy, error, run, setError } = useAction();
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!form.role) return setError('Choose whether you are joining as a junior or a senior');
    void run(async () => {
      await post('/auth/register', { ...form, year: Number(form.year) });
      await refresh();
      navigate('/profile?welcome=1');
    });
  };

  const RoleCard = ({
    role,
    title,
    text,
    icon: Icon,
  }: {
    role: Role;
    title: string;
    text: string;
    icon: typeof UserRound;
  }) => (
    <label
      className={`flex cursor-pointer gap-3 rounded-xl border p-3 transition-colors ${form.role === role ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-100' : 'border-slate-300 hover:bg-slate-50'}`}
    >
      <input
        type="radio"
        name="role"
        value={role}
        checked={form.role === role}
        onChange={set('role')}
        className="sr-only"
      />
      <Icon className="mt-0.5 h-5 w-5 text-navy-800" aria-hidden />
      <span>
        <span className="block text-sm font-semibold text-navy-900">{title}</span>
        <span className="text-xs text-slate-600">{text}</span>
      </span>
    </label>
  );

  return (
    <AuthShell
      title="Join SeniorBridge"
      subtitle={
        <>
          Already registered?{' '}
          <Link to="/login" className="font-medium text-brand-600 underline">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-800">
            I am joining as{' '}
            <span className="text-red-600" aria-hidden>
              *
            </span>
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <RoleCard role="junior" title="Junior" text="Find mentors, ask questions, join projects" icon={UserRound} />
            <RoleCard
              role="senior"
              title="Senior / Mentor"
              text="Guide juniors, earn recognition"
              icon={GraduationCap}
            />
          </div>
        </fieldset>
        <Field label="Full name" required>
          {(id) => <Input id={id} autoComplete="name" value={form.name} onChange={set('name')} />}
        </Field>
        <Field label="College email" required>
          {(id) => <Input id={id} type="email" autoComplete="email" value={form.email} onChange={set('email')} />}
        </Field>
        <Field label="Password" hint="At least 8 characters with a letter and a number" required>
          {(id, d) => (
            <Input
              id={id}
              aria-describedby={d}
              type="password"
              autoComplete="new-password"
              value={form.password}
              onChange={set('password')}
            />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Branch" required>
            {(id) => (
              <Select id={id} value={form.branch} onChange={set('branch')}>
                {meta?.branches.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Academic year" required>
            {(id) => (
              <Select id={id} value={form.year} onChange={set('year')}>
                {[1, 2, 3, 4, 5].map((y) => (
                  <option key={y} value={y}>
                    Year {y}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Alert>{error}</Alert>
        <Button type="submit" loading={busy} className="w-full">
          Create account
        </Button>
        <p className="text-xs text-slate-500">
          We only store what is needed for mentorship. Your email is hidden from other students unless you choose to
          show it.
        </p>
      </form>
    </AuthShell>
  );
}
