import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Award,
  Bell,
  BookOpen,
  Briefcase,
  Network,
  CalendarClock,
  Compass,
  GraduationCap,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircleQuestion,
  Settings,
  Shield,
  Target,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth, type Role } from '../lib/auth';
import { Badge } from './ui';
import { usePageTitle } from '../lib/usePageTitle';

interface NavItem {
  to: string;
  label: string;
  icon: typeof Bell;
  roles: Role[];
}
const NAV: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['junior', 'senior'] },
  { to: '/admin', label: 'Admin console', icon: Shield, roles: ['admin'] },
  { to: '/navigator', label: 'Goal Navigator', icon: Target, roles: ['junior'] },
  { to: '/graph', label: 'Knowledge Graph', icon: Network, roles: ['junior', 'senior', 'admin'] },
  { to: '/memory', label: 'Campus Memory', icon: BookOpen, roles: ['junior', 'senior', 'admin'] },
  { to: '/match', label: 'Find mentors', icon: Compass, roles: ['junior'] },
  { to: '/mentors', label: 'Mentor directory', icon: GraduationCap, roles: ['senior', 'admin'] },
  { to: '/requests', label: 'Requests', icon: Inbox, roles: ['junior', 'senior'] },
  { to: '/sessions', label: 'Sessions', icon: CalendarClock, roles: ['junior', 'senior'] },
  { to: '/questions', label: 'Ask seniors', icon: MessageCircleQuestion, roles: ['junior', 'senior'] },
  { to: '/opportunities', label: 'Opportunities', icon: Briefcase, roles: ['junior', 'senior'] },
  { to: '/achievements', label: 'Recognition', icon: Award, roles: ['junior', 'senior', 'admin'] },
  { to: '/notifications', label: 'Notifications', icon: Bell, roles: ['junior', 'senior', 'admin'] },
  { to: '/profile', label: 'My profile', icon: UserIcon, roles: ['junior', 'senior'] },
  { to: '/settings', label: 'Settings', icon: Settings, roles: ['junior', 'senior', 'admin'] },
];

export const Logo = ({ light }: { light?: boolean }) => (
  <span
    className={`flex items-center gap-2 text-lg font-semibold tracking-tight ${light ? 'text-white' : 'text-navy-900'}`}
  >
    <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
      <rect width="32" height="32" rx="8" fill={light ? '#26386f' : '#0f1b3d'} />
      <path d="M6 21c3-6 7-9 10-9s7 3 10 9" stroke="#8ea8ff" strokeWidth="3" fill="none" strokeLinecap="round" />
      <circle cx="16" cy="12" r="3" fill="#b9a6ff" />
    </svg>
    <span>
      SeniorBridge
      <span
        className={`block text-[10px] font-medium uppercase tracking-wider ${light ? 'text-slate-400' : 'text-slate-500'}`}
      >
        Campus Intelligence Network
      </span>
    </span>
  </span>
);

export default function Layout() {
  const { user, logout, refresh } = useAuth();
  const [open, setOpen] = useState(false);
  // Escape closes the mobile menu, like a native dialog
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const location = useLocation();
  const navigate = useNavigate();

  // Close the mobile menu on navigation; refresh the unread badge at most every 30 seconds
  const lastRefresh = useRef(Date.now());
  useEffect(() => {
    setOpen(false);
    if (Date.now() - lastRefresh.current > 30_000) {
      lastRefresh.current = Date.now();
      void refresh();
    }
  }, [location.pathname, refresh]);

  // Title the page after its nav entry (longest matching prefix, so /requests/12 is "Requests")
  const current = NAV.filter((n) => location.pathname.startsWith(n.to)).sort((a, b) => b.to.length - a.to.length)[0];
  usePageTitle(current?.label);
  // After client-side navigation, move focus to the new page so screen readers announce it
  const mainRef = useRef<HTMLElement>(null);
  const firstPath = useRef(location.pathname);
  useEffect(() => {
    if (location.pathname !== firstPath.current) mainRef.current?.focus();
  }, [location.pathname]);

  if (!user) return null;
  const items = NAV.filter((n) => n.roles.includes(user.role));

  const nav = (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-1">
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${isActive ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'}`
          }
        >
          <Icon className="h-4 w-4" aria-hidden />
          <span className="flex-1">{label}</span>
          {to === '/notifications' && !!user.unread && (
            <span className="rounded-full bg-accent-600 px-2 text-xs text-white" aria-label={`${user.unread} unread`}>
              {user.unread}
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  );

  const footer = (
    <div className="mt-6 border-t border-white/10 pt-4">
      <p className="truncate text-sm font-medium text-white">{user.name}</p>
      <p className="mb-3 flex items-center gap-2 text-xs capitalize text-slate-400">
        {user.role}
        {user.isDemo && (
          <Badge tone="purple" className="!py-0">
            Demo
          </Badge>
        )}
      </p>
      <button
        onClick={async () => {
          await logout();
          navigate('/');
        }}
        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-white/5 hover:text-white"
      >
        <LogOut className="h-4 w-4" aria-hidden /> Log out
      </button>
    </div>
  );

  return (
    <div className="min-h-screen lg:flex">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2"
      >
        Skip to content
      </a>
      <aside className="hidden w-64 shrink-0 flex-col bg-navy-900 p-4 lg:flex lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto">
        <Link to="/dashboard" className="mb-6 px-2">
          <Logo light />
        </Link>
        {nav}
        {footer}
      </aside>

      <div className="sticky top-0 z-30 flex items-center justify-between bg-navy-900 px-4 py-3 lg:hidden">
        <Link to="/dashboard">
          <Logo light />
        </Link>
        <button
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          aria-expanded={open}
          className="rounded-lg p-2 text-white"
        >
          <Menu className="h-6 w-6" aria-hidden />
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-navy-950/60" aria-hidden onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col overflow-y-auto bg-navy-900 p-4">
            <div className="mb-6 flex items-center justify-between px-2">
              <Logo light />
              <button onClick={() => setOpen(false)} aria-label="Close menu" className="rounded-lg p-1 text-white">
                <X className="h-6 w-6" aria-hidden />
              </button>
            </div>
            {nav}
            {footer}
          </div>
        </div>
      )}

      <main
        id="main"
        ref={mainRef}
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-10 fade-in focus:outline-none"
        key={location.pathname}
      >
        {user.isDemo && (
          <p className="mb-4 rounded-lg bg-accent-50 px-3 py-2 text-xs text-accent-700">
            You are using a shared <strong>demo account</strong>. All people and records are fictional sample data.
          </p>
        )}
        <Outlet />
      </main>
    </div>
  );
}
