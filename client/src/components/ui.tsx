import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { AlertCircle, BadgeCheck, CheckCircle2, Inbox, Loader2, Star, X } from 'lucide-react';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-navy-900 text-white hover:bg-navy-800 shadow-sm',
  accent: 'bg-brand-600 text-white hover:bg-brand-700 shadow-sm',
  secondary: 'bg-white text-navy-900 border border-slate-300 hover:bg-slate-50',
  ghost: 'text-navy-800 hover:bg-slate-100',
  danger: 'bg-red-600 text-white hover:bg-red-700',
};

export function Button({
  variant = 'primary',
  loading,
  className,
  children,
  size = 'md',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; size?: 'sm' | 'md' }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:opacity-60 disabled:cursor-not-allowed',
        size === 'sm' ? 'px-3 py-1.5 text-sm' : 'px-4 py-2.5 text-sm',
        VARIANTS[variant],
        className,
      )}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export const Card = ({
  children,
  className,
  as: As = 'section',
}: {
  children: ReactNode;
  className?: string;
  as?: 'section' | 'article' | 'div';
}) => <As className={cx('rounded-2xl border border-slate-200 bg-white p-5 shadow-sm', className)}>{children}</As>;

const BADGE_TONES = {
  slate: 'bg-slate-100 text-slate-700',
  blue: 'bg-brand-50 text-brand-700',
  purple: 'bg-accent-50 text-accent-700',
  green: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-800',
  red: 'bg-red-50 text-red-700',
} as const;
export const Badge = ({
  children,
  tone = 'slate',
  className,
}: {
  children: ReactNode;
  tone?: keyof typeof BADGE_TONES;
  className?: string;
}) => (
  <span
    className={cx(
      'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium',
      BADGE_TONES[tone],
      className,
    )}
  >
    {children}
  </span>
);

export const STATUS_TONE: Record<string, keyof typeof BADGE_TONES> = {
  pending: 'amber',
  accepted: 'blue',
  scheduled: 'purple',
  completed: 'green',
  rejected: 'red',
  cancelled: 'slate',
  open: 'blue',
  answered: 'green',
  closed: 'slate',
  withdrawn: 'slate',
  resolved: 'green',
  dismissed: 'slate',
  hidden: 'red',
};
export const StatusBadge = ({ status }: { status: string }) => (
  <Badge tone={STATUS_TONE[status] ?? 'slate'}>{status[0].toUpperCase() + status.slice(1)}</Badge>
);

export const VerifiedBadge = ({ label = 'Verified' }: { label?: string }) => (
  <span
    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"
    title="Reviewed by a campus administrator"
  >
    <BadgeCheck className="h-4 w-4" aria-hidden /> {label}
  </span>
);

interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
  children: (id: string, describedBy?: string) => ReactNode;
  required?: boolean;
}
/** Lets the controls inside a Field expose its required/invalid state to assistive technology */
const FieldState = createContext<{ 'aria-required'?: boolean; 'aria-invalid'?: boolean }>({});
const useFieldState = () => useContext(FieldState);

export function Field({ label, hint, error, children, required }: FieldProps) {
  const id = useId();
  const hintId = hint || error ? `${id}-hint` : undefined;
  const state = { 'aria-required': required || undefined, 'aria-invalid': error ? true : undefined };
  return (
    <FieldState.Provider value={state}>
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-sm font-medium text-slate-800">
          {label}
          {required && (
            <span className="text-red-600" aria-hidden>
              {' '}
              *
            </span>
          )}
        </label>
        {children(id, hintId)}
        {(hint || error) && (
          <p
            id={hintId}
            role={error ? 'alert' : undefined}
            className={cx('text-xs', error ? 'text-red-700' : 'text-slate-500')}
          >
            {error ?? hint}
          </p>
        )}
      </div>
    </FieldState.Provider>
  );
}

const inputCls =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100';
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => (
  <input {...useFieldState()} {...p} className={cx(inputCls, p.className)} />
);
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea rows={4} {...useFieldState()} {...p} className={cx(inputCls, p.className)} />
);
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select {...useFieldState()} {...p} className={cx(inputCls, p.className)} />
);

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'success' | 'info'; children: ReactNode }) {
  if (!children) return null;
  const styles = {
    error: 'bg-red-50 text-red-800 border-red-200',
    success: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    info: 'bg-brand-50 text-navy-800 border-brand-100',
  }[kind];
  const Icon = kind === 'success' ? CheckCircle2 : AlertCircle;
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className={cx('flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm', styles)}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> <div>{children}</div>
    </div>
  );
}

export const Spinner = ({ label = 'Loading' }: { label?: string }) => (
  <div role="status" className="flex items-center justify-center gap-2 py-10 text-slate-500">
    <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> <span className="text-sm">{label}…</span>
  </div>
);

export const Empty = ({
  title,
  children,
  icon: Icon = Inbox,
}: {
  title: string;
  children?: ReactNode;
  icon?: typeof Inbox;
}) => (
  <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
    <Icon className="h-8 w-8 text-slate-400" aria-hidden />
    <p className="mt-3 font-medium text-slate-800">{title}</p>
    {children && <div className="mt-1 max-w-md text-sm text-slate-600">{children}</div>}
  </div>
);

