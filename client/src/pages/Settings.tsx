import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { post } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Alert, Button, Card, Field, Input, PageHeader, useAction } from '../components/ui';

export default function Settings() {
  const { user, logout, refresh } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const { busy, error, run } = useAction();

  return (
    <>
      <PageHeader title="Settings & account" />
      <div className="space-y-6">
        <Card>
          <h2 className="font-semibold text-navy-900">Account</h2>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-slate-500">Name</dt>
              <dd>{user?.name}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Email</dt>
              <dd>{user?.email}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Role</dt>
              <dd className="capitalize">{user?.role}</dd>
            </div>
          </dl>
          <Button
            variant="secondary"
            className="mt-4"
            onClick={async () => {
              await logout();
              navigate('/');
            }}
          >
            Log out
          </Button>
        </Card>
        <Card>
          <h2 className="font-semibold text-navy-900">Privacy</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
            <li>Your email is hidden from other users unless you turn on “Show my email” in your profile.</li>
            <li>
              Anonymous questions and requests hide your identity from other students. Administrators can only see who
              asked a question if it has been reported, and every such access is logged.
            </li>
            <li>Passwords are stored only as salted bcrypt hashes.</li>
          </ul>
        </Card>
        {user?.role !== 'admin' && (
          <Card className="!border-red-200">
            <h2 className="font-semibold text-red-800">Deactivate account</h2>
            <p className="mt-1 text-sm text-slate-700">
              Your name, email, bio, skills and availability are erased. Open requests and sessions are cancelled.
              Anonymous ratings stay so mentor scores remain accurate. This cannot be undone.
            </p>
            {user?.isDemo ? (
              <p className="mt-3 text-sm text-slate-500">Shared demo accounts cannot be deactivated.</p>
            ) : (
              <form
                className="mt-4 grid gap-3 sm:grid-cols-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(async () => {
                    await post('/profile/deactivate', { password });
                    await refresh();
                    navigate('/');
                  });
                }}
              >
                <Field label="Current password" required>
                  {(id) => (
                    <Input
                      id={id}
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  )}
                </Field>
                <Field label='Type "DEACTIVATE" to confirm' required>
                  {(id) => <Input id={id} value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />}
                </Field>
                <div className="sm:col-span-2">
                  <Alert>{error}</Alert>
                  <Button
                    type="submit"
                    variant="danger"
                    className="mt-2"
                    loading={busy}
                    disabled={confirmText !== 'DEACTIVATE' || !password}
                  >
                    Deactivate my account
                  </Button>
                </div>
              </form>
            )}
          </Card>
        )}
      </div>
    </>
  );
}
