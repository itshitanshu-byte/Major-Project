import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import connectDB, { isDbConnected } from "./config/db.js";
import authRoutes from "./routes/authRoutes.js";
import aiRoutes from "./routes/aiRoutes.js";
import studentPortalRoutes from "./routes/studentPortalRoutes.js";
import academicRoutes from "./routes/academicRoutes.js";
import lmsRoutes from "./routes/lmsRoutes.js";
import platformRoutes from "./routes/platformRoutes.js";
import facultyWorkspaceRoutes from "./routes/facultyWorkspaceRoutes.js";
import uploadRoutes from "./routes/uploadRoutes.js";
import apiRoutes from "./routes/api.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { createRateLimiter, securityHeaders } from "./middleware/security.js";

dotenv.config();

const app = express();
app.disable("x-powered-by");

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Strict CORS allowlist driven by ALLOWED_ORIGINS env var
const defaultDevOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:5050",
  "http://127.0.0.1:5050"
];

const configuredOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const allowedOrigins = configuredOrigins.length > 0 ? configuredOrigins : defaultDevOrigins;

app.use(securityHeaders);

app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser clients (curl, server-to-server, same-origin) with no Origin header
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error("Not allowed by CORS"));
    },
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true
  })
);

app.use(express.json({ limit: "1mb" }));

// General API rate limiting
app.use(
  "/api",
  createRateLimiter({
    windowMs: 60 * 1000,
    max: 120,
    keyPrefix: "api",
    message: "Too many API requests. Please try again shortly."
  })
);

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
    db: isDbConnected() ? "connected" : "disconnected",
    aiConfigured: Boolean(process.env.NVIDIA_API_KEY && process.env.NVIDIA_API_KEY.trim())
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/uploads", uploadRoutes);
app.use("/api", studentPortalRoutes);
app.use("/api", academicRoutes);
app.use("/api", lmsRoutes);
app.use("/api", platformRoutes);
app.use("/api", facultyWorkspaceRoutes);
app.use("/api", apiRoutes);
app.use("/api", notFoundHandler);

const frontendDist = path.join(__dirname, "../frontend/dist");

if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get("*", (req, res) => {
    res.sendFile(path.join(frontendDist, "index.html"));
  });
} else {
  app.get("/", (req, res) => {
    res.json({ message: "evalX API is running. Frontend not bundled with this deployment." });
  });
}

// Centralized error handler (must be registered last)
app.use(errorHandler);

const PORT = process.env.PORT || 5050;

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  connectDB();
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 16) {
      console.warn("[WARN] JWT_SECRET is missing or shorter than 16 characters. Auth endpoints will return 503.");
    }
    if (!process.env.ADMIN_EMAIL || (!process.env.ADMIN_PASSWORD_HASH && !process.env.ADMIN_PASSWORD)) {
      console.warn("[WARN] ADMIN_EMAIL / ADMIN_PASSWORD_HASH not set. Admin login is disabled until configured in backend/.env.");
    }
    if (!process.env.NVIDIA_API_KEY || !process.env.NVIDIA_API_KEY.trim()) {
      console.warn("[WARN] NVIDIA_API_KEY not set. AI endpoints will return 503 and frontend will use clearly labeled local fallback.");
    }
  });
}

export default app;
