import express from "express";
import Student from "../models/Student.js";
import Teacher from "../models/Teacher.js";
import Department from "../models/Department.js";
import Subject from "../models/Subject.js";
import Semester from "../models/Semester.js";
import AcademicRecord from "../models/AcademicRecord.js";
import Attendance from "../models/Attendance.js";
import Assignment from "../models/Assignment.js";
import Notification from "../models/Notification.js";
import AuditLog from "../models/AuditLog.js";
import AIReport from "../models/AIReport.js";
import { authenticate, isAdminRole, requireApprovedTeacher, requireRole } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { sanitizeQueryString } from "../middleware/security.js";
import { sanitizeString } from "../middleware/validate.js";
import {
  DEFAULT_GRADING_RULES,
  calculateStudentPerformance,
  evaluateAcademicRecord
} from "../services/academicCalcService.js";
import { analyzeStudentRisk } from "../services/atRiskService.js";
import { logAudit } from "../services/auditService.js";
import { buildPaginationMeta, parsePagination } from "../utils/pagination.js";

const router = express.Router();

// Helper to resolve the current student document from JWT
async function resolveStudentFromReq(req) {
  if (req.user.studentId) {
    const byId = await Student.findById(req.user.studentId);
    if (byId) return byId;
  }
  if (req.user.regNo) {
    const byReg = await Student.findOne({ regNo: req.user.regNo });
    if (byReg) return byReg;
  }
  if (req.user.userId) {
    const byUser = await Student.findOne({ user: req.user.userId });
    if (byUser) return byUser;
  }
  return null;
}

// Helper to resolve the current teacher document from JWT
async function resolveTeacherFromReq(req) {
  if (req.teacher) return req.teacher;
  if (req.user.teacherId) {
    const byId = await Teacher.findById(req.user.teacherId);
    if (byId) return byId;
  }
  if (req.user.email) {
    const byEmail = await Teacher.findOne({ email: req.user.email });
    if (byEmail) return byEmail;
  }
  return null;
}

// ---------- Student Profile & Academic APIs ----------

router.get("/students/profile", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudentFromReq(req);
    if (!student) return next(new AppError("Student profile not found.", 404));
    await student.populate("department", "name code");
    return res.status(200).json(student);
  } catch (error) {
    return next(error);
  }
});

router.put("/students/profile", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudentFromReq(req);
    if (!student) return next(new AppError("Student profile not found.", 404));

    const allowed = {};
    if (typeof req.body?.name === "string") allowed.name = sanitizeString(req.body.name, 120);
    if (typeof req.body?.phone === "string") allowed.phone = sanitizeString(req.body.phone, 25);
    if (req.body?.currentSemester !== undefined) {
      const sem = Number(req.body.currentSemester);
      if (!Number.isInteger(sem) || sem < 1 || sem > 12) {
        return next(new AppError("currentSemester must be an integer between 1 and 12.", 400));
      }
      allowed.currentSemester = sem;
    }
    if (req.body?.admissionYear !== undefined && req.body.admissionYear !== null) {
      const yr = Number(req.body.admissionYear);
      if (!Number.isInteger(yr) || yr < 1990 || yr > 2100) {
        return next(new AppError("admissionYear must be a valid year.", 400));
      }
      allowed.admissionYear = yr;
    }
    if (Array.isArray(req.body?.skills)) {
      allowed.skills = req.body.skills.map((s) => sanitizeString(String(s), 60)).filter(Boolean).slice(0, 50);
    }
    if (Array.isArray(req.body?.projects)) {
      allowed.projects = req.body.projects.slice(0, 20).map((p) => ({
        title: sanitizeString(p?.title, 140) || "Untitled Project",
        description: sanitizeString(p?.description, 1000),
        techStack: Array.isArray(p?.techStack) ? p.techStack.map((t) => sanitizeString(String(t), 40)).filter(Boolean) : [],
        repoUrl: sanitizeString(p?.repoUrl, 300),
        demoUrl: sanitizeString(p?.demoUrl, 300),
        documentFileId: sanitizeString(p?.documentFileId, 60)
      }));
    }
    if (Array.isArray(req.body?.certifications)) {
      allowed.certifications = req.body.certifications.slice(0, 30).map((c) => ({
        title: sanitizeString(c?.title, 140) || "Certification",
        issuer: sanitizeString(c?.issuer, 120),
        issuedDate: c?.issuedDate ? new Date(c.issuedDate) : null,
        credentialUrl: sanitizeString(c?.credentialUrl, 300),
        fileId: sanitizeString(c?.fileId, 60)
      }));
    }

    Object.assign(student, allowed);
    await student.save();
    await logAudit({ req, action: "update_profile", resource: "Student", resourceId: student._id });
    return res.status(200).json(student);
  } catch (error) {
    return next(error);
  }
});

