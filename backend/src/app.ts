import express from "express";
import helmet from "helmet";
import cors from "cors";
import { z } from "zod";
import pool from "./config/database";
import { authRouter, authenticate } from "./auth";
import { admin } from "./admin";
import { scheduling } from "./scheduling";
import { medicine } from "./clinical";
import { platform, subscriptionGuard } from "./platform";
import { audit, HttpError } from "./core";
import path from "node:path";
import fs from "node:fs";
export function createApp() {
  const secret = process.env.JWT_SECRET || "";
  if (secret.length < 32 || secret.startsWith("replace_"))
    throw Error("Set a unique JWT_SECRET (32+ characters)");
  const app = express();
  app.disable("x-powered-by");
  // Only enable this behind a single trusted, non-bypassable edge proxy.
  if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
  if (process.env.NODE_ENV === "production") {
    app.use((req, res, next) => {
      if (req.secure || (req.method === "GET" && req.path === "/api/v1/health"))
        return next();
      res.status(426).json({ code: "https_required" });
    });
  }
  const origins = (
    process.env.CORS_ORIGINS || "http://localhost:3000,http://localhost:5173"
  )
    .split(",")
    .map((s) => s.trim());
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || origins.includes(origin)),
    }),
  );
  app.use(express.json({ limit: "3mb" }));
  const api = express.Router();
  app.use("/api/v1", api);
  api.use((_q, r, n) => {
    r.setHeader("Cache-Control", "no-store");
    n();
  });
  api.get("/health", async (_q, r) => {
    await pool.query("SELECT 1");
    r.json({ status: "success", database: "connected" });
  });
  api.use("/auth", authRouter(secret));
  api.use(authenticate(secret));
  api.use(subscriptionGuard);
  api.use(platform);
  api.use(admin);
  api.use(scheduling);
  api.use(medicine);
  const web = path.resolve(__dirname, "../../web/dist");
  if (fs.existsSync(path.join(web, "index.html"))) {
    app.use(express.static(web));
    app.get(/^(?!\/api\/).*/, (_q, r) =>
      r.sendFile(path.join(web, "index.html")),
    );
  }
  app.use((_q, r) => r.status(404).json({ code: "not_found" }));
  app.use(
    async (
      e: any,
      _q: express.Request,
      r: express.Response,
      _n: express.NextFunction,
    ) => {
      if (e instanceof HttpError) {
        if (e.status === 403 && r.locals.user)
          try {
            await audit(r.locals.user, "access_denied");
          } catch {}
        r.status(e.status).json({ code: e.code });
        return;
      }
      if (e instanceof z.ZodError) {
        r.status(400).json({
          code: "validation_error",
          fields: e.issues.map((i) => i.path.join(".")),
        });
        return;
      }
      if (["23505", "23P01"].includes(e.code)) {
        r.status(409).json({ code: "conflict" });
        return;
      }
      if (["23503", "23514", "22P02", "22007"].includes(e.code)) {
        r.status(400).json({ code: "validation_error" });
        return;
      }
      if (e.type === "entity.too.large") {
        r.status(413).json({ code: "file_too_large" });
        return;
      }
      if (e instanceof SyntaxError) {
        r.status(400).json({ code: "validation_error" });
        return;
      }
      console.error("Request failed", e.code || e.name);
      r.status(500).json({ code: "server_error" });
    },
  );
  return app;
}
