import express from "express";
import bcrypt from "bcryptjs";
import Student from "../models/Student.js";
import Teacher from "../models/Teacher.js";
import GroupTarget from "../models/GroupTarget.js";
import { isDbConnected } from "../config/db.js";
import {
  authenticate,
  optionalAuthenticate,
  requireApprovedTeacher,
  requireRole,
  signToken
} from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { createRateLimiter, sanitizeQueryString } from "../middleware/security.js";
import {
  sanitizeString,
  validateAiChat,
  validateGroupTarget,
  validateLoginPayload,
  validateStudentPayload,
  validateTeacherSignup
} from "../middleware/validate.js";
import { isAdminConfigured, verifyAdminCredentials } from "../utils/adminAuth.js";

const router = express.Router();

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  keyPrefix: "auth",
  message: "Too many authentication attempts. Please wait 15 minutes and try again."
});

const aiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  keyPrefix: "ai",
  message: "AI request limit reached. Please wait a minute before trying again."
});

const writeLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  keyPrefix: "write",
  message: "Too many write requests. Please slow down."
});

// Helper to avoid returning password fields
function safeTeacher(teacher) {
  if (!teacher) return null;
  const obj = typeof teacher.toJSON === "function" ? teacher.toJSON() : { ...teacher };
  delete obj.password;
  return obj;
}

// ---------- Health & AI Status ----------

router.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
    db: isDbConnected() ? "connected" : "disconnected",
    aiConfigured: Boolean(process.env.NVIDIA_API_KEY && process.env.NVIDIA_API_KEY.trim())
  });
});

router.get("/ai/status", (req, res) => {
  res.status(200).json({
    configured: Boolean(process.env.NVIDIA_API_KEY && process.env.NVIDIA_API_KEY.trim()),
    provider: "nvidia-nim",
    defaultModel: process.env.NVIDIA_DEFAULT_MODEL || "meta/llama-3.1-70b-instruct"
  });
});

// ---------- Student Routes ----------

// Create new student profile (returns student JWT) or update existing (requires matching student, teacher, or admin token)
router.post("/students", writeLimiter, optionalAuthenticate, async (req, res, next) => {
  try {
    const cleanData = validateStudentPayload(req.body);
    const existing = await Student.findOne({ regNo: cleanData.regNo });

    if (existing) {
      const isAuthorizedOwner = req.user && req.user.role === "student" && req.user.regNo === existing.regNo;
      const isAuthorizedStaff = req.user && (req.user.role === "admin" || (req.user.role === "teacher" && req.user.status === "approved"));

      if (!isAuthorizedOwner && !isAuthorizedStaff) {
        return next(
          new AppError(
            "A student profile with this registration number already exists. Authenticate as that student, an approved teacher, or an administrator to modify it.",
            409
          )
        );
      }

      // Explicitly assign validated fields only (no mass assignment)
      existing.name = cleanData.name;
      existing.college = cleanData.college;
      existing.branch = cleanData.branch;
      existing.group = cleanData.group;
      existing.timeline = cleanData.timeline;
      existing.marks = cleanData.marks;
      existing.cgpa = cleanData.cgpa;
      existing.weakSubjects = cleanData.weakSubjects;
      await existing.save();

      const token = isAuthorizedOwner
        ? signToken({ role: "student", regNo: existing.regNo, studentId: String(existing._id) })
        : undefined;

      return res.status(200).json(token ? { student: existing, token } : { student: existing });
    }

    const student = new Student(cleanData);
    await student.save();

    const token = signToken({ role: "student", regNo: student.regNo, studentId: String(student._id) });
    return res.status(201).json({ student, token });
  } catch (error) {
    return next(error);
  }
});

// Authenticated student reads their own profile
router.get("/students/me", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await Student.findOne({ regNo: req.user.regNo });
    if (!student) {
      return next(new AppError("Student profile not found.", 404));
    }
    return res.status(200).json(student);
  } catch (error) {
    return next(error);
  }
});