export const PageHeader = ({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) => (
  <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
    <div>
      <h1 className="text-2xl font-semibold tracking-tight text-navy-900">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
  </header>
);

export function ScoreRing({ score, size = 64 }: { score: number; size?: number }) {
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  const color = score >= 75 ? '#059669' : score >= 55 ? '#2f51d6' : '#b45309';
  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${score}% compatibility`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#e2e8f0" strokeWidth="6" fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth="6"
          fill="none"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - score / 100)}
          strokeLinecap="round"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-sm font-semibold text-navy-900">
        {score}%
      </span>
    </div>
  );
}

export function Stars({ value, label }: { value: number | null; label?: string }) {
  if (value == null) return <span className="text-xs text-slate-500">No ratings yet</span>;
  return (
    <span
      className="inline-flex items-center gap-1 text-sm text-slate-700"
      aria-label={`${label ?? 'Rating'} ${value} out of 5`}
    >
      <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden /> {value.toFixed(1)}
    </span>
  );
}

/** Star rating as an ARIA radio group: one tab stop, arrow keys move and select (like native radios) */
export function StarInput({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const group = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    const next = step ? Math.min(5, Math.max(1, (value || 0) + step)) : e.key === 'Home' ? 1 : e.key === 'End' ? 5 : 0;
    if (!next) return;
    e.preventDefault();
    onChange(next);
    group.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next - 1]?.focus();
  };
  return (
    <fieldset>
      <legend className="text-sm font-medium text-slate-800">{label}</legend>
      <div ref={group} className="mt-1 flex gap-1" role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            tabIndex={n === (value || 1) ? 0 : -1}
            aria-label={`${n} star${n > 1 ? 's' : ''}`}
            onClick={() => onChange(n)}
            className="rounded p-0.5"
          >
            <Star
              className={cx('h-6 w-6', n <= value ? 'fill-amber-400 text-amber-400' : 'text-slate-300')}
              aria-hidden
            />
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Chip-style multi-value input for skills (Enter or comma adds) */
export function TagInput({
  value,
  onChange,
  placeholder,
  id,
  suggestions = [],
  max = 15,
  'aria-describedby': describedBy,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
  id?: string;
  suggestions?: string[];
  max?: number;
  'aria-describedby'?: string;
}) {
  const [draft, setDraft] = useState('');
  const add = (raw: string) => {
    const t = raw.trim().toLowerCase();
    if (t && !value.includes(t) && value.length < max && t.length <= 40) onChange([...value, t]);
    setDraft('');
  };
  const listId = useId();
  const fieldState = useFieldState();
  return (
    <div className="rounded-lg border border-slate-300 bg-white p-2 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-100">
      <div className="flex flex-wrap gap-1.5">
        {value.map((t) => (
          <span
            key={t}
            className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700"
          >
            {t}
            <button
              type="button"
              onClick={() => onChange(value.filter((x) => x !== t))}
              aria-label={`Remove ${t}`}
              className="rounded-full hover:text-brand-600"
            >
              <X className="h-3 w-3" aria-hidden />
            </button>
          </span>
        ))}
        <input
          {...fieldState}
          id={id}
          aria-describedby={describedBy}
          list={listId}
          value={draft}
          placeholder={value.length ? '' : placeholder}
          onChange={(e) => (e.target.value.endsWith(',') ? add(e.target.value.slice(0, -1)) : setDraft(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add(draft);
            }
            if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1));
          }}
          onBlur={() => draft && add(draft)}
          className="min-w-[8rem] flex-1 border-0 bg-transparent px-1 py-1 text-sm focus:outline-none"
        />
        <datalist id={listId}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </div>
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="modal-title"
      className="m-auto w-[min(36rem,calc(100vw-2rem))] rounded-2xl p-0 shadow-xl backdrop:bg-navy-950/50"
    >
      {open && (
        <div className="p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 id="modal-title" className="text-lg font-semibold text-navy-900">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="rounded p-1 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** Small hook for form submissions: tracks busy / error / success, never shows success on failure */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  // Stable identity so callers can safely list it in hook dependency arrays
  const run = useCallback(async (fn: () => Promise<unknown>, okMessage?: string) => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await fn();
      if (okMessage) setSuccess(okMessage);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, success, run, setError, setSuccess };
}

export const SkillChips = ({ skills, highlight = [] }: { skills: string[]; highlight?: string[] }) => (
  <ul className="flex flex-wrap gap-1.5" aria-label="Skills">
    {skills.map((s) => (
      <li
        key={s}
        className={cx(
          'rounded-full px-2.5 py-0.5 text-xs',
          highlight.includes(s)
            ? 'bg-emerald-50 font-medium text-emerald-700 ring-1 ring-emerald-200'
            : 'bg-slate-100 text-slate-700',
        )}
      >
        {s}
      </li>
    ))}
  </ul>
);

export { cx };
