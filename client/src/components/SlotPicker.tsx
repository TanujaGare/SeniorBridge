import { useState } from 'react';
import { useApi } from '../lib/api';
import { fmtDateTime } from '../lib/format';
import type { Opening } from '../lib/types';
import { Alert, Button, Spinner } from './ui';

/** Lists a mentor's concrete openings (next 14 days, IST) and lets the user pick one */
export default function SlotPicker({
  mentorId,
  onPick,
  busy,
  cta = 'Book this slot',
}: {
  mentorId: number;
  onPick: (o: { slotId: number; date: string }) => void;
  busy?: boolean;
  cta?: string;
}) {
  const { data, error, loading } = useApi<{ openings: Opening[] }>(`/mentors/${mentorId}/openings`);
  const [chosen, setChosen] = useState<string | null>(null);
  if (loading) return <Spinner label="Loading availability" />;
  if (error) return <Alert>{error}</Alert>;
  const openings = data?.openings ?? [];
  if (!openings.length)
    return <Alert kind="info">This mentor has no slots in the next two weeks. Ask them to add availability.</Alert>;
  const pick = openings.find((o) => o.startsAt === chosen);
  return (
    <div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-slate-800">Choose a time (IST)</legend>
        <div className="grid max-h-72 gap-2 overflow-y-auto sm:grid-cols-2">
          {openings.map((o) => (
            <label
              key={o.startsAt}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${o.booked ? 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400 line-through' : chosen === o.startsAt ? 'border-brand-500 bg-brand-50' : 'cursor-pointer border-slate-300 hover:bg-slate-50'}`}
            >
              <input
                type="radio"
                name="slot"
                disabled={o.booked}
                checked={chosen === o.startsAt}
                onChange={() => setChosen(o.startsAt)}
              />
              <span>
                {fmtDateTime(o.startsAt)} · {o.durationMin}m
                {o.booked && <span className="sr-only"> (already booked)</span>}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Button
        className="mt-4"
        disabled={!pick}
        loading={busy}
        onClick={() => pick && onPick({ slotId: pick.slotId, date: pick.date })}
      >
        {cta}
      </Button>
    </div>
  );
}
