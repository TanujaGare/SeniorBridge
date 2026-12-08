import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { post, useApi } from '../lib/api';
import { useAuth } from '../lib/auth';
import { timeAgo } from '../lib/format';
import type { Notification } from '../lib/types';
import { Alert, Button, Empty, PageHeader, Spinner } from '../components/ui';

export default function Notifications() {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useApi<{ notifications: Notification[] }>('/notifications');

  const open = async (n: Notification) => {
    if (!n.read) await post(`/notifications/${n.id}/read`).catch(() => undefined);
    if (n.link) navigate(n.link);
    else {
      await reload();
      await refresh();
    }
  };

  return (
    <>
      <PageHeader
        title="Notifications"
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              await post('/notifications/read-all');
              await reload();
              await refresh();
            }}
          >
            Mark all as read
          </Button>
        }
      />
      {loading ? (
        <Spinner />
      ) : error ? (
        <Alert>{error}</Alert>
      ) : !data?.notifications.length ? (
        <Empty title="You're all caught up" icon={Bell} />
      ) : (
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {data.notifications.map((n) => (
            <li key={n.id}>
              <button
                onClick={() => open(n)}
                className={`flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-slate-50 ${n.read ? '' : 'bg-brand-50/60'}`}
              >
                <span
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? 'bg-transparent' : 'bg-brand-600'}`}
                  aria-hidden
                />
                <span className="flex-1 text-sm text-slate-800">
                  {n.message}
                  {!n.read && <span className="sr-only"> (unread)</span>}
                </span>
                <span className="shrink-0 text-xs text-slate-500">{timeAgo(n.created_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