// Only approved teachers (scoped to their own group) or admins can list students
router.get("/students", authenticate, requireRole("teacher", "admin"), async (req, res, next) => {
  try {
    const query = {};
    if (req.user.role === "teacher") {
      const teacher = await Teacher.findOne({ email: req.user.email });
      if (!teacher || teacher.status !== "approved") {
        return next(new AppError("Your teacher account must be approved before accessing student records.", 403));
      }
      query.college = teacher.college;
      query.branch = teacher.branch;
      query.group = teacher.group;
    } else {
      const college = sanitizeQueryString(req.query.college);
      const branch = sanitizeQueryString(req.query.branch);
      const group = sanitizeQueryString(req.query.group);
      if (college) query.college = college;
      if (branch) query.branch = branch;
      if (group) query.group = group;
    }

    const students = await Student.find(query).sort({ name: 1 });
    return res.status(200).json(students);
  } catch (error) {
    return next(error);
  }
});

// ---------- Teacher Auth & Management Routes ----------

router.post("/teachers/signup", authLimiter, async (req, res, next) => {
  try {
    const { name, email, password, college, branch, group } = validateTeacherSignup(req.body);
    const existing = await Teacher.findOne({ email });
    if (existing) {
      return next(new AppError("Teacher email is already registered.", 409));
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const teacher = new Teacher({
      name,
      email,
      password: hashedPassword,
      college,
      branch,
      group,
      status: "pending"
    });
    await teacher.save();

    const safe = safeTeacher(teacher);
    const token = signToken({
      role: "teacher",
      id: String(teacher._id),
      email: teacher.email,
      status: teacher.status
    });

    return res.status(201).json({ teacher: safe, token });
  } catch (error) {
    return next(error);
  }
});

router.post("/teachers/login", authLimiter, async (req, res, next) => {
  try {
    const { email, password } = validateLoginPayload(req.body);
    const teacher = await Teacher.findOne({ email }).select("+password");

    if (!teacher) {
      return next(new AppError("Invalid email or password.", 401));
    }

    const isMatch = await bcrypt.compare(password, teacher.password);
    if (!isMatch) {
      return next(new AppError("Invalid email or password.", 401));
    }

    const safe = safeTeacher(teacher);
    const token = signToken({
      role: "teacher",
      id: String(teacher._id),
      email: teacher.email,
      status: teacher.status
    });

    return res.status(200).json({ teacher: safe, token });
  } catch (error) {
    return next(error);
  }
});

router.get("/teachers/status/me", authenticate, requireRole("teacher"), async (req, res, next) => {
  try {
    const teacher = await Teacher.findOne({ email: req.user.email });
    if (!teacher) {
      return next(new AppError("Teacher not found.", 404));
    }
    const safe = safeTeacher(teacher);
    // Refresh token if approval status changed
    const token = signToken({
      role: "teacher",
      id: String(teacher._id),
      email: teacher.email,
      status: teacher.status
    });
    return res.status(200).json({ status: teacher.status, teacher: safe, token });
  } catch (error) {
    return next(error);
  }
});

router.get("/teachers/status/:email", authenticate, requireRole("teacher", "admin"), async (req, res, next) => {
  try {
    const targetEmail = sanitizeString(req.params.email, 254).toLowerCase();
    if (req.user.role === "teacher" && req.user.email !== targetEmail) {
      return next(new AppError("Access denied. You can only view your own status.", 403));
    }
    const teacher = await Teacher.findOne({ email: targetEmail });
    if (!teacher) {
      return next(new AppError("Teacher not found.", 404));
    }
    return res.status(200).json({ status: teacher.status, teacher: safeTeacher(teacher) });
  } catch (error) {
    return next(error);
  }
});

router.post("/teachers/target", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const { groupKey, target } = validateGroupTarget(req.body);

    if (req.user.role === "teacher" && req.teacher) {
      const allowedGroupKey = `${req.teacher.college}_${req.teacher.branch}_${req.teacher.group}`;
      if (groupKey !== allowedGroupKey) {
        return next(new AppError("Access denied. You can only update your own assigned group target.", 403));
      }
    }

    const updated = await GroupTarget.findOneAndUpdate(
      { groupKey },
      { groupKey, target, updatedBy: req.user.email || req.user.role },
      { new: true, upsert: true, runValidators: true }
    );
    return res.status(200).json(updated);
  } catch (error) {
    return next(error);
  }
});

