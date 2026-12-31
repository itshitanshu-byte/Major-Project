import express from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { fileURLToPath } from "url";
import UploadedFile from "../models/UploadedFile.js";
import { authenticate, isAdminRole } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { createRateLimiter } from "../middleware/security.js";
import { logAudit } from "../services/auditService.js";

const router = express.Router();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOAD_ROOT = path.resolve(__dirname, "../uploads");

if (!fs.existsSync(UPLOAD_ROOT)) {
  fs.mkdirSync(UPLOAD_ROOT, { recursive: true });
}

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/plain",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
]);

const ALLOWED_EXTENSIONS = new Set([".pdf", ".jpg", ".jpeg", ".png", ".webp", ".txt", ".docx", ".xlsx"]);

const ALLOWED_CATEGORIES = new Set([
  "assignment_submission",
  "profile_image",
  "certificate",
  "project_document",
  "academic_document"
]);

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

const storage = multer.diskStorage({
  destination(_req, _file, cb) {
    cb(null, UPLOAD_ROOT);
  },
  filename(_req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : ".bin";
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE, files: 1 },
  fileFilter(_req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(new AppError("Unsupported file type. Allowed: PDF, JPG, PNG, WEBP, TXT, DOCX, XLSX.", 400));
    }
    return cb(null, true);
  }
});

const uploadLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 15,
  keyPrefix: "upload",
  message: "Too many file uploads. Please wait a minute."
});

// POST /api/uploads
router.post("/", authenticate, uploadLimiter, upload.single("file"), async (req, res, next) => {
  try {
    if (!req.file) {
      return next(new AppError("No file provided. Use form field 'file'.", 400));
    }

    const category = String(req.body?.category || "").trim();
    if (!ALLOWED_CATEGORIES.has(category)) {
      fs.unlink(req.file.path, () => {});
      return next(new AppError("Invalid upload category.", 400));
    }

    const ownerId = req.user.userId || req.user.id || req.user.studentId;
    if (!ownerId || !String(ownerId).match(/^[0-9a-fA-F]{24}$/)) {
      fs.unlink(req.file.path, () => {});
      return next(new AppError("File uploads require a persisted user account.", 403));
    }

    const record = await UploadedFile.create({
      owner: ownerId,
      category,
      originalName: path.basename(req.file.originalname).slice(0, 255),
      storedName: req.file.filename,
      mimeType: req.file.mimetype,
      size: req.file.size
    });

    await logAudit({
      req,
      action: "upload_file",
      resource: "UploadedFile",
      resourceId: record._id,
      metadata: { category, size: record.size, mimeType: record.mimeType }
    });

    return res.status(201).json({
      id: record._id,
      category: record.category,
      originalName: record.originalName,
      mimeType: record.mimeType,
      size: record.size,
      createdAt: record.createdAt
    });
  } catch (error) {
    if (req.file?.path) {
      fs.unlink(req.file.path, () => {});
    }
    return next(error);
  }
});

// GET /api/uploads/:id (access-controlled download, never public URL)
router.get("/:id", authenticate, async (req, res, next) => {
  try {
    const fileDoc = await UploadedFile.findById(req.params.id);
    if (!fileDoc) {
      return next(new AppError("File not found.", 404));
    }

    const requesterId = String(req.user.userId || req.user.id || req.user.studentId || "");
    const isOwner = requesterId && String(fileDoc.owner) === requesterId;
    const isPrivileged = req.user.role === "teacher" || isAdminRole(req.user.role);

    if (!isOwner && !isPrivileged) {
      return next(new AppError("Access denied. You do not have permission to download this file.", 403));
    }

    const resolvedPath = path.resolve(UPLOAD_ROOT, path.basename(fileDoc.storedName));
    if (!resolvedPath.startsWith(UPLOAD_ROOT) || !fs.existsSync(resolvedPath)) {
      return next(new AppError("Stored file could not be located on disk.", 404));
    }

    res.setHeader("Content-Type", fileDoc.mimeType);
    res.setHeader("Content-Disposition", `attachment; filename="${fileDoc.originalName.replace(/"/g, "")}"`);
    return res.sendFile(resolvedPath);
  } catch (error) {
    return next(error);
  }
});

export default router;
