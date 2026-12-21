const rateLimit = require('express-rate-limit');

/**
 * Scoped to genuinely sensitive or spammable endpoints only — NOT to the
 * read-only polling endpoints (conversation/message lists, unread counts,
 * heartbeat, channel messages, wave meta). Those are polled every 3–15
 * seconds by the DM and Wave chat UIs; rate-limiting them would break
 * normal usage of the app rather than stop abuse.
 *
 * Each sensitive action gets its OWN limiter instance (own counter), not a
 * shared one — a few failed logins while testing shouldn't burn down your
 * register or password-reset budget too, and vice versa.
 *
 * All send a plain JSON `{ error }` body so the frontend's existing
 * `err.response?.data?.error` handling (used everywhere already) shows a
 * readable message instead of a raw 429.
 */

const baseOptions = {
  standardHeaders: true, // RateLimit-* response headers
  legacyHeaders: false,
};

const tooManyAttempts = { error: 'Too many attempts. Please wait a few minutes and try again.' };

/** POST /auth/login — the classic brute-force target, but generous enough that mistyping a password a few times while testing won't lock you out. */
const loginLimiter = rateLimit({ ...baseOptions, windowMs: 15 * 60 * 1000, max: 20, message: tooManyAttempts });

/** POST /auth/register — new-account creation. */
const registerLimiter = rateLimit({ ...baseOptions, windowMs: 15 * 60 * 1000, max: 10, message: tooManyAttempts });

/** POST /auth/forgot-password — stricter, since each request sends a real email. */
const forgotPasswordLimiter = rateLimit({ ...baseOptions, windowMs: 15 * 60 * 1000, max: 5, message: tooManyAttempts });

/** POST /auth/reset-password/:token and PATCH /auth/change-password. */
const passwordChangeLimiter = rateLimit({ ...baseOptions, windowMs: 15 * 60 * 1000, max: 10, message: tooManyAttempts });

/** User-generated content and search: comments, ratings, DM/Wave messages, starting a DM, user search. */
const moderateLimiter = rateLimit({
  ...baseOptions,
  windowMs: 5 * 60 * 1000,
  max: 60,
  message: { error: 'You\'re doing that too much. Please slow down and try again shortly.' },
});

/** File uploads: avatar, comic cover, chapter pages — real disk/storage cost per request. */
const uploadLimiter = rateLimit({
  ...baseOptions,
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many uploads. Please wait a few minutes and try again.' },
});

module.exports = {
  loginLimiter,
  registerLimiter,
  forgotPasswordLimiter,
  passwordChangeLimiter,
  moderateLimiter,
  uploadLimiter,
};