router.get("/teachers/target/:groupKey", authenticate, requireRole("teacher", "admin"), async (req, res, next) => {
  try {
    const groupKey = sanitizeString(req.params.groupKey, 220);
    if (!groupKey) {
      return next(new AppError("Invalid group key.", 400));
    }
    const groupTarget = await GroupTarget.findOne({ groupKey });
    return res.status(200).json(groupTarget || { groupKey, target: 30 });
  } catch (error) {
    return next(error);
  }
});

// ---------- Administrator Auth & Management Routes ----------

router.post("/admin/login", authLimiter, async (req, res, next) => {
  try {
    const { email, password } = validateLoginPayload(req.body);

    if (!isAdminConfigured()) {
      return next(
        new AppError(
          "Administrator login is not configured on the server. Set ADMIN_EMAIL and ADMIN_PASSWORD_HASH in backend/.env.",
          503
        )
      );
    }

    const { valid } = await verifyAdminCredentials(email, password);
    if (!valid) {
      return next(new AppError("Invalid administrator credentials.", 401));
    }

    const token = signToken({ role: "admin", email }, process.env.JWT_EXPIRES_IN || "12h");
    return res.status(200).json({ success: true, email, role: "admin", token });
  } catch (error) {
    return next(error);
  }
});

router.get("/admin/teachers", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    const teachers = await Teacher.find({}).sort({ createdAt: -1 });
    return res.status(200).json(teachers.map(safeTeacher));
  } catch (error) {
    return next(error);
  }
});

router.put("/admin/teachers/:email/approve", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    const targetEmail = sanitizeString(req.params.email, 254).toLowerCase();
    const teacher = await Teacher.findOne({ email: targetEmail });
    if (!teacher) {
      return next(new AppError("Teacher not found.", 404));
    }
    teacher.status = "approved";
    await teacher.save();
    return res.status(200).json(safeTeacher(teacher));
  } catch (error) {
    return next(error);
  }
});

router.put("/admin/teachers/:email/reject", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    const targetEmail = sanitizeString(req.params.email, 254).toLowerCase();
    const teacher = await Teacher.findOne({ email: targetEmail });
    if (!teacher) {
      return next(new AppError("Teacher not found.", 404));
    }
    teacher.status = "rejected";
    await teacher.save();
    return res.status(200).json(safeTeacher(teacher));
  } catch (error) {
    return next(error);
  }
});

router.delete("/admin/teachers/:email", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    const targetEmail = sanitizeString(req.params.email, 254).toLowerCase();
    const result = await Teacher.findOneAndDelete({ email: targetEmail });
    if (!result) {
      return next(new AppError("Teacher not found.", 404));
    }
    return res.status(200).json({ success: true });
  } catch (error) {
    return next(error);
  }
});

// ---------- Protected Database Seed Route (Explicit Opt-In Only) ----------

