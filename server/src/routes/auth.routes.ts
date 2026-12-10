import { Router, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import * as authController from "../controllers/auth.controller.js";
import { requireAuth, optionalAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import {
  registerSchema,
  loginSchema,
  googleAuthSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from "../validators/auth.validators.js";

const router = Router();

// ---------------------------------------------------------------------------
// Targeted auth rate limits (replaces the old blanket 100/15min limiter).
//
// Two dimensions per credential endpoint:
//   - per-IP limits cap abuse from a single source;
//   - per-account limits (normalized email/username) cap distributed
//     credential-stuffing against one account.
//
// Store: express-rate-limit MemoryStore — correct for the current single
// Render instance. If the API is ever scaled to multiple instances, swap in
// a shared store (e.g. rate-limit-redis) or limits become per-instance.
//
// No passwords, OTPs, tokens or other secrets are logged or used as keys.
// ---------------------------------------------------------------------------

const tooMany = (message: string) => ({
  success: false,
  message,
});

/** Normalized account identifier for per-account limiting (never logged). */
function accountKey(req: Request): string {
  const raw = req.body?.email ?? req.body?.username;
  const id = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return id || "anonymous";
}

const ipOf = (req: Request) => req.ip ?? "unknown";
const ipAndAccount = (req: Request) => `${ipOf(req)}:${accountKey(req)}`;

/** Shared limiter factory — always answers 429 with a JSON body. */
const limiter = (opts: {
  windowMs: number;
  max: number;
  message: string;
  keyGenerator?: (req: Request) => string;
}) =>
  rateLimit({
    windowMs: opts.windowMs,
    max: opts.max,
    standardHeaders: true,
    legacyHeaders: false,
    ...(opts.keyGenerator ? { keyGenerator: opts.keyGenerator } : {}),
    handler: (_req: Request, res: Response) =>
      res.status(429).json(tooMany(opts.message)),
  });

// Login: strict per-IP + per-account (credential stuffing / brute force).
const loginIpLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Too many login attempts. Please wait a few minutes and try again.",
});
const loginAccountLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: ipAndAccount,
  message: "Too many login attempts for this account. Please try again later.",
});

// Registration: per-IP only (new accounts have no existing identifier to target).
const registerLimiter = limiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: "Too many registration attempts. Please try again later.",
});

// Google sign-in: lenient per-IP (legitimate SSO redirects can burst).
const googleLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: "Too many sign-in attempts. Please try again later.",
});

// Token refresh: high-frequency legitimate traffic — generous per-IP cap.
const refreshLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  max: 120,
  message: "Too many requests. Please try again later.",
});

// Logout / me: authenticated housekeeping — generous.
const sessionLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  max: 120,
  message: "Too many requests. Please try again later.",
});

// Forgot password: per-IP + per-account. Anti-enumeration is preserved — the
// 429 response is identical whether or not the account exists.
const forgotIpLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many password reset requests. Please try again later.",
});
const forgotAccountLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: ipAndAccount,
  message: "Too many password reset requests for this account. Please try again later.",
});

// Reset password: per-IP (token-guessing protection; body has no account id).
const resetLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many password reset attempts. Please try again later.",
});

router.post("/register", registerLimiter, validateBody(registerSchema), authController.register);
router.post("/login", loginIpLimiter, loginAccountLimiter, validateBody(loginSchema), authController.login);
router.post("/google", googleLimiter, validateBody(googleAuthSchema), authController.googleLogin);
router.post("/refresh", refreshLimiter, authController.refresh);
router.post("/logout", sessionLimiter, optionalAuth, authController.logout);
router.get("/me", sessionLimiter, requireAuth, authController.me);
router.post("/forgot-password", forgotIpLimiter, forgotAccountLimiter, validateBody(forgotPasswordSchema), authController.forgotPassword);
router.post("/reset-password", resetLimiter, validateBody(resetPasswordSchema), authController.resetPassword);

export default router;
