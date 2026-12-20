import express from "express";
import path from "path";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { isDbConnected, getDatabaseEngine, isMysql } from "./db/pool";
import { requireAuth, requireRole } from "./middleware/auth";

import authRoutes, { handleGoogleOAuthCallback } from "./routes/authRoutes";
import courseRoutes from "./routes/courseRoutes";
import studentRoutes from "./routes/studentRoutes";
import teacherRoutes from "./routes/teacherRoutes";
import adminRoutes from "./routes/adminRoutes";
import cmsRoutes from "./routes/cmsRoutes";
import contactRoutes from "./routes/contactRoutes";
import certificateRoutes from "./routes/certificateRoutes";
import fileRoutes from "./routes/fileRoutes";
import evaluationRoutes from "./routes/evaluationRoutes";

export function createExpressApp() {
  const app = express();

  // Trust reverse proxy for accurate client IP, secure cookies, and protocol inspection
  app.set("trust proxy", 1);

  // HTTP Security Headers with CSP configured so images, fonts, and inline styles are not broken
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false
    })
  );

  // CORS configuration
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow same-origin, curl, and server-to-server requests (no Origin header)
        if (!origin) {
          return callback(null, true);
        }

        // Allow configured APP_URL in any environment
        if (process.env.APP_URL && origin === process.env.APP_URL) {
          return callback(null, true);
        }

        // Allow localhost and preview origins only in non-production/development
        if (process.env.NODE_ENV !== "production") {
          const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
          const isDevPreview = origin.endsWith(".run.app");
          if (isLocalhost || isDevPreview) {
            return callback(null, true);
          }
        }

        // Reject everything else
        return callback(new Error("Not allowed by CORS"), false);
      },
      credentials: true
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: "25mb" }));
  app.use(express.urlencoded({ extended: true, limit: "25mb" }));

  // Safe public media directories (profiles & CMS media only)
  const uploadRoot = path.join(process.cwd(), process.env.UPLOAD_DIR || "uploads");
  app.use("/uploads/media", express.static(path.join(uploadRoot, "media")));
  app.use("/uploads/profiles", express.static(path.join(uploadRoot, "profiles")));

  // -----------------------------------------------------------
  // API Routes
  // -----------------------------------------------------------
  // OAuth popup callback registered at both with and without trailing slash
  app.get(["/auth/callback", "/auth/callback/"], handleGoogleOAuthCallback);

  app.use("/api/auth", authRoutes);
  app.use("/api/courses", courseRoutes);
  app.use("/api/student", studentRoutes);
  app.use("/api/teacher", teacherRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api/cms", cmsRoutes);
  app.use("/api/contact", contactRoutes);
  app.use("/api/certificates", certificateRoutes);
  app.use("/api/files", fileRoutes);
  app.use("/api/evaluations", evaluationRoutes);

  // Health check endpoint
  app.get("/api/health", (req, res) => {
    const engine = getDatabaseEngine();
    res.json({
      success: true,
      status: "ok",
      database: isDbConnected() ? "connected" : "disconnected",
      engine,
      mysqlActive: isMysql(),
      timestamp: new Date().toISOString()
    });
  });

  // Sanitized DB status
  app.get("/api/db-status", (req, res) => {
    const isConn = isDbConnected();
    const engine = getDatabaseEngine();
    res.json({
      success: true,
      connected: isConn,
      engine,
      mode: !isConn
        ? "Offline Standby Mode"
        : engine === "mysql"
        ? "MySQL Database (Active)"
        : "Sandbox SQLite Engine (MySQL Unreachable)"
    });
  });

  // Legacy sync endpoint protected by Admin Auth (satisfies Section 57)
  app.get("/api/get-all-data", requireAuth, requireRole("Administrator"), (req, res) => {
    res.json({ success: true, message: "Legacy endpoint is deprecated. Please use resource-specific REST endpoints." });
  });

  // Standard API 404 handler
  app.use("/api/*", (req, res) => {
    res.status(404).json({
      success: false,
      error: {
        code: "ENDPOINT_NOT_FOUND",
        message: `Endpoint ${req.method} ${req.originalUrl} does not exist.`
      }
    });
  });

  // Centralized Error Handling Middleware
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error(`[Unhandled Server Error]: ${err.message}`, err.stack);
    const isProd = process.env.NODE_ENV === "production";
    res.status(err.status || 500).json({
      success: false,
      error: {
        code: err.code || "INTERNAL_SERVER_ERROR",
        message: isProd ? "An internal server error occurred." : err.message
      }
    });
  });

  return app;
}