router.post("/seed", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    if (process.env.NODE_ENV === "production" || process.env.ALLOW_SEED !== "true") {
      return next(
        new AppError(
          "Database seeding is disabled. It is only allowed in non-production environments with ALLOW_SEED=true.",
          403
        )
      );
    }

    await Student.deleteMany({});
    await Teacher.deleteMany({});
    await GroupTarget.deleteMany({});

    const initialStudents = [
      {
        name: "Rahul Sharma",
        regNo: "230120101",
        college: "C. V. Raman Global University",
        branch: "CSE",
        group: "4",
        timeline: { tenth: true, twelfth: true, diploma: false, btech: true },
        marks: {
          tenth: { board: "CBSE", score: 91.2 },
          twelfth: { board: "CHSE Odisha", score: 84.5 },
          diploma: { stream: "", score: null, weak: "" },
          btech: [
            {
              sem: 1,
              subjects: [
                { name: "Mathematics - I", score: 72 },
                { name: "Engineering Physics", score: 80 },
                { name: "Basic Electrical Engineering", score: 68 },
                { name: "Engineering Graphics", score: 85 }
              ]
            },
            {
              sem: 2,
              subjects: [
                { name: "Mathematics - II", score: 68 },
                { name: "Engineering Chemistry", score: 74 },
                { name: "Basic Electronics Engineering", score: 44 },
                { name: "Programming in C", score: 88 }
              ]
            },
            {
              sem: 3,
              subjects: [
                { name: "Data Structures", score: 62 },
                { name: "Discrete Mathematics", score: 71 },
                { name: "Digital Logic Design", score: 80 },
                { name: "OOP using Java", score: 85 }
              ]
            },
            {
              sem: 4,
              subjects: [
                { name: "Database Management Systems", score: 75 },
                { name: "Computer Org & Architecture", score: 69 },
                { name: "Design & Analysis of Algorithms", score: 48 },
                { name: "Formal Languages & Automata", score: 65 }
              ]
            },
            {
              sem: 5,
              subjects: [
                { name: "Operating Systems", score: 78 },
                { name: "Computer Networks", score: 82 },
                { name: "Software Engineering", score: 80 },
                { name: "Microprocessors & Microcontrollers", score: 71 }
              ]
            }
          ]
        },
        cgpa: 7.23,
        weakSubjects: [
          { name: "Basic Electronics Engineering", score: 44, reason: "B.Tech Sem 2 (Score: 44/100)" },
          { name: "Design & Analysis of Algorithms", score: 48, reason: "B.Tech Sem 4 (Score: 48/100)" }
        ]
      },
      {
        name: "Ananya Misra",
        regNo: "230120105",
        college: "C. V. Raman Global University",
        branch: "CSE",
        group: "4",
        timeline: { tenth: true, twelfth: true, diploma: false, btech: true },
        marks: {
          tenth: { board: "ICSE", score: 94.6 },
          twelfth: { board: "CBSE", score: 92.4 },
          diploma: { stream: "", score: null, weak: "" },
          btech: [
            {
              sem: 1,
              subjects: [
                { name: "Mathematics - I", score: 88 },
                { name: "Engineering Physics", score: 92 },
                { name: "Basic Electrical Engineering", score: 85 },
                { name: "Engineering Graphics", score: 90 }
              ]
            },
            {
              sem: 2,
              subjects: [
                { name: "Mathematics - II", score: 90 },
                { name: "Engineering Chemistry", score: 94 },
                { name: "Basic Electronics Engineering", score: 82 },
                { name: "Programming in C", score: 96 }
              ]
            },
            {
              sem: 3,
              subjects: [
                { name: "Data Structures", score: 91 },
                { name: "Discrete Mathematics", score: 85 },
                { name: "Digital Logic Design", score: 49 },
                { name: "OOP using Java", score: 94 }
              ]
            },
            {
              sem: 4,
              subjects: [
                { name: "Database Management Systems", score: 92 },
                { name: "Computer Org & Architecture", score: 88 },
                { name: "Design & Analysis of Algorithms", score: 87 },
                { name: "Formal Languages & Automata", score: 90 }
              ]
            },
            {
              sem: 5,
              subjects: [
                { name: "Operating Systems", score: 93 },
                { name: "Computer Networks", score: 95 },
                { name: "Software Engineering", score: 92 },
                { name: "Microprocessors & Microcontrollers", score: 88 }
              ]
            }
          ]
        },
        cgpa: 8.95,
        weakSubjects: [
          { name: "Digital Logic Design", score: 49, reason: "B.Tech Sem 3 (Score: 49/100)" }
        ]
      },
      {
        name: "Siddharth Das",
        regNo: "230120110",
        college: "C. V. Raman Global University",
        branch: "CSE",
        group: "4",
        timeline: { tenth: true, twelfth: false, diploma: true, btech: true },
        marks: {
          tenth: { board: "BSE Odisha", score: 82.0 },
          twelfth: { board: "", score: null },
          diploma: { stream: "Information Technology", score: 81.5, weak: "Applied Mathematics" },
          btech: [
            {
              sem: 3,
              subjects: [
                { name: "Data Structures", score: 55 },
                { name: "Discrete Mathematics", score: 43 },
                { name: "Digital Logic Design", score: 62 },
                { name: "OOP using Java", score: 65 }
              ]
            },
            {
              sem: 4,
              subjects: [
                { name: "Database Management Systems", score: 68 },
                { name: "Computer Org & Architecture", score: 52 },
                { name: "Design & Analysis of Algorithms", score: 46 },
                { name: "Formal Languages & Automata", score: 58 }
              ]
            },
            {
              sem: 5,
              subjects: [
                { name: "Operating Systems", score: 64 },
                { name: "Computer Networks", score: 70 },
                { name: "Software Engineering", score: 68 },
                { name: "Microprocessors & Microcontrollers", score: 55 }
              ]
            }
          ]
        },
        cgpa: 5.92,
        weakSubjects: [
          { name: "Discrete Mathematics", score: 43, reason: "B.Tech Sem 3 (Score: 43/100)" },
          { name: "Design & Analysis of Algorithms", score: 46, reason: "B.Tech Sem 4 (Score: 46/100)" },
          { name: "Applied Mathematics", score: 50, reason: "Flagged in Diploma Records" }
        ]
      }
    ];

    const seedTeacherPassword = process.env.SEED_TEACHER_PASSWORD || "ChangeMe@2026!";
    const hashedSeedPassword = await bcrypt.hash(seedTeacherPassword, 12);

    const initialTeachers = [
      {
        name: "Dr. Priyadarshi Sen",
        email: "priyadarshi@cvrgi.edu.in",
        password: hashedSeedPassword,
        college: "C. V. Raman Global University",
        branch: "CSE",
        group: "4",
        status: "pending"
      },
      {
        name: "Prof. Mamata Mohanty",
        email: "mamata@cvrgi.edu.in",
        password: hashedSeedPassword,
        college: "C. V. Raman Global University",
        branch: "CSIT",
        group: "2",
        status: "approved"
      }
    ];

    const initialGroupTargets = [
      { groupKey: "C. V. Raman Global University_CSE_4", target: 30 },
      { groupKey: "C. V. Raman Global University_CSIT_2", target: 25 }
    ];

    await Student.insertMany(initialStudents);
    await Teacher.insertMany(initialTeachers);
    await GroupTarget.insertMany(initialGroupTargets);

    return res.status(200).json({ message: "Database seeded successfully." });
  } catch (error) {
    return next(error);
  }
});

// ---------- Protected AI Proxy Route (Server-Side Key Only) ----------

router.post(
  "/ai/chat",
  authenticate,
  requireRole("student", "teacher", "admin"),
  aiLimiter,
  async (req, res, next) => {
    try {
      const serverKey = process.env.NVIDIA_API_KEY && process.env.NVIDIA_API_KEY.trim();
      if (!serverKey) {
        return next(
          new AppError(
            "AI provider is not configured on the server. Please set NVIDIA_API_KEY in backend/.env.",
            503
          )
        );
      }

      const { model, messages, temperature, max_tokens } = validateAiChat(req.body);

      const response = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${serverKey}`
        },
        body: JSON.stringify({ model, messages, temperature, max_tokens }),
        signal: AbortSignal.timeout(30000)
      });

      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const providerMsg = data?.error?.message || data?.detail || `AI provider returned HTTP ${response.status}.`;
        return next(new AppError(providerMsg, response.status >= 500 ? 502 : response.status));
      }

      return res.status(200).json(data);
    } catch (error) {
      if (error.name === "TimeoutError" || error.name === "AbortError") {
        return next(new AppError("AI provider request timed out. Please try again.", 504));
      }
      return next(error);
    }
  }
);

export default router;
