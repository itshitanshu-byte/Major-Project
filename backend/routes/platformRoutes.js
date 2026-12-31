import express from "express";
import User from "../models/User.js";
import Student from "../models/Student.js";
import Teacher from "../models/Teacher.js";
import AcademicRecord from "../models/AcademicRecord.js";
import Attendance from "../models/Attendance.js";
import Announcement from "../models/Announcement.js";
import LearningResource from "../models/LearningResource.js";
import PlacementDrive from "../models/PlacementDrive.js";
import InstitutionConfig from "../models/InstitutionConfig.js";
import { authenticate, isAdminRole, requireApprovedTeacher, requireRole } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { sanitizeQueryString } from "../middleware/security.js";
import { sanitizeString } from "../middleware/validate.js";
import { logAudit } from "../services/auditService.js";

const router = express.Router();

// ---------- Phase 6: Institution Config & Analytics ----------

router.get("/admin/config", authenticate, async (req, res, next) => {
  try {
    let config = await InstitutionConfig.findOne({ key: "default" });
    if (!config) {
      config = await InstitutionConfig.create({ key: "default" });
    }
    return res.status(200).json(config);
  } catch (error) {
    return next(error);
  }
});

router.put("/admin/config", authenticate, requireRole("super_admin"), async (req, res, next) => {
  try {
    const update = { updatedBy: req.user.email || req.user.role };
    if (typeof req.body?.institutionName === "string") update.institutionName = sanitizeString(req.body.institutionName, 160);
    if (typeof req.body?.academicYear === "string") update.academicYear = sanitizeString(req.body.academicYear, 30);
    if (req.body?.minAttendancePercentage !== undefined) {
      const val = Number(req.body.minAttendancePercentage);
      if (!Number.isFinite(val) || val < 0 || val > 100) return next(new AppError("minAttendancePercentage must be 0-100.", 400));
      update.minAttendancePercentage = val;
    }
    if (req.body?.passingPercentage !== undefined) {
      const val = Number(req.body.passingPercentage);
      if (!Number.isFinite(val) || val < 0 || val > 100) return next(new AppError("passingPercentage must be 0-100.", 400));
      update.passingPercentage = val;
    }
    if (Array.isArray(req.body?.gradingRules) && req.body.gradingRules.length > 0) {
      update.gradingRules = req.body.gradingRules;
    }
    const config = await InstitutionConfig.findOneAndUpdate({ key: "default" }, update, { new: true, upsert: true });
    await logAudit({ req, action: "update_config", resource: "InstitutionConfig", resourceId: config._id });
    return res.status(200).json(config);
  } catch (error) {
    return next(error);
  }
});

router.get("/admin/analytics", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    const [branchStats, recordCount, passedRecords, totalAttendance, presentAttendance] = await Promise.all([
      Student.aggregate([
        { $group: { _id: "$branch", studentCount: { $sum: 1 }, avgCgpa: { $avg: "$cgpa" } } },
        { $sort: { studentCount: -1 } }
      ]),
      AcademicRecord.countDocuments(),
      AcademicRecord.countDocuments({ resultStatus: "pass" }),
      Attendance.countDocuments(),
      Attendance.countDocuments({ status: { $in: ["present", "late", "excused"] } })
    ]);

    return res.status(200).json({
      byBranch: branchStats.map((b) => ({
        branch: b._id,
        studentCount: b.studentCount,
        averageCgpa: Math.round(Number(b.avgCgpa || 0) * 100) / 100
      })),
      passPercentage: recordCount > 0 ? Math.round((passedRecords / recordCount) * 10000) / 100 : null,
      totalAcademicRecords: recordCount,
      overallAttendancePercentage:
        totalAttendance > 0 ? Math.round((presentAttendance / totalAttendance) * 10000) / 100 : null
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/admin/users", authenticate, requireRole("super_admin"), async (req, res, next) => {
  try {
    const users = await User.find().sort({ createdAt: -1 }).limit(100);
    return res.status(200).json(users);
  } catch (error) {
    return next(error);
  }
});

router.put("/admin/users/:id/status", authenticate, requireRole("super_admin"), async (req, res, next) => {
  try {
    const status = sanitizeString(req.body?.status, 30);
    if (!["active", "pending", "suspended", "rejected"].includes(status)) {
      return next(new AppError("Invalid status value.", 400));
    }
    const user = await User.findByIdAndUpdate(req.params.id, { status }, { new: true });
    if (!user) return next(new AppError("User not found.", 404));
    await logAudit({ req, action: "update_user_status", resource: "User", resourceId: user._id, metadata: { status } });
    return res.status(200).json(user);
  } catch (error) {
    return next(error);
  }
});

// ---------- Phase 7: Communication Centre (Announcements) ----------

router.get("/announcements", authenticate, async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === "student") {
      filter.targetRole = { $in: ["all", "student"] };
    } else if (req.user.role === "teacher") {
      filter.targetRole = { $in: ["all", "teacher"] };
    }
    const items = await Announcement.find(filter).sort({ pinned: -1, createdAt: -1 }).limit(50);
    return res.status(200).json(items);
  } catch (error) {
    return next(error);
  }
});

router.post("/announcements", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const title = sanitizeString(req.body?.title, 180);
    const body = sanitizeString(req.body?.body, 3000);
    if (!title || !body) return next(new AppError("Announcement title and body are required.", 400));

    const item = await Announcement.create({
      title,
      body,
      author: req.user.userId || null,
      authorEmail: req.user.email || "",
      authorRole: req.user.role || "",
      targetRole: ["all", "student", "teacher"].includes(req.body?.targetRole) ? req.body.targetRole : "all",
      branch: sanitizeString(req.body?.branch, 40),
      group: sanitizeString(req.body?.group, 20),
      pinned: Boolean(req.body?.pinned)
    });
    await logAudit({ req, action: "create_announcement", resource: "Announcement", resourceId: item._id });
    return res.status(201).json(item);
  } catch (error) {
    return next(error);
  }
});

