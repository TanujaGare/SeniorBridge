import { StrictMode, lazy, Suspense, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import './index.css';
import { AuthProvider, useAuth, type Role } from './lib/auth';
import Layout from './components/Layout';
import { usePageTitle } from './lib/usePageTitle';
import { Spinner } from './components/ui';
import Landing from './pages/Landing';
import { Login, Register } from './pages/Auth';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Match = lazy(() => import('./pages/Match'));
const Navigator = lazy(() => import('./pages/Navigator'));
const KnowledgeGraph = lazy(() => import('./pages/KnowledgeGraph'));
const Memory = lazy(() => import('./pages/Memory'));
const MentorDirectory = lazy(() => import('./pages/MentorDirectory'));
const MentorDetail = lazy(() => import('./pages/MentorDetail'));
const Requests = lazy(() => import('./pages/Requests'));
const RequestDetail = lazy(() => import('./pages/RequestDetail'));
const Sessions = lazy(() => import('./pages/Sessions'));
const Questions = lazy(() => import('./pages/Questions'));
const QuestionDetail = lazy(() => import('./pages/QuestionDetail'));
const Opportunities = lazy(() => import('./pages/Opportunities'));
const ManageOpportunities = lazy(() => import('./pages/ManageOpportunities'));
const Achievements = lazy(() => import('./pages/Achievements'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Profile = lazy(() => import('./pages/Profile'));
const Settings = lazy(() => import('./pages/Settings'));
const Admin = lazy(() => import('./pages/Admin'));

function Guard({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { user, ready } = useAuth();
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role))
    return <Navigate to={user.role === 'admin' ? '/admin' : '/dashboard'} replace />;
  return <>{children}</>;
}

function PublicOnly({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth();
  if (!ready) return <Spinner />;
  if (user) return <Navigate to={user.role === 'admin' ? '/admin' : '/dashboard'} replace />;
  return <>{children}</>;
}

function NotFound() {
  usePageTitle('Page not found');
  return (
    <div className="py-20 text-center">
      <h1 className="text-2xl font-semibold text-navy-900">Page not found</h1>
      <a href="/" className="mt-4 inline-block text-brand-600 underline">
        Go home
      </a>
    </div>
  );
}

const J: Role[] = ['junior'];
const S: Role[] = ['senior'];
const JS: Role[] = ['junior', 'senior'];

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={<Spinner />}>
          <Routes>
            <Route
              path="/"
              element={
                <PublicOnly>
                  <Landing />
                </PublicOnly>
              }
            />
            <Route
              path="/login"
              element={
                <PublicOnly>
                  <Login />
                </PublicOnly>
              }
            />
            <Route
              path="/register"
              element={
                <PublicOnly>
                  <Register />
                </PublicOnly>
              }
            />
            <Route
              element={
                <Guard>
                  <Layout />
                </Guard>
              }
            >
              <Route
                path="/dashboard"
                element={
                  <Guard roles={JS}>
                    <Dashboard />
                  </Guard>
                }
              />
              <Route
                path="/match"
                element={
                  <Guard roles={J}>
                    <Match />
                  </Guard>
                }
              />
              <Route
                path="/navigator"
                element={
                  <Guard roles={J}>
                    <Navigator />
                  </Guard>
                }
              />
              <Route path="/growth" element={<Navigate to="/navigator" replace />} />
              <Route path="/graph" element={<KnowledgeGraph />} />
              <Route path="/memory" element={<Memory />} />
              <Route path="/mentors" element={<MentorDirectory />} />
              <Route path="/mentors/:id" element={<MentorDetail />} />
              <Route
                path="/requests"
                element={
                  <Guard roles={JS}>
                    <Requests />
                  </Guard>
                }
              />
              <Route
                path="/requests/:id"
                element={
                  <Guard roles={JS}>
                    <RequestDetail />
                  </Guard>
                }
              />
              <Route
                path="/sessions"
                element={
                  <Guard roles={JS}>
                    <Sessions />
                  </Guard>
                }
              />
              <Route
                path="/questions"
                element={
                  <Guard roles={JS}>
                    <Questions />
                  </Guard>
                }
              />
              <Route path="/questions/:id" element={<QuestionDetail />} />
              <Route
                path="/opportunities"
                element={
                  <Guard roles={JS}>
                    <Opportunities />
                  </Guard>
                }
              />
              <Route
                path="/opportunities/manage"
                element={
                  <Guard roles={S}>
                    <ManageOpportunities />
                  </Guard>
                }
              />
              <Route path="/achievements" element={<Achievements />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route
                path="/profile"
                element={
                  <Guard roles={JS}>
                    <Profile />
                  </Guard>
                }
              />
              <Route path="/settings" element={<Settings />} />
              <Route
                path="/admin"
                element={
                  <Guard roles={['admin']}>
                    <Admin />
                  </Guard>
                }
              />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
