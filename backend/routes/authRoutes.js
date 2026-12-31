import express from "express";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import User from "../models/User.js";
import Student from "../models/Student.js";
import Teacher from "../models/Teacher.js";
import { authenticate, signRefreshToken, signToken, verifyToken } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { createRateLimiter } from "../middleware/security.js";
import { isValidEmail, sanitizeString } from "../middleware/validate.js";
import { logAudit } from "../services/auditService.js";

const router = express.Router();

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyPrefix: "unified-auth",
  message: "Too many authentication requests. Please try again shortly."
});

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function buildTokenPayload(user, extra = {}) {
  return {
    userId: String(user._id),
    id: String(user._id),
    email: user.email,
    name: user.name,
    role: user.role,
    status: user.status,
    ...extra
  };
}

// POST /api/auth/register
router.post("/register", authLimiter, async (req, res, next) => {
  try {
    const name = sanitizeString(req.body?.name, 120);
    const email = sanitizeString(req.body?.email, 254).toLowerCase();
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const requestedRole = sanitizeString(req.body?.role, 30).toLowerCase() || "student";

    // Public registration allows ONLY student or teacher (never admin roles)
    if (!["student", "teacher"].includes(requestedRole)) {
      return next(new AppError("Public registration only supports 'student' or 'teacher' roles.", 403));
    }
    if (!name || name.length < 2) {
      return next(new AppError("Full name must be at least 2 characters.", 400));
    }
    if (!isValidEmail(email)) {
      return next(new AppError("Please provide a valid email address.", 400));
    }
    if (password.length < 8 || password.length > 128) {
      return next(new AppError("Password must be between 8 and 128 characters.", 400));
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return next(new AppError("An account with this email already exists.", 409));
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const userStatus = requestedRole === "teacher" ? "pending" : "active";

    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      role: requestedRole,
      status: userStatus
    });

    const extra = {};
    let profile = null;

    if (requestedRole === "student") {
      const regNo = sanitizeString(req.body?.regNo, 40) || `REG-${Date.now().toString(36).toUpperCase()}`;
      const existingReg = await Student.findOne({ regNo });
      if (existingReg) {
        await User.findByIdAndDelete(user._id);
        return next(new AppError("A student with this registration number already exists.", 409));
      }
      profile = await Student.create({
        user: user._id,
        name,
        regNo,
        college: sanitizeString(req.body?.college, 150) || "C. V. Raman Global University",
        branch: sanitizeString(req.body?.branch, 40) || "CSE",
        group: sanitizeString(req.body?.group, 20) || "1",
        currentSemester: Number(req.body?.currentSemester) || 1
      });
      extra.regNo = profile.regNo;
      extra.studentId = String(profile._id);
    } else if (requestedRole === "teacher") {
      profile = await Teacher.create({
        user: user._id,
        name,
        email,
        password: hashedPassword,
        college: sanitizeString(req.body?.college, 150) || "C. V. Raman Global University",
        branch: sanitizeString(req.body?.branch, 40) || "CSE",
        group: sanitizeString(req.body?.group, 20) || "1",
        designation: sanitizeString(req.body?.designation, 100) || "Assistant Professor",
        status: "pending"
      });
      extra.teacherId = String(profile._id);
    }

    const payload = buildTokenPayload(user, extra);
    const token = signToken(payload);
    const refreshToken = signRefreshToken({ userId: String(user._id), role: user.role });

    user.refreshTokenHash = hashToken(refreshToken);
    user.lastLoginAt = new Date();
    await user.save();

    await logAudit({ req, user: payload, action: "register", resource: "User", resourceId: user._id, metadata: { role: user.role } });

    return res.status(201).json({
      user: user.toJSON(),
      profile,
      token,
      refreshToken
    });
  } catch (error) {
    return next(error);
  }
});