router.get("/students/academic-records", authenticate, requireRole("student", "teacher", "admin"), async (req, res, next) => {
  try {
    let studentId = req.query.studentId ? sanitizeQueryString(req.query.studentId) : null;
    if (req.user.role === "student") {
      const student = await resolveStudentFromReq(req);
      if (!student) return next(new AppError("Student profile not found.", 404));
      studentId = String(student._id);
    }
    if (!studentId) return next(new AppError("studentId query parameter is required.", 400));

    const filter = { student: studentId };
    const semesterNumber = req.query.semesterNumber ? Number(req.query.semesterNumber) : null;
    if (semesterNumber && Number.isInteger(semesterNumber)) filter.semesterNumber = semesterNumber;
    const academicYear = sanitizeQueryString(req.query.academicYear);
    if (academicYear) filter.academicYear = academicYear;

    const records = await AcademicRecord.find(filter)
      .populate("subject", "name code credits")
      .sort({ semesterNumber: 1, subjectName: 1 });

    const performance = calculateStudentPerformance(records);
    return res.status(200).json({ records, performance });
  } catch (error) {
    return next(error);
  }
});

router.post("/students/academic-records", authenticate, requireRole("student", "teacher", "admin"), async (req, res, next) => {
  try {
    let targetStudent = null;
    if (req.user.role === "student") {
      targetStudent = await resolveStudentFromReq(req);
    } else if (req.body?.studentId) {
      targetStudent = await Student.findById(req.body.studentId);
    }
    if (!targetStudent) return next(new AppError("Student not found.", 404));

    const semesterNumber = Number(req.body?.semesterNumber);
    if (!Number.isInteger(semesterNumber) || semesterNumber < 1 || semesterNumber > 12) {
      return next(new AppError("semesterNumber must be an integer between 1 and 12.", 400));
    }
    const academicYear = sanitizeString(req.body?.academicYear, 20) || "2025-26";

    let subjectDoc = null;
    if (req.body?.subjectId) {
      subjectDoc = await Subject.findById(req.body.subjectId);
    }

    const subjectName = sanitizeString(req.body?.subjectName, 140) || subjectDoc?.name || "";
    if (!subjectName) return next(new AppError("subjectName or valid subjectId is required.", 400));

    const subjectCode = sanitizeString(req.body?.subjectCode, 30) || subjectDoc?.code || "";
    const credits = req.body?.credits !== undefined ? req.body.credits : (subjectDoc?.credits ?? 3);
    const maxInternalMarks = req.body?.maxInternalMarks !== undefined ? req.body.maxInternalMarks : (subjectDoc?.maxInternalMarks ?? 40);
    const maxExternalMarks = req.body?.maxExternalMarks !== undefined ? req.body.maxExternalMarks : (subjectDoc?.maxExternalMarks ?? 60);
    const gradingRules = subjectDoc?.gradingRules?.length > 0 ? subjectDoc.gradingRules : DEFAULT_GRADING_RULES;

    const evaluated = evaluateAcademicRecord({
      internalMarks: req.body?.internalMarks ?? 0,
      externalMarks: req.body?.externalMarks ?? 0,
      maxInternalMarks,
      maxExternalMarks,
      credits,
      gradingRules,
      resultStatus: req.body?.resultStatus || null
    });

    const record = await AcademicRecord.create({
      student: targetStudent._id,
      semester: req.body?.semesterId || null,
      semesterNumber,
      subject: subjectDoc?._id || null,
      subjectName,
      subjectCode,
      academicYear,
      ...evaluated,
      remarks: sanitizeString(req.body?.remarks, 300),
      recordedBy: req.user.userId || null
    });

    // Recompute semester SGPA & student overall weighted CGPA from all stored records
    const allRecords = await AcademicRecord.find({ student: targetStudent._id });
    const performance = calculateStudentPerformance(allRecords);
    const semSummary = performance.semesters.find((s) => s.semesterNumber === semesterNumber);
    if (semSummary && semSummary.sgpa !== null) {
      await AcademicRecord.updateMany(
        { student: targetStudent._id, semesterNumber, academicYear },
        { sgpa: semSummary.sgpa }
      );
      record.sgpa = semSummary.sgpa;
    }

    if (performance.cgpa !== null) {
      targetStudent.cgpa = performance.cgpa;
      await targetStudent.save();
    }

    await logAudit({
      req,
      action: "create_academic_record",
      resource: "AcademicRecord",
      resourceId: record._id,
      metadata: { studentId: String(targetStudent._id), subjectName, semesterNumber }
    });

    return res.status(201).json({ record, performance });
  } catch (error) {
    return next(error);
  }
});