// ---------- Phase 7: Learning Management System (Resources) ----------

router.get("/resources", authenticate, async (req, res, next) => {
  try {
    const filter = {};
    const subjectName = sanitizeQueryString(req.query.subjectName);
    const type = sanitizeQueryString(req.query.type);
    if (subjectName) filter.subjectName = subjectName;
    if (type) filter.type = type;
    const resources = await LearningResource.find(filter).sort({ createdAt: -1 }).limit(100);
    return res.status(200).json(resources);
  } catch (error) {
    return next(error);
  }
});

router.post("/resources", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const title = sanitizeString(req.body?.title, 180);
    if (!title) return next(new AppError("Resource title is required.", 400));
    const item = await LearningResource.create({
      title,
      description: sanitizeString(req.body?.description, 1000),
      type: ["notes", "pdf", "video", "link", "slides"].includes(req.body?.type) ? req.body.type : "notes",
      subjectName: sanitizeString(req.body?.subjectName, 140),
      url: sanitizeString(req.body?.url, 500),
      file: req.body?.fileId || null,
      branch: sanitizeString(req.body?.branch, 40),
      semester: req.body?.semester ? Number(req.body.semester) : null,
      uploadedBy: req.user.userId || null
    });
    return res.status(201).json(item);
  } catch (error) {
    return next(error);
  }
});

router.delete("/resources/:id", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const deleted = await LearningResource.findByIdAndDelete(req.params.id);
    if (!deleted) return next(new AppError("Resource not found.", 404));
    return res.status(200).json({ success: true });
  } catch (error) {
    return next(error);
  }
});

// ---------- Phase 7: Placement Management System ----------

router.get("/placements", authenticate, async (req, res, next) => {
  try {
    const drives = await PlacementDrive.find().sort({ createdAt: -1 }).limit(50);
    if (req.user.role === "student") {
      return res.status(200).json(
        drives.map((d) => ({
          _id: d._id,
          companyName: d.companyName,
          roleTitle: d.roleTitle,
          description: d.description,
          packageCtc: d.packageCtc,
          minCgpa: d.minCgpa,
          eligibleBranches: d.eligibleBranches,
          deadline: d.deadline,
          status: d.status,
          applicantsCount: d.applications.length
        }))
      );
    }
    return res.status(200).json(drives);
  } catch (error) {
    return next(error);
  }
});

router.post("/placements", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    const companyName = sanitizeString(req.body?.companyName, 140);
    const roleTitle = sanitizeString(req.body?.roleTitle, 140);
    const deadline = req.body?.deadline ? new Date(req.body.deadline) : null;
    if (!companyName || !roleTitle || !deadline || Number.isNaN(deadline.getTime())) {
      return next(new AppError("companyName, roleTitle, and valid deadline are required.", 400));
    }
    const drive = await PlacementDrive.create({
      companyName,
      roleTitle,
      description: sanitizeString(req.body?.description, 2000),
      packageCtc: sanitizeString(req.body?.packageCtc, 80),
      minCgpa: Number(req.body?.minCgpa) || 6.0,
      eligibleBranches: Array.isArray(req.body?.eligibleBranches) ? req.body.eligibleBranches.map((b) => sanitizeString(String(b), 40)) : [],
      deadline,
      createdBy: req.user.userId || null
    });
    await logAudit({ req, action: "create_placement_drive", resource: "PlacementDrive", resourceId: drive._id });
    return res.status(201).json(drive);
  } catch (error) {
    return next(error);
  }
});

router.post("/placements/:id/apply", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = req.user.studentId
      ? await Student.findById(req.user.studentId)
      : await Student.findOne({ $or: [{ user: req.user.userId }, { regNo: req.user.regNo }] });
    if (!student) return next(new AppError("Student profile not found.", 404));

    const drive = await PlacementDrive.findById(req.params.id);
    if (!drive) return next(new AppError("Placement drive not found.", 404));
    if (drive.status !== "open") return next(new AppError("This placement drive is closed.", 400));

    const already = drive.applications.some((a) => String(a.student) === String(student._id));
    if (already) return next(new AppError("You have already applied for this drive.", 409));

    drive.applications.push({ student: student._id, status: "applied" });
    await drive.save();
    return res.status(201).json({ success: true, message: "Application submitted. Eligibility and selection are determined by the recruiter." });
  } catch (error) {
    return next(error);
  }
});

// ---------- Phase 7: Authorized CSV Export ----------

router.get("/reports/export/students.csv", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === "teacher" && req.teacher) {
      filter.college = req.teacher.college;
      filter.branch = req.teacher.branch;
      filter.group = req.teacher.group;
    }
    const students = await Student.find(filter).sort({ name: 1 }).limit(1000);
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const header = ["RegNo", "Name", "Branch", "Group", "CGPA", "WeakSubjectsCount"].join(",");
    const rows = students.map((s) =>
      [esc(s.regNo), esc(s.name), esc(s.branch), esc(s.group), esc(s.cgpa), esc(s.weakSubjects?.length || 0)].join(",")
    );
    const csv = [header, ...rows].join("\n");

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="evalx-students-report.csv"');
    return res.status(200).send(csv);
  } catch (error) {
    return next(error);
  }
});

export default router;
