import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { env } from "./config/env.js";
import apiRoutes from "./routes/index.js";
import legacyRoutes from "./routes/legacy.routes.js";
import legacyCommerceRoutes from "./routes/legacy-commerce.routes.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );
  app.use(compression());
  app.use(cookieParser());
  // Explicit origin allowlist. The known production storefront is always
  // permitted; env-configured origins are honored as well. Arbitrary
  // *.onrender.com subdomains and wildcard "*" are NEVER allowed in
  // production — credentials are enabled, so a permissive origin would let
  // any Render-hosted site make authenticated cross-origin calls.
  const KNOWN_PRODUCTION_ORIGIN = "https://renu-s-collection-6lui.onrender.com";
  const LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
  // "Deployed production" = NODE_ENV=production AND not explicitly staged/dev.
  // Staging runs NODE_ENV=production with APP_ENV=staging, so APP_ENV is the
  // reliable discriminator for localhost/wildcard handling.
  const isDeployedProduction =
    env.isProduction && env.appEnvironment !== "staging" && env.appEnvironment !== "development";
  const allowLocalOrigins = !isDeployedProduction;
  const allowedOrigins = env.corsOrigins
    .map((o) => o.replace(/\/+$/, ""))
    .filter((o) => {
      // Never honor localhost or wildcard entries in deployed production.
      if (isDeployedProduction && (LOCAL_ORIGIN_RE.test(o) || o === "*")) return false;
      return true;
    });

  app.use(
    cors({
      origin: (origin, callback) => {
        // Non-browser clients (curl, server-to-server, same-origin nav) send no Origin.
        if (!origin) return callback(null, true);
        const normalized = origin.replace(/\/+$/, "");
        if (
          allowedOrigins.includes(normalized) ||
          normalized === KNOWN_PRODUCTION_ORIGIN ||
          (allowLocalOrigins && LOCAL_ORIGIN_RE.test(normalized))
        ) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    })
  );

  if (env.isDevelopment) {
    app.use(morgan("dev"));
  } else {
    app.use(morgan("combined"));
  }

  app.use(
    express.json({
      limit: "1mb",
      verify: (req: express.Request, _res, buf: Buffer) => {
        req.rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));

  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: env.isProduction ? 300 : 1000,
      standardHeaders: true,
      legacyHeaders: false,
    })
  );

  // Public catalog GETs change rarely — allow a short shared cache so repeat
  // page loads don't hit the DB every time. Everything else stays no-store.
  const PUBLIC_CACHEABLE_GET = /^\/api\/v1\/(categories|products|studio\/(materials|base-designs|categories|config)|customization\/products\/[^/]+\/customization)(\/|$)/;
  app.use((req, res, next) => {
    if (req.path.startsWith("/api/") && !req.path.includes("/products/images/")) {
      if (req.method === "GET" && PUBLIC_CACHEABLE_GET.test(req.path)) {
        res.setHeader("Cache-Control", "public, max-age=30, stale-while-revalidate=60");
      } else {
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
        res.setHeader("Pragma", "no-cache");
        res.setHeader("Expires", "0");
      }
    }
    next();
  });

  app.get("/", (_req, res) => {
    res.json({
      success: true,
      message: "Renu's Collections API",
      version: "1.0.0",
      docs: `${env.API_PREFIX}/health`,
    });
  });

  app.use(env.API_PREFIX, apiRoutes);
  app.use("/api", legacyRoutes);
  app.use("/api", legacyCommerceRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