router.get("/students/performance", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudentFromReq(req);
    if (!student) return next(new AppError("Student profile not found.", 404));

    const records = await AcademicRecord.find({ student: student._id }).sort({ semesterNumber: 1 });
    const performance = calculateStudentPerformance(records);
    const attendanceDocs = await Attendance.find({ student: student._id });
    const attendancePct =
      attendanceDocs.length > 0
        ? Math.round(
            (attendanceDocs.filter((a) => ["present", "late", "excused"].includes(a.status)).length /
              attendanceDocs.length) *
              10000
          ) / 100
        : null;

    return res.status(200).json({
      student: { id: student._id, name: student.name, regNo: student.regNo, branch: student.branch, group: student.group },
      performance,
      attendance: {
        totalClasses: attendanceDocs.length,
        percentage: attendancePct
      },
      hasStructuredRecords: records.length > 0
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/students/attendance", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudentFromReq(req);
    if (!student) return next(new AppError("Student profile not found.", 404));

    const docs = await Attendance.find({ student: student._id })
      .populate("subject", "name code")
      .sort({ date: -1 });

    const total = docs.length;
    const present = docs.filter((a) => a.status === "present" || a.status === "late" || a.status === "excused").length;
    const percentage = total > 0 ? Math.round((present / total) * 10000) / 100 : null;

    return res.status(200).json({
      records: docs,
      summary: { total, present, absent: total - present, percentage, shortage: percentage !== null && percentage < 75 }
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/students/assignments", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudentFromReq(req);
    if (!student) return next(new AppError("Student profile not found.", 404));

    const assignments = await Assignment.find({
      status: { $in: ["published", "closed"] },
      $or: [
        { assignedStudents: student._id },
        { branch: student.branch, group: student.group },
        { branch: student.branch, group: "" }
      ]
    })
      .populate("subject", "name code")
      .populate("teacher", "name email")
      .sort({ deadline: 1 });

    return res.status(200).json(assignments);
  } catch (error) {
    return next(error);
  }
});

router.get("/students/notifications", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const userId = req.user.userId || req.user.id;
    if (!userId || !String(userId).match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(200).json([]);
    }
    const items = await Notification.find({ recipient: userId }).sort({ createdAt: -1 }).limit(50);
    return res.status(200).json(items);
  } catch (error) {
    return next(error);
  }
});