// POST /api/auth/login
router.post("/login", authLimiter, async (req, res, next) => {
  try {
    const email = sanitizeString(req.body?.email, 254).toLowerCase();
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!isValidEmail(email) || !password) {
      return next(new AppError("Valid email and password are required.", 400));
    }

    const user = await User.findOne({ email }).select("+password");
    if (!user) {
      return next(new AppError("Invalid email or password.", 401));
    }
    if (user.status === "suspended") {
      return next(new AppError("This account has been suspended. Contact administrator.", 403));
    }

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      return next(new AppError("Invalid email or password.", 401));
    }

    const extra = {};
    let profile = null;
    if (user.role === "student") {
      profile = await Student.findOne({ user: user._id });
      if (profile) {
        extra.regNo = profile.regNo;
        extra.studentId = String(profile._id);
      }
    } else if (user.role === "teacher") {
      profile = await Teacher.findOne({ $or: [{ user: user._id }, { email: user.email }] });
      if (profile) {
        extra.teacherId = String(profile._id);
        extra.status = profile.status;
      }
    }

    const payload = buildTokenPayload(user, extra);
    const token = signToken(payload);
    const refreshToken = signRefreshToken({ userId: String(user._id), role: user.role });

    user.refreshTokenHash = hashToken(refreshToken);
    user.lastLoginAt = new Date();
    await user.save();

    await logAudit({ req, user: payload, action: "login", resource: "User", resourceId: user._id });

    return res.status(200).json({
      user: user.toJSON(),
      profile,
      token,
      refreshToken
    });
  } catch (error) {
    return next(error);
  }
});

// POST /api/auth/refresh
router.post("/refresh", authLimiter, async (req, res, next) => {
  try {
    const rawRefresh = typeof req.body?.refreshToken === "string" ? req.body.refreshToken.trim() : "";
    if (!rawRefresh) {
      return next(new AppError("Refresh token is required.", 400));
    }

    let decoded;
    try {
      decoded = verifyToken(rawRefresh);
    } catch {
      return next(new AppError("Invalid or expired refresh token.", 401));
    }
    if (decoded.tokenType !== "refresh" || !decoded.userId) {
      return next(new AppError("Invalid refresh token type.", 401));
    }

    const user = await User.findById(decoded.userId).select("+refreshTokenHash");
    if (!user || !user.refreshTokenHash || user.refreshTokenHash !== hashToken(rawRefresh)) {
      return next(new AppError("Refresh token has been revoked or is invalid.", 401));
    }
    if (user.status === "suspended") {
      return next(new AppError("This account has been suspended.", 403));
    }

    const extra = {};
    if (user.role === "student") {
      const student = await Student.findOne({ user: user._id });
      if (student) {
        extra.regNo = student.regNo;
        extra.studentId = String(student._id);
      }
    } else if (user.role === "teacher") {
      const teacher = await Teacher.findOne({ $or: [{ user: user._id }, { email: user.email }] });
      if (teacher) {
        extra.teacherId = String(teacher._id);
        extra.status = teacher.status;
      }
    }

    const newAccessToken = signToken(buildTokenPayload(user, extra));
    const newRefreshToken = signRefreshToken({ userId: String(user._id), role: user.role });

    user.refreshTokenHash = hashToken(newRefreshToken);
    await user.save();

    return res.status(200).json({ token: newAccessToken, refreshToken: newRefreshToken });
  } catch (error) {
    return next(error);
  }
});

// POST /api/auth/logout
router.post("/logout", authenticate, async (req, res, next) => {
  try {
    const userId = req.user.userId || req.user.id;
    if (userId && userId.match(/^[0-9a-fA-F]{24}$/)) {
      await User.findByIdAndUpdate(userId, { refreshTokenHash: null });
    }
    await logAudit({ req, action: "logout", resource: "User", resourceId: userId || "" });
    return res.status(200).json({ success: true, message: "Logged out successfully." });
  } catch (error) {
    return next(error);
  }
});

// GET /api/auth/me
router.get("/me", authenticate, async (req, res, next) => {
  try {
    const userId = req.user.userId || req.user.id;
    if (!userId || !String(userId).match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(200).json({ user: req.user, profile: null });
    }
    const user = await User.findById(userId);
    if (!user) {
      return next(new AppError("User account not found.", 404));
    }
    let profile = null;
    if (user.role === "student") {
      profile = await Student.findOne({ user: user._id });
    } else if (user.role === "teacher") {
      profile = await Teacher.findOne({ $or: [{ user: user._id }, { email: user.email }] });
    }
    return res.status(200).json({ user: user.toJSON(), profile });
  } catch (error) {
    return next(error);
  }
});

export default router;
