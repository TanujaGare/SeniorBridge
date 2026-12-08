import express, { type ErrorRequestHandler } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { DB } from './db.ts';
import { HttpError, loadUser } from './http.ts';
import { authRoutes } from './routes/auth.ts';
import { profileRoutes } from './routes/profile.ts';
import { insightRoutes, mentorRoutes } from './routes/mentors.ts';
import { requestRoutes } from './routes/requests.ts';
import { feedbackRoutes, sessionRoutes } from './routes/sessions.ts';
import { questionRoutes, reportRoutes } from './routes/community.ts';
import { opportunityRoutes } from './routes/opportunities.ts';
import { adminRoutes } from './routes/admin.ts';
import { dashboardRoutes, metaRoutes, notificationRoutes, rewardRoutes } from './routes/platform.ts';
import { intelligenceRoutes } from './routes/intelligence.ts';

export function createApp(db: DB, opts: { staticDir?: string } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          // No 'unsafe-inline': the build emits external CSS, and React sets style props through the CSSOM
          styleSrc: ["'self'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:'],
          scriptSrc: ["'self'"],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );
  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    next();
  });
  app.use(express.json({ limit: '50kb' }));
  app.use(cookieParser());
  app.use((req, _res, next) => {
    req.db = db;
    next();
  });

  // CSRF defence: state-changing API calls must be JSON (cannot be sent cross-site without CORS preflight)
  app.use('/api', (req, _res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !req.is('application/json')) {
      return next(new HttpError(415, 'Requests must use Content-Type: application/json'));
    }
    next();
  });
  // API responses are per-user: never store them in shared or browser caches
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', loadUser);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });
  app.use('/api/meta', metaRoutes());
  app.use('/api/auth', authRoutes());
  app.use('/api/profile', profileRoutes());
  app.use('/api/mentors', mentorRoutes());
  app.use('/api/insights', insightRoutes());
  app.use('/api/requests', requestRoutes());
  app.use('/api/sessions', sessionRoutes());
  app.use('/api/feedback', feedbackRoutes());
  app.use('/api/questions', questionRoutes());
  app.use('/api/reports', reportRoutes());
  app.use('/api/opportunities', opportunityRoutes());
  app.use('/api/notifications', notificationRoutes());
  app.use('/api/rewards', rewardRoutes());
  app.use('/api/dashboard', dashboardRoutes());
  app.use('/api/admin', adminRoutes());
  app.use('/api/intel', intelligenceRoutes());
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'API route not found')));

  // Serve the built React app (single deployable service)
  if (opts.staticDir && existsSync(opts.staticDir)) {
    app.use(express.static(opts.staticDir, { maxAge: '1h', index: false }));
    app.get('*', (_req, res) => res.sendFile(join(opts.staticDir!, 'index.html')));
  }

  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed JSON body' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Request body too large' });
    if (String(err?.message ?? '').includes('UNIQUE constraint failed'))
      return res.status(409).json({ error: 'This conflicts with an existing record' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
  };
  app.use(onError);
  return app;
}