// ---------- Teacher Academic APIs ----------

router.get("/teachers/profile", authenticate, requireRole("teacher"), async (req, res, next) => {
  try {
    const teacher = await resolveTeacherFromReq(req);
    if (!teacher) return next(new AppError("Teacher profile not found.", 404));
    await teacher.populate("department", "name code");
    await teacher.populate("subjectsHandled", "name code semester credits");
    return res.status(200).json(teacher);
  } catch (error) {
    return next(error);
  }
});

router.get("/teachers/students", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const { page, limit, skip, sort } = parsePagination(req.query, {
      defaultLimit: 20,
      allowedSortFields: ["name", "regNo", "cgpa", "createdAt"],
      defaultSort: "name"
    });

    const filter = {};
    if (req.user.role === "teacher" && req.teacher) {
      filter.college = req.teacher.college;
      filter.branch = req.teacher.branch;
      filter.group = req.teacher.group;
    } else {
      const branch = sanitizeQueryString(req.query.branch);
      const group = sanitizeQueryString(req.query.group);
      if (branch) filter.branch = branch;
      if (group) filter.group = group;
    }

    const search = sanitizeQueryString(req.query.search);
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { name: { $regex: escaped, $options: "i" } },
        { regNo: { $regex: escaped, $options: "i" } }
      ];
    }

    const [students, total] = await Promise.all([
      Student.find(filter).sort(sort).skip(skip).limit(limit),
      Student.countDocuments(filter)
    ]);

    return res.status(200).json({ data: students, pagination: buildPaginationMeta({ total, page, limit }) });
  } catch (error) {
    return next(error);
  }
});

router.get("/teachers/classes", authenticate, requireRole("teacher"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const teacher = await resolveTeacherFromReq(req);
    const classes = teacher.assignedClasses?.length > 0
      ? teacher.assignedClasses
      : [{ branch: teacher.branch, group: teacher.group, semester: null }];
    return res.status(200).json(classes);
  } catch (error) {
    return next(error);
  }
});

router.get("/teachers/subjects", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const filter = req.user.role === "teacher" && req.teacher ? { teacher: req.teacher._id } : {};
    const subjects = await Subject.find(filter).populate("department", "name code").sort({ semester: 1, name: 1 });
    return res.status(200).json(subjects);
  } catch (error) {
    return next(error);
  }
});

router.get("/teachers/student-performance", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === "teacher" && req.teacher) {
      filter.college = req.teacher.college;
      filter.branch = req.teacher.branch;
      filter.group = req.teacher.group;
    }
    const students = await Student.find(filter).sort({ cgpa: -1 }).limit(100);
    const avgCgpa =
      students.length > 0
        ? Math.round((students.reduce((s, st) => s + Number(st.cgpa || 0), 0) / students.length) * 100) / 100
        : null;
    return res.status(200).json({
      totalStudents: students.length,
      averageCgpa: avgCgpa,
      students: students.map((s) => ({
        id: s._id,
        name: s.name,
        regNo: s.regNo,
        branch: s.branch,
        group: s.group,
        cgpa: s.cgpa,
        weakSubjectCount: s.weakSubjects?.length || 0
      }))
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/teachers/at-risk-students", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === "teacher" && req.teacher) {
      filter.college = req.teacher.college;
      filter.branch = req.teacher.branch;
      filter.group = req.teacher.group;
    }
    const students = await Student.find(filter).limit(100);
    const assessments = await Promise.all(students.map((s) => analyzeStudentRisk(s)));
    const atRisk = assessments.filter((a) => a.riskCategory === "high" || a.riskCategory === "medium");
    return res.status(200).json({
      totalEvaluated: students.length,
      highRiskCount: assessments.filter((a) => a.riskCategory === "high").length,
      mediumRiskCount: assessments.filter((a) => a.riskCategory === "medium").length,
      lowRiskCount: assessments.filter((a) => a.riskCategory === "low").length,
      insufficientDataCount: assessments.filter((a) => a.riskCategory === "insufficient_data").length,
      atRiskStudents: atRisk.sort((a, b) => b.riskScore - a.riskScore),
      allAssessments: assessments
    });
  } catch (error) {
    return next(error);
  }
});

