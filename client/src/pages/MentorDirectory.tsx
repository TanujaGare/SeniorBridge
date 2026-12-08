import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi, useDebounced } from '../lib/api';
import { useAuth } from '../lib/auth';
import { yearLabel } from '../lib/format';
import type { MentorCard } from '../lib/types';
import {
  Alert,
  Badge,
  Card,
  Empty,
  Field,
  Input,
  PageHeader,
  Select,
  SkillChips,
  Spinner,
  Stars,
  VerifiedBadge,
} from '../components/ui';

export default function MentorDirectory() {
  const { meta } = useAuth();
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const searchTerm = useDebounced(q);
  const { data, error, loading } = useApi<{ mentors: MentorCard[] }>(
    `/mentors?q=${encodeURIComponent(searchTerm)}&category=${category}`,
  );

  return (
    <>
      <PageHeader
        title="Mentor directory"
        subtitle="Browse every active senior. Juniors get ranked, explained recommendations from “Find mentors”."
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <Field label="Search by name, skill or headline">
          {(id) => <Input id={id} value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. react" />}
        </Field>
        <Field label="Category">
          {(id) => (
            <Select id={id} value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All categories</option>
              {meta?.categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      {loading ? (
        <Spinner />
      ) : error ? (
        <Alert>{error}</Alert>
      ) : !data?.mentors.length ? (
        <Empty title="No mentors match these filters" />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {data.mentors.map((m) => (
            <li key={m.id}>
              <Card as="article" className="h-full">
                <div className="flex flex-wrap items-center gap-2">
                  <Link to={`/mentors/${m.id}`} className="text-lg font-semibold text-navy-900 hover:underline">
                    {m.name}
                  </Link>
                  {m.verified && <VerifiedBadge />}
                  {!m.available && <Badge tone="amber">Unavailable</Badge>}
                </div>
                <p className="text-sm text-slate-600">
                  {m.branch} · {yearLabel(m.year)} · {m.headline}
                </p>
                <p className="mt-1 flex gap-3 text-sm text-slate-600">
                  <Stars value={m.avgRating} /> <span>{m.completedSessions} sessions</span>
                </p>
                <div className="mt-3">
                  <SkillChips skills={m.skills} />
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
