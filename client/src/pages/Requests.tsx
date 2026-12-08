import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../lib/api';
import { useAuth } from '../lib/auth';
import { timeAgo } from '../lib/format';
import type { MentorshipRequest } from '../lib/types';
import { Alert, Badge, Card, Empty, PageHeader, Spinner, StatusBadge } from '../components/ui';

const FILTERS = ['all', 'pending', 'accepted', 'scheduled', 'completed', 'rejected', 'cancelled'];

export default function Requests() {
  const { user } = useAuth();
  const [filter, setFilter] = useState('all');
  const { data, error, loading } = useApi<{ requests: MentorshipRequest[] }>('/requests');
  const isSenior = user?.role === 'senior';
  const list = (data?.requests ?? []).filter((r) => filter === 'all' || r.status === filter);

  return (
    <>
      <PageHeader
        title={isSenior ? 'Incoming requests' : 'My guidance requests'}
        subtitle={
          isSenior ? 'Requests from juniors whose needs match your profile.' : 'Track every request and its status.'
        }
        actions={
          !isSenior && (
            <Link to="/match" className="rounded-lg bg-navy-900 px-4 py-2 text-sm font-medium text-white">
              New request
            </Link>
          )
        }
      />
      <div role="tablist" aria-label="Filter by status" className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1 text-sm capitalize ${filter === f ? 'bg-navy-900 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'}`}
          >
            {f}
          </button>
        ))}
      </div>
      {loading ? (
        <Spinner />
      ) : error ? (
        <Alert>{error}</Alert>
      ) : list.length === 0 ? (
        <Empty title="No requests here">
          {isSenior ? (
            'New requests appear when juniors pick you from their matches.'
          ) : (
            <>
              Use{' '}
              <Link to="/match" className="underline">
                Find mentors
              </Link>{' '}
              to send your first request.
            </>
          )}
        </Empty>
      ) : (
        <ul className="space-y-3">
          {list.map((r) => (
            <li key={r.id}>
              <Card as="article" className="!p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <Link to={`/requests/${r.id}`} className="font-medium text-navy-900 hover:underline">
                      {r.title}
                    </Link>
                    <p className="text-sm text-slate-600">
                      {isSenior ? r.junior.name : `To ${r.mentor.name}`} · {r.category.name} · {timeAgo(r.createdAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {r.clarificationRequested && <Badge tone="amber">Clarification asked</Badge>}
                    {r.anonymous && <Badge tone="purple">Anonymous</Badge>}
                    {r.matchScore != null && <Badge tone="blue">{r.matchScore}% fit</Badge>}
                    <StatusBadge status={r.status} />
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