// Teacher-scoped assignment convenience routes (delegate to Assignment model)
router.get("/teachers/assignments", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const filter = req.user.role === "teacher" && req.teacher ? { teacher: req.teacher._id } : {};
    const assignments = await Assignment.find(filter).populate("subject", "name code").sort({ createdAt: -1 });
    return res.status(200).json(assignments);
  } catch (error) {
    return next(error);
  }
});

router.post("/teachers/assignments", authenticate, requireRole("teacher"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const title = sanitizeString(req.body?.title, 180);
    if (!title) return next(new AppError("Assignment title is required.", 400));
    const deadline = req.body?.deadline ? new Date(req.body.deadline) : null;
    if (!deadline || Number.isNaN(deadline.getTime())) {
      return next(new AppError("Valid deadline date is required.", 400));
    }

    const assignment = await Assignment.create({
      title,
      description: sanitizeString(req.body?.description, 3000),
      subject: req.body?.subjectId || null,
      subjectName: sanitizeString(req.body?.subjectName, 140),
      teacher: req.teacher._id,
      branch: sanitizeString(req.body?.branch, 40) || req.teacher.branch,
      group: sanitizeString(req.body?.group, 20) || req.teacher.group,
      deadline,
      maxMarks: Number(req.body?.maxMarks) || 100,
      status: req.body?.status === "draft" ? "draft" : "published"
    });
    await logAudit({ req, action: "create_assignment", resource: "Assignment", resourceId: assignment._id });
    return res.status(201).json(assignment);
  } catch (error) {
    return next(error);
  }
});

router.put("/teachers/assignments/:id", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const assignment = await Assignment.findById(req.params.id);
    if (!assignment) return next(new AppError("Assignment not found.", 404));
    if (req.user.role === "teacher" && String(assignment.teacher) !== String(req.teacher._id)) {
      return next(new AppError("Access denied. You can only modify your own assignments.", 403));
    }
    if (typeof req.body?.title === "string") assignment.title = sanitizeString(req.body.title, 180);
    if (typeof req.body?.description === "string") assignment.description = sanitizeString(req.body.description, 3000);
    if (req.body?.deadline) assignment.deadline = new Date(req.body.deadline);
    if (req.body?.maxMarks !== undefined) assignment.maxMarks = Number(req.body.maxMarks);
    if (["draft", "published", "closed", "archived"].includes(req.body?.status)) assignment.status = req.body.status;
    await assignment.save();
    return res.status(200).json(assignment);
  } catch (error) {
    return next(error);
  }
});

// ---------- Administrator Dashboard, Departments, Subjects, Audit Logs ----------

router.get("/admin/dashboard", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    const [
      totalStudents,
      totalTeachers,
      approvedTeachers,
      pendingTeachers,
      departmentsCount,
      subjectsCount,
      aiReportsCount,
      recentAuditLogs
    ] = await Promise.all([
      Student.countDocuments(),
      Teacher.countDocuments(),
      Teacher.countDocuments({ status: "approved" }),
      Teacher.countDocuments({ status: "pending" }),
      Department.countDocuments(),
      Subject.countDocuments(),
      AIReport.countDocuments(),
      AuditLog.find().sort({ createdAt: -1 }).limit(10)
    ]);

    return res.status(200).json({
      stats: {
        totalStudents,
        totalTeachers,
        approvedTeachers,
        pendingTeachers,
        departmentsCount,
        subjectsCount,
        aiReportsCount
      },
      recentAuditLogs
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/admin/students", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    const { page, limit, skip, sort } = parsePagination(req.query, {
      defaultLimit: 20,
      allowedSortFields: ["name", "regNo", "cgpa", "branch", "createdAt"],
      defaultSort: "-createdAt"
    });
    const filter = {};
    const branch = sanitizeQueryString(req.query.branch);
    const group = sanitizeQueryString(req.query.group);
    const search = sanitizeQueryString(req.query.search);
    if (branch) filter.branch = branch;
    if (group) filter.group = group;
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [{ name: { $regex: escaped, $options: "i" } }, { regNo: { $regex: escaped, $options: "i" } }];
    }

    const [students, total] = await Promise.all([
      Student.find(filter).sort(sort).skip(skip).limit(limit),
      Student.countDocuments(filter)
    ]);
    return res.status(200).json({ data: students, pagination: buildPaginationMeta({ total, page, limit }) });
  } catch (error) {
    return next(error);
  }
});

