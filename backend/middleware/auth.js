import jwt from "jsonwebtoken";
import Teacher from "../models/Teacher.js";
import { AppError } from "./errorHandler.js";

const JWT_ISSUER = "evalx-api";

export function isAdminRole(role) {
  return role === "admin" || role === "super_admin" || role === "department_admin";
}

export function isSuperAdminRole(role) {
  return role === "admin" || role === "super_admin";
}

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length < 16) {
    throw new AppError(
      "Server authentication is not properly configured (JWT_SECRET missing or too short).",
      503
    );
  }
  return secret;
}

export function signToken(payload, expiresIn = process.env.JWT_EXPIRES_IN || "24h") {
  return jwt.sign(payload, getJwtSecret(), {
    algorithm: "HS256",
    expiresIn,
    issuer: JWT_ISSUER
  });
}

export function signRefreshToken(payload, expiresIn = process.env.JWT_REFRESH_EXPIRES_IN || "7d") {
  return jwt.sign({ ...payload, tokenType: "refresh" }, getJwtSecret(), {
    algorithm: "HS256",
    expiresIn,
    issuer: JWT_ISSUER
  });
}

export function verifyToken(token) {
  return jwt.verify(token, getJwtSecret(), {
    algorithms: ["HS256"],
    issuer: JWT_ISSUER
  });
}

export function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return next(new AppError("Authentication required. Please log in.", 401));
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      return next(new AppError("Authentication token is missing.", 401));
    }
    const decoded = verifyToken(token);
    if (decoded.tokenType === "refresh") {
      return next(new AppError("Refresh token cannot be used as an access token.", 401));
    }
    req.user = decoded;
    return next();
  } catch (err) {
    if (err instanceof AppError) {
      return next(err);
    }
    if (err.name === "TokenExpiredError") {
      return next(new AppError("Session expired. Please log in again.", 401));
    }
    return next(new AppError("Invalid authentication token.", 401));
  }
}

export function optionalAuthenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return next();
    }
    const token = authHeader.slice(7).trim();
    if (token) {
      const decoded = verifyToken(token);
      if (decoded.tokenType !== "refresh") {
        req.user = decoded;
      }
    }
  } catch {
    // Ignore invalid optional token
  }
  return next();
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !req.user.role) {
      return next(new AppError("Authentication required.", 401));
    }
    const userRole = req.user.role;
    const expandedAllowed = new Set(allowedRoles);
    if (expandedAllowed.has("admin")) {
      expandedAllowed.add("super_admin");
      expandedAllowed.add("department_admin");
    }
    if (expandedAllowed.has("super_admin")) {
      expandedAllowed.add("admin");
    }
    if (!expandedAllowed.has(userRole)) {
      return next(new AppError("Access denied. Insufficient permissions.", 403));
    }
    return next();
  };
}

export async function requireApprovedTeacher(req, res, next) {
  try {
    if (!req.user) {
      return next(new AppError("Authentication required.", 401));
    }
    if (isAdminRole(req.user.role)) {
      return next();
    }
    if (req.user.role !== "teacher") {
      return next(new AppError("Access denied. Teacher authorization required.", 403));
    }
    const teacher = await Teacher.findOne({ email: req.user.email });
    if (!teacher) {
      return next(new AppError("Teacher account not found.", 401));
    }
    if (teacher.status !== "approved") {
      return next(new AppError("Your teacher account is pending administrative approval.", 403));
    }
    req.teacher = teacher;
    return next();
  } catch (err) {
    return next(err);
  }
}
