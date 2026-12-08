import { Link } from 'react-router-dom';
import { Award, BookOpen, Briefcase, CalendarClock, Compass, EyeOff, Network, ShieldCheck, Target } from 'lucide-react';
import { Logo } from '../components/Layout';
import { DemoButtons } from './Auth';
import { useAuth } from '../lib/auth';
import { usePageTitle } from '../lib/usePageTitle';

const FEATURES = [
  {
    icon: Network,
    title: 'Campus Knowledge Graph',
    text: 'Students, skills, projects, internships, hackathons, campus knowledge and opportunities connected through real database relationships. Explore any node and see the path that links it to you.',
  },
  {
    icon: Target,
    title: 'Goal-to-Achievement Navigator',
    text: 'Enter a goal like “data analyst internship”. Get your skill gaps, a step-by-step roadmap, recommended projects, seniors who have used each skill, and matching opportunities.',
  },
  {
    icon: Briefcase,
    title: 'Opportunity Intelligence',
    text: 'Hackathons, internships, workshops and collaborations ranked by your skills, interests, year and eligibility, with the reasons and the requirements you are still missing.',
  },
  {
    icon: BookOpen,
    title: 'Campus Knowledge Memory',
    text: 'Internship experiences, interview tips, hackathon learnings and project docs preserved from graduating batches. Searchable, with verified and unverified entries clearly marked.',
  },
  {
    icon: Compass,
    title: 'Explainable mentor matching',
    text: 'Describe your need in plain words. A transparent weighted algorithm ranks seniors by skills, experience, branch and availability, and shows why.',
  },
  {
    icon: EyeOff,
    title: 'Anonymous questions',
    text: 'Ask "basic" doubts without revealing who you are. Questions are routed to seniors who guide in that area.',
  },
  {
    icon: CalendarClock,
    title: 'Structured sessions',
    text: 'Book real availability slots with double-booking protection. Both sides confirm completion.',
  },
  {
    icon: Award,
    title: 'Recognition for seniors',
    text: 'Credits, levels and badges earned only from confirmed sessions and genuine feedback.',
  },
];

export default function Landing() {
  usePageTitle('Campus mentorship and intelligence');
  const { meta } = useAuth();
  const w = meta?.matchWeights;
  return (
    <div className="min-h-screen bg-surface">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Logo />
        <nav aria-label="Account" className="flex gap-2">
          <Link to="/login" className="rounded-lg px-4 py-2 text-sm font-medium text-navy-900 hover:bg-slate-100">
            Log in
          </Link>
          <Link
            to="/register"
            className="rounded-lg bg-navy-900 px-4 py-2 text-sm font-medium text-white hover:bg-navy-800"
          >
            Get started
          </Link>
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-8 sm:px-6 lg:grid-cols-2 lg:pt-16">
          <div>
            <p className="mb-4 inline-flex rounded-full bg-accent-50 px-3 py-1 text-xs font-medium text-accent-700">
              Campus vertical · Campus Intelligence Network
            </p>
            <h1 className="text-4xl font-bold tracking-tight text-navy-900 sm:text-5xl">
              Find the right senior.
              <br />
              Get the right guidance.
              <br />
              <span className="text-brand-600">Grow together.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-slate-600">
              Campus knowledge is scattered across WhatsApp groups and lost when every batch graduates. SeniorBridge
              turns it into a connected intelligence network that helps students <em>discover knowledge</em>,{' '}
              <em>build the right skills</em> and <em>find opportunities</em>, guided by seniors who have done it
              before.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to="/register"
                className="rounded-lg bg-navy-900 px-5 py-3 text-sm font-semibold text-white hover:bg-navy-800"
              >
                Create a free account
              </Link>
              <a
                href="#how"
                className="rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-navy-900 hover:bg-slate-50"
              >
                How matching works
              </a>
            </div>
            <div className="mt-8 max-w-sm">
              <DemoButtons />
            </div>
          </div>

          <div
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
            aria-label="Example of a matching request"
          >
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">A junior writes</p>
            <blockquote className="mt-2 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
              "I'm a second-year computer science student. I know basic Python and want to learn machine learning. I'm
              interested in hackathons and want guidance for my first internship."
            </blockquote>
            <p className="mt-5 text-xs font-medium uppercase tracking-wide text-slate-500">SeniorBridge understands</p>
            <ul className="mt-2 flex flex-wrap gap-2 text-xs">
              {['Year 2', 'CSE', 'python', 'machine learning', 'AI & ML', 'Hackathons', 'Internships'].map((t) => (
                <li key={t} className="rounded-full bg-brand-50 px-2.5 py-1 font-medium text-brand-700">
                  {t}
                </li>
              ))}
            </ul>
            <p className="mt-5 text-sm text-slate-600">
              …then scores every available senior on a 0–100 compatibility scale and explains each recommendation. Try
              it with the junior demo.
            </p>
          </div>
        </section>

        <section aria-labelledby="features" className="bg-white py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 id="features" className="text-2xl font-semibold text-navy-900">
              Connected intelligence engines, not just a mentor directory
            </h2>
            <p className="mt-2 max-w-2xl text-slate-600">
              Pick a career goal and every engine works together: skill gaps → roadmap → campus knowledge → seniors
              found through the graph → opportunities. Each recommendation explains why it was made.
            </p>
            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, text }) => (
                <article key={title} className="rounded-2xl border border-slate-200 p-5">
                  <Icon className="h-6 w-6 text-accent-600" aria-hidden />
                  <h3 className="mt-3 font-semibold text-navy-900">{title}</h3>
                  <p className="mt-1 text-sm text-slate-600">{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="how" aria-labelledby="how-title" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 id="how-title" className="text-2xl font-semibold text-navy-900">
            Transparent matching formula
          </h2>
          <p className="mt-2 max-w-2xl text-slate-600">
            Compatibility = Σ (criterion weight × criterion score). Criteria you don't specify are left out and the rest
            re-normalised to 100. Unavailable mentors are excluded. A score shows how well a senior fits your request.
            It does not guarantee how good the mentorship will be.
          </p>
          {w && (
            <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {Object.entries(w).map(([k, v]) => (
                <li key={k} className="rounded-xl border border-slate-200 bg-white p-4">
                  <span className="text-2xl font-semibold text-navy-900">{v}%</span>
                  <span className="mt-1 block text-sm capitalize text-slate-600">
                    {k === 'experience' ? 'Internships & hackathons' : k}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-6 flex items-center gap-2 text-sm text-slate-600">
            <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden /> Portfolio entries reviewed by an
            administrator show a Verified badge and weigh slightly more.
          </p>
        </section>
      </main>
      <footer className="border-t border-slate-200 py-6 text-center text-xs text-slate-500">
        SeniorBridge · Built for the Hack2skill "Build Smarter Ecosystems" hackathon · Recognition is platform-issued,
        not official college credit.
      </footer>
    </div>
  );
}