// Department CRUD
router.get("/admin/departments", authenticate, requireRole("admin", "teacher"), async (req, res, next) => {
  try {
    const departments = await Department.find().populate("admin", "name email").sort({ name: 1 });
    return res.status(200).json(departments);
  } catch (error) {
    return next(error);
  }
});

router.post("/admin/departments", authenticate, requireRole("super_admin"), async (req, res, next) => {
  try {
    const name = sanitizeString(req.body?.name, 120);
    const code = sanitizeString(req.body?.code, 20).toUpperCase();
    if (!name || !code) return next(new AppError("Department name and code are required.", 400));

    const dept = await Department.create({
      name,
      code,
      description: sanitizeString(req.body?.description, 500),
      admin: req.body?.adminId || null
    });
    await logAudit({ req, action: "create_department", resource: "Department", resourceId: dept._id, metadata: { code } });
    return res.status(201).json(dept);
  } catch (error) {
    return next(error);
  }
});

router.put("/admin/departments/:id", authenticate, requireRole("super_admin"), async (req, res, next) => {
  try {
    const dept = await Department.findById(req.params.id);
    if (!dept) return next(new AppError("Department not found.", 404));
    if (typeof req.body?.name === "string") dept.name = sanitizeString(req.body.name, 120);
    if (typeof req.body?.code === "string") dept.code = sanitizeString(req.body.code, 20).toUpperCase();
    if (typeof req.body?.description === "string") dept.description = sanitizeString(req.body.description, 500);
    if (req.body?.isActive !== undefined) dept.isActive = Boolean(req.body.isActive);
    await dept.save();
    await logAudit({ req, action: "update_department", resource: "Department", resourceId: dept._id });
    return res.status(200).json(dept);
  } catch (error) {
    return next(error);
  }
});

router.delete("/admin/departments/:id", authenticate, requireRole("super_admin"), async (req, res, next) => {
  try {
    const [studentRefCount, teacherRefCount, subjectRefCount] = await Promise.all([
      Student.countDocuments({ department: req.params.id }),
      Teacher.countDocuments({ department: req.params.id }),
      Subject.countDocuments({ department: req.params.id })
    ]);
    if (studentRefCount + teacherRefCount + subjectRefCount > 0) {
      return next(
        new AppError("Cannot delete department while students, teachers, or subjects reference it.", 409)
      );
    }
    const deleted = await Department.findByIdAndDelete(req.params.id);
    if (!deleted) return next(new AppError("Department not found.", 404));
    await logAudit({ req, action: "delete_department", resource: "Department", resourceId: deleted._id });
    return res.status(200).json({ success: true });
  } catch (error) {
    return next(error);
  }
});

