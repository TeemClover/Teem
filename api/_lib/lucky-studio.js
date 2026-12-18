import { configuredAdminKeyMatches, sharedCourseAdminDecision } from './course-admin-auth.js';
import { createCourseRateLimiter } from './course-rate-limit.js';

const limiter = createCourseRateLimiter();
export async function handleStudioBlueprint(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, noarchive');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const fail = status => res.status(status).json({ ok: false });
  if (req.method !== 'POST') return fail(405);
  if (req.headers?.['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') return fail(403);
  const payload = process.env.LUCKY_STUDIO_BLUEPRINT;
  if (!payload) return fail(503);
  try {
    const attempt = await limiter.consume(req, 'lucky-studio');
    if (!attempt.allowed) {
      res.setHeader('Retry-After', String(attempt.retryAfter));
      return fail(429);
    }
    // Use the same key selection and legacy fallback as the X-VISOR feedback admin.
    const candidate = req.body?.password;
    const matched = sharedCourseAdminDecision(candidate) ?? configuredAdminKeyMatches(candidate, process.env.XTY_ADMIN_PASSWORD);
    if (!matched) return fail(401);
    const data = JSON.parse(payload);
    if (!data.headline || !Array.isArray(data.sections) || !Array.isArray(data.metrics)) return fail(503);
    return res.status(200).json(data);
  } catch { return fail(503); }
}
