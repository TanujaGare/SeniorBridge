# Security Policy

## Reporting a vulnerability

Please report security issues privately through GitHub's **"Report a vulnerability"** button (Security tab of this repository) rather than in a public issue. Include steps to reproduce and the impact you observed. We aim to acknowledge reports within 72 hours.

## Supported versions

Only the latest commit on `main` (deployed at https://seniorbridge.vercel.app) is supported.

## How the platform is protected

| Threat                        | Control                                                                                                                                                                                                                                                  |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stolen or forged sessions     | Signed JWT in an `httpOnly`, `SameSite=Lax`, `Secure` (production) cookie. The token binds user id **and** email, and the user is reloaded on every request, so suspensions apply immediately. The secret is required in production and never committed. |
| Password attacks              | bcrypt hashing; strong-password policy; rate limits per IP **and** per account; unknown emails take the same bcrypt time as wrong passwords, with the same message (no account enumeration).                                                             |
| CSRF                          | State-changing API calls must be `application/json` (cannot be sent cross-site without a CORS preflight, and no CORS is enabled) plus `SameSite` cookies.                                                                                                |
| Injection                     | Every SQL statement uses bound parameters; all request input is validated with zod schemas (types, lengths, enums) before use.                                                                                                                           |
| XSS                           | React escapes all output; no `dangerouslySetInnerHTML`. Strict Content-Security-Policy on pages and API: `script-src 'self'`, no `unsafe-inline`, `object-src 'none'`, `frame-ancestors 'none'`.                                                         |
| Clickjacking / leaks          | `X-Frame-Options: DENY`, HSTS (preload), `nosniff`, strict referrer policy, restrictive `Permissions-Policy`, COOP/CORP same-origin, `X-Powered-By` removed.                                                                                             |
| Data exposure                 | Role-based access on every route (junior / senior / admin); API responses are `Cache-Control: no-store`; anonymous askers are hidden from everyone, and an admin reveal requires an open report, a reason, and is audit-logged.                          |
| Abuse and denial of service   | Rate limits on auth, requests, questions, answers and reports; 50 kB request body limit; abusive-language filter on community posts; user reporting and admin moderation.                                                                                |
| Vulnerable dependencies       | `npm audit` reports 0 known vulnerabilities; CI fails on any high-severity advisory. Dependencies are pinned in `package-lock.json`.                                                                                                                     |
| Information leakage in errors | Unexpected errors return a generic message; details are only logged server side.                                                                                                                                                                         |