// Subjects & Semesters (helpful for Academic Records, Attendance, Exams)
router.get("/subjects", authenticate, async (req, res, next) => {
  try {
    const { page, limit, skip, sort } = parsePagination(req.query, {
      defaultLimit: 50,
      allowedSortFields: ["name", "code", "semester", "credits", "createdAt"],
      defaultSort: "semester"
    });
    const filter = {};
    const semester = req.query.semester ? Number(req.query.semester) : null;
    if (semester && Number.isInteger(semester)) filter.semester = semester;
    const dept = sanitizeQueryString(req.query.department);
    if (dept) filter.department = dept;
    const search = sanitizeQueryString(req.query.search);
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [{ name: { $regex: escaped, $options: "i" } }, { code: { $regex: escaped, $options: "i" } }];
    }

    const [data, total] = await Promise.all([
      Subject.find(filter).populate("department", "name code").sort(sort).skip(skip).limit(limit),
      Subject.countDocuments(filter)
    ]);
    return res.status(200).json({ data, pagination: buildPaginationMeta({ total, page, limit }) });
  } catch (error) {
    return next(error);
  }
});

router.post("/subjects", authenticate, requireRole("admin", "teacher"), async (req, res, next) => {
  try {
    if (!isAdminRole(req.user.role) && req.user.status !== "approved") {
      return next(new AppError("Approved teacher or admin role required.", 403));
    }
    const name = sanitizeString(req.body?.name, 140);
    const code = sanitizeString(req.body?.code, 30).toUpperCase();
    const semester = Number(req.body?.semester);
    if (!name || !code || !Number.isInteger(semester) || semester < 1 || semester > 12) {
      return next(new AppError("Valid name, code, and semester (1-12) are required.", 400));
    }
    const subject = await Subject.create({
      name,
      code,
      credits: Number(req.body?.credits) || 3,
      semester,
      department: req.body?.departmentId || null,
      teacher: req.body?.teacherId || null,
      maxInternalMarks: req.body?.maxInternalMarks !== undefined ? Number(req.body.maxInternalMarks) : 40,
      maxExternalMarks: req.body?.maxExternalMarks !== undefined ? Number(req.body.maxExternalMarks) : 60,
      gradingRules: Array.isArray(req.body?.gradingRules) ? req.body.gradingRules : []
    });
    return res.status(201).json(subject);
  } catch (error) {
    return next(error);
  }
});

router.get("/semesters", authenticate, async (req, res, next) => {
  try {
    const semesters = await Semester.find().populate("department", "name code").sort({ academicYear: -1, number: 1 });
    return res.status(200).json(semesters);
  } catch (error) {
    return next(error);
  }
});

router.post("/semesters", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    const number = Number(req.body?.number);
    const academicYear = sanitizeString(req.body?.academicYear, 20);
    if (!Number.isInteger(number) || number < 1 || number > 12 || !academicYear) {
      return next(new AppError("Valid semester number (1-12) and academicYear are required.", 400));
    }
    const sem = await Semester.create({
      number,
      academicYear,
      startDate: req.body?.startDate ? new Date(req.body.startDate) : null,
      endDate: req.body?.endDate ? new Date(req.body.endDate) : null,
      department: req.body?.departmentId || null,
      status: ["upcoming", "active", "completed", "archived"].includes(req.body?.status) ? req.body.status : "active"
    });
    return res.status(201).json(sem);
  } catch (error) {
    return next(error);
  }
});

// Audit logs (admin only)
router.get("/admin/audit-logs", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    const { page, limit, skip, sort } = parsePagination(req.query, {
      defaultLimit: 25,
      allowedSortFields: ["createdAt", "action", "resource"],
      defaultSort: "-createdAt"
    });
    const filter = {};
    const action = sanitizeQueryString(req.query.action);
    const resource = sanitizeQueryString(req.query.resource);
    if (action) filter.action = action;
    if (resource) filter.resource = resource;

    const [logs, total] = await Promise.all([
      AuditLog.find(filter).sort(sort).skip(skip).limit(limit),
      AuditLog.countDocuments(filter)
    ]);
    return res.status(200).json({ data: logs, pagination: buildPaginationMeta({ total, page, limit }) });
  } catch (error) {
    return next(error);
  }
});

export default router;
