import express from "express";
import Attendance from "../models/Attendance.js";
import Assignment from "../models/Assignment.js";
import Submission from "../models/Submission.js";
import Examination from "../models/Examination.js";
import Question from "../models/Question.js";
import QuizAttempt from "../models/QuizAttempt.js";
import StudyPlan from "../models/StudyPlan.js";
import Notification from "../models/Notification.js";
import Student from "../models/Student.js";
import Teacher from "../models/Teacher.js";
import { authenticate, isAdminRole, requireApprovedTeacher, requireRole } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { sanitizeQueryString } from "../middleware/security.js";
import { sanitizeString } from "../middleware/validate.js";
import { logAudit } from "../services/auditService.js";
import { buildPaginationMeta, parsePagination } from "../utils/pagination.js";

const router = express.Router();

async function resolveStudent(req) {
  if (req.user.studentId) {
    const s = await Student.findById(req.user.studentId);
    if (s) return s;
  }
  if (req.user.regNo) {
    const s = await Student.findOne({ regNo: req.user.regNo });
    if (s) return s;
  }
  if (req.user.userId) {
    return Student.findOne({ user: req.user.userId });
  }
  return null;
}

async function resolveTeacher(req) {
  if (req.teacher) return req.teacher;
  if (req.user.teacherId) return Teacher.findById(req.user.teacherId);
  if (req.user.email) return Teacher.findOne({ email: req.user.email });
  return null;
}

// ---------- Attendance APIs ----------

router.post("/attendance", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const { studentId, subjectId, date, status, remarks } = req.body || {};
    if (!studentId || !subjectId || !date || !["present", "absent", "late", "excused"].includes(status)) {
      return next(new AppError("studentId, subjectId, date, and valid status (present/absent/late/excused) are required.", 400));
    }
    const parsedDate = new Date(date);
    if (Number.isNaN(parsedDate.getTime())) return next(new AppError("Invalid attendance date.", 400));
    parsedDate.setUTCHours(0, 0, 0, 0);

    let teacherId = req.teacher?._id || req.body?.teacherId;
    if (!teacherId) {
      const anyTeacher = await Teacher.findOne();
      teacherId = anyTeacher?._id;
    }
    if (!teacherId) return next(new AppError("Valid teacher reference is required.", 400));

    const record = await Attendance.findOneAndUpdate(
      { student: studentId, subject: subjectId, date: parsedDate },
      { student: studentId, subject: subjectId, teacher: teacherId, date: parsedDate, status, remarks: sanitizeString(remarks, 300) },
      { new: true, upsert: true, runValidators: true }
    );
    return res.status(201).json(record);
  } catch (error) {
    return next(error);
  }
});

router.get("/attendance", authenticate, requireRole("teacher", "admin"), async (req, res, next) => {
  try {
    const { page, limit, skip, sort } = parsePagination(req.query, { defaultLimit: 50, allowedSortFields: ["date", "status", "createdAt"], defaultSort: "-date" });
    const filter = {};
    if (req.query.studentId) filter.student = sanitizeQueryString(req.query.studentId);
    if (req.query.subjectId) filter.subject = sanitizeQueryString(req.query.subjectId);
    if (req.query.from || req.query.to) {
      filter.date = {};
      if (req.query.from) filter.date.$gte = new Date(req.query.from);
      if (req.query.to) filter.date.$lte = new Date(req.query.to);
    }
    const [data, total] = await Promise.all([
      Attendance.find(filter).populate("student", "name regNo").populate("subject", "name code").sort(sort).skip(skip).limit(limit),
      Attendance.countDocuments(filter)
    ]);
    return res.status(200).json({ data, pagination: buildPaginationMeta({ total, page, limit }) });
  } catch (error) {
    return next(error);
  }
});

router.put("/attendance/:id", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const record = await Attendance.findById(req.params.id);
    if (!record) return next(new AppError("Attendance record not found.", 404));
    if (["present", "absent", "late", "excused"].includes(req.body?.status)) record.status = req.body.status;
    if (typeof req.body?.remarks === "string") record.remarks = sanitizeString(req.body.remarks, 300);
    await record.save();
    return res.status(200).json(record);
  } catch (error) {
    return next(error);
  }
});

router.get("/attendance/student/:studentId", authenticate, async (req, res, next) => {
  try {
    if (req.user.role === "student") {
      const me = await resolveStudent(req);
      if (!me || String(me._id) !== String(req.params.studentId)) {
        return next(new AppError("Access denied. Students can only view their own attendance.", 403));
      }
    }
    const docs = await Attendance.find({ student: req.params.studentId }).populate("subject", "name code").sort({ date: -1 });
    const total = docs.length;
    const present = docs.filter((a) => ["present", "late", "excused"].includes(a.status)).length;
    const percentage = total > 0 ? Math.round((present / total) * 10000) / 100 : null;
    return res.status(200).json({
      records: docs,
      summary: { total, present, absent: total - present, percentage, shortage: percentage !== null && percentage < 75 }
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/attendance/subject/:subjectId", authenticate, requireRole("teacher", "admin"), async (req, res, next) => {
  try {
    const docs = await Attendance.find({ subject: req.params.subjectId }).populate("student", "name regNo").sort({ date: -1 });
    return res.status(200).json(docs);
  } catch (error) {
    return next(error);
  }
});

// ---------- Assignment & Submission APIs ----------

router.post("/assignments", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const teacher = await resolveTeacher(req);
    if (!teacher && !isAdminRole(req.user.role)) return next(new AppError("Teacher profile required.", 403));

    const title = sanitizeString(req.body?.title, 180);
    const deadline = req.body?.deadline ? new Date(req.body.deadline) : null;
    if (!title || !deadline || Number.isNaN(deadline.getTime())) {
      return next(new AppError("Assignment title and valid deadline are required.", 400));
    }

    const assignment = await Assignment.create({
      title,
      description: sanitizeString(req.body?.description, 3000),
      subject: req.body?.subjectId || null,
      subjectName: sanitizeString(req.body?.subjectName, 140),
      teacher: teacher?._id || req.body?.teacherId,
      branch: sanitizeString(req.body?.branch, 40) || teacher?.branch || "",
      group: sanitizeString(req.body?.group, 20) || teacher?.group || "",
      deadline,
      maxMarks: Number(req.body?.maxMarks) || 100,
      status: ["draft", "published", "closed", "archived"].includes(req.body?.status) ? req.body.status : "published"
    });
    await logAudit({ req, action: "create_assignment", resource: "Assignment", resourceId: assignment._id });
    return res.status(201).json(assignment);
  } catch (error) {
    return next(error);
  }
});

router.get("/assignments", authenticate, async (req, res, next) => {
  try {
    const { page, limit, skip, sort } = parsePagination(req.query, { defaultLimit: 20, allowedSortFields: ["deadline", "createdAt", "title"], defaultSort: "-createdAt" });
    const filter = {};
    if (req.user.role === "student") {
      const me = await resolveStudent(req);
      if (!me) return res.status(200).json({ data: [], pagination: buildPaginationMeta({ total: 0, page, limit }) });
      filter.status = { $in: ["published", "closed"] };
      filter.$or = [{ assignedStudents: me._id }, { branch: me.branch, group: me.group }, { branch: me.branch, group: "" }];
    } else if (req.user.role === "teacher") {
      const teacher = await resolveTeacher(req);
      if (teacher) filter.teacher = teacher._id;
    }
    const [data, total] = await Promise.all([
      Assignment.find(filter).populate("subject", "name code").populate("teacher", "name").sort(sort).skip(skip).limit(limit),
      Assignment.countDocuments(filter)
    ]);
    return res.status(200).json({ data, pagination: buildPaginationMeta({ total, page, limit }) });
  } catch (error) {
    return next(error);
  }
});

router.get("/assignments/:id", authenticate, async (req, res, next) => {
  try {
    const assignment = await Assignment.findById(req.params.id).populate("subject", "name code").populate("teacher", "name email");
    if (!assignment) return next(new AppError("Assignment not found.", 404));
    return res.status(200).json(assignment);
  } catch (error) {
    return next(error);
  }
});

router.put("/assignments/:id", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const assignment = await Assignment.findById(req.params.id);
    if (!assignment) return next(new AppError("Assignment not found.", 404));
    if (req.user.role === "teacher" && req.teacher && String(assignment.teacher) !== String(req.teacher._id)) {
      return next(new AppError("Access denied.", 403));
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

router.delete("/assignments/:id", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const assignment = await Assignment.findById(req.params.id);
    if (!assignment) return next(new AppError("Assignment not found.", 404));
    if (req.user.role === "teacher" && req.teacher && String(assignment.teacher) !== String(req.teacher._id)) {
      return next(new AppError("Access denied.", 403));
    }
    await Submission.deleteMany({ assignment: assignment._id });
    await assignment.deleteOne();
    return res.status(200).json({ success: true });
  } catch (error) {
    return next(error);
  }
});

router.post("/assignments/:id/submit", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudent(req);
    if (!student) return next(new AppError("Student profile not found.", 404));
    const assignment = await Assignment.findById(req.params.id);
    if (!assignment) return next(new AppError("Assignment not found.", 404));
    if (assignment.status !== "published") return next(new AppError("This assignment is not accepting submissions.", 400));

    const isLate = Date.now() > new Date(assignment.deadline).getTime();
    const submission = await Submission.findOneAndUpdate(
      { assignment: assignment._id, student: student._id },
      {
        assignment: assignment._id,
        student: student._id,
        content: sanitizeString(req.body?.content, 10000),
        file: req.body?.fileId || null,
        submittedAt: new Date(),
        evaluationStatus: isLate ? "late" : "submitted"
      },
      { new: true, upsert: true, runValidators: true }
    );
    return res.status(201).json(submission);
  } catch (error) {
    return next(error);
  }
});

router.put("/submissions/:id/evaluate", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const submission = await Submission.findById(req.params.id).populate("assignment");
    if (!submission) return next(new AppError("Submission not found.", 404));
    const marks = Number(req.body?.marks);
    const maxMarks = submission.assignment?.maxMarks ?? 100;
    if (!Number.isFinite(marks) || marks < 0 || marks > maxMarks) {
      return next(new AppError(`Marks must be between 0 and ${maxMarks}.`, 400));
    }
    submission.marks = marks;
    submission.feedback = sanitizeString(req.body?.feedback, 2000);
    submission.evaluationStatus = "evaluated";
    submission.evaluatedBy = req.teacher?._id || null;
    submission.evaluatedAt = new Date();
    await submission.save();
    return res.status(200).json(submission);
  } catch (error) {
    return next(error);
  }
});

// ---------- Examination & Question Bank APIs ----------

router.post("/questions", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const text = sanitizeString(req.body?.text, 2000);
    const correctAnswer = sanitizeString(req.body?.correctAnswer, 2000);
    if (!text || !correctAnswer) return next(new AppError("Question text and correctAnswer are required.", 400));
    const question = await Question.create({
      text,
      type: ["mcq", "descriptive", "true_false"].includes(req.body?.type) ? req.body.type : "mcq",
      options: Array.isArray(req.body?.options) ? req.body.options.map((o) => sanitizeString(String(o), 500)) : [],
      correctAnswer,
      explanation: sanitizeString(req.body?.explanation, 1500),
      marks: Number(req.body?.marks) || 1,
      subject: req.body?.subjectId || null,
      subjectName: sanitizeString(req.body?.subjectName, 140),
      difficulty: ["easy", "medium", "hard"].includes(req.body?.difficulty) ? req.body.difficulty : "medium",
      createdBy: req.user.userId || null
    });
    return res.status(201).json(question);
  } catch (error) {
    return next(error);
  }
});

router.post("/exams", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const title = sanitizeString(req.body?.title, 180);
    const startDate = req.body?.startDate ? new Date(req.body.startDate) : null;
    const endDate = req.body?.endDate ? new Date(req.body.endDate) : null;
    if (!title || !startDate || !endDate || Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      return next(new AppError("Title, startDate, and endDate are required.", 400));
    }
    if (endDate <= startDate) {
      return next(new AppError("endDate must be after startDate.", 400));
    }
    const exam = await Examination.create({
      title,
      description: sanitizeString(req.body?.description, 2000),
      subject: req.body?.subjectId || null,
      subjectName: sanitizeString(req.body?.subjectName, 140),
      semesterNumber: req.body?.semesterNumber ? Number(req.body.semesterNumber) : null,
      durationMinutes: Number(req.body?.durationMinutes) || 60,
      totalMarks: Number(req.body?.totalMarks) || 100,
      passingMarks: Number(req.body?.passingMarks) || 40,
      questions: Array.isArray(req.body?.questions) ? req.body.questions : [],
      startDate,
      endDate,
      branch: sanitizeString(req.body?.branch, 40),
      group: sanitizeString(req.body?.group, 20),
      createdBy: req.user.userId || null,
      status: ["draft", "scheduled", "active", "completed", "cancelled"].includes(req.body?.status) ? req.body.status : "scheduled"
    });
    return res.status(201).json(exam);
  } catch (error) {
    return next(error);
  }
});

router.get("/exams", authenticate, async (req, res, next) => {
  try {
    const filter = req.user.role === "student" ? { status: { $in: ["scheduled", "active", "completed"] } } : {};
    const exams = await Examination.find(filter).populate("subject", "name code").sort({ startDate: -1 });
    return res.status(200).json(exams);
  } catch (error) {
    return next(error);
  }
});

router.get("/exams/:id", authenticate, async (req, res, next) => {
  try {
    const exam = await Examination.findById(req.params.id).populate("subject", "name code").populate("questions");
    if (!exam) return next(new AppError("Examination not found.", 404));
    // Note: correctAnswer has select:false on Question schema so students never receive answers
    return res.status(200).json(exam);
  } catch (error) {
    return next(error);
  }
});

router.post("/exams/:id/start", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudent(req);
    if (!student) return next(new AppError("Student profile not found.", 404));
    const exam = await Examination.findById(req.params.id).populate("questions");
    if (!exam) return next(new AppError("Examination not found.", 404));

    const existing = await QuizAttempt.findOne({ student: student._id, examination: exam._id, evaluationStatus: "in_progress" });
    if (existing) return res.status(200).json({ attempt: existing, exam });

    const attempt = await QuizAttempt.create({
      student: student._id,
      examination: exam._id,
      totalMarks: exam.totalMarks,
      startedAt: new Date(),
      evaluationStatus: "in_progress"
    });
    return res.status(201).json({ attempt, exam });
  } catch (error) {
    return next(error);
  }
});

router.post("/exams/:id/submit", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudent(req);
    if (!student) return next(new AppError("Student profile not found.", 404));
    const exam = await Examination.findById(req.params.id).populate({ path: "questions", select: "+correctAnswer" });
    if (!exam) return next(new AppError("Examination not found.", 404));

    const submittedAnswers = Array.isArray(req.body?.answers) ? req.body.answers : [];
    const answerMap = new Map(submittedAnswers.map((a) => [String(a.questionId || a.question), String(a.answer ?? "").trim()]));

    let score = 0;
    let totalQuestionMarks = 0;
    let hasDescriptive = false;

    const evaluatedAnswers = exam.questions.map((q) => {
      totalQuestionMarks += Number(q.marks || 1);
      const given = answerMap.get(String(q._id)) || "";
      if (q.type === "descriptive") {
        hasDescriptive = true;
        return { question: q._id, answer: given, isCorrect: null, marksAwarded: 0 };
      }
      const isCorrect = given.toLowerCase() === String(q.correctAnswer).trim().toLowerCase();
      const awarded = isCorrect ? Number(q.marks || 1) : 0;
      score += awarded;
      return { question: q._id, answer: given, isCorrect, marksAwarded: awarded };
    });

    const totalMarks = totalQuestionMarks > 0 ? totalQuestionMarks : exam.totalMarks;
    const percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 10000) / 100 : 0;

    const attempt = await QuizAttempt.findOneAndUpdate(
      { student: student._id, examination: exam._id, evaluationStatus: "in_progress" },
      {
        student: student._id,
        examination: exam._id,
        answers: evaluatedAnswers,
        score,
        totalMarks,
        percentage,
        submittedAt: new Date(),
        evaluationStatus: hasDescriptive ? "pending_review" : "evaluated"
      },
      { new: true, upsert: true }
    );
    return res.status(200).json(attempt);
  } catch (error) {
    return next(error);
  }
});

router.get("/exams/:id/results", authenticate, async (req, res, next) => {
  try {
    const filter = { examination: req.params.id };
    if (req.user.role === "student") {
      const me = await resolveStudent(req);
      if (!me) return res.status(200).json([]);
      filter.student = me._id;
    }
    const attempts = await QuizAttempt.find(filter).populate("student", "name regNo").sort({ score: -1 });
    return res.status(200).json(attempts);
  } catch (error) {
    return next(error);
  }
});

// ---------- Study Plan APIs ----------

router.post("/study-plans", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudent(req);
    if (!student) return next(new AppError("Student profile not found.", 404));
    const title = sanitizeString(req.body?.title, 180);
    if (!title) return next(new AppError("Study plan title is required.", 400));

    const plan = await StudyPlan.create({
      student: student._id,
      title,
      subjects: Array.isArray(req.body?.subjects) ? req.body.subjects.map((s) => sanitizeString(String(s), 120)).filter(Boolean) : [],
      dailyTasks: Array.isArray(req.body?.dailyTasks) ? req.body.dailyTasks.slice(0, 50) : [],
      weeklyGoals: Array.isArray(req.body?.weeklyGoals) ? req.body.weeklyGoals.map((g) => sanitizeString(String(g), 200)).filter(Boolean) : [],
      startDate: req.body?.startDate ? new Date(req.body.startDate) : new Date(),
      endDate: req.body?.endDate ? new Date(req.body.endDate) : null
    });
    return res.status(201).json(plan);
  } catch (error) {
    return next(error);
  }
});

router.get("/study-plans", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudent(req);
    if (!student) return res.status(200).json([]);
    const plans = await StudyPlan.find({ student: student._id }).sort({ createdAt: -1 });
    return res.status(200).json(plans);
  } catch (error) {
    return next(error);
  }
});

router.put("/study-plans/:id", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudent(req);
    const plan = await StudyPlan.findById(req.params.id);
    if (!plan) return next(new AppError("Study plan not found.", 404));
    if (!student || String(plan.student) !== String(student._id)) return next(new AppError("Access denied.", 403));

    if (typeof req.body?.title === "string") plan.title = sanitizeString(req.body.title, 180);
    if (Array.isArray(req.body?.subjects)) plan.subjects = req.body.subjects;
    if (Array.isArray(req.body?.dailyTasks)) plan.dailyTasks = req.body.dailyTasks;
    if (Array.isArray(req.body?.weeklyGoals)) plan.weeklyGoals = req.body.weeklyGoals;
    if (["active", "completed", "archived"].includes(req.body?.status)) plan.status = req.body.status;
    await plan.save();
    return res.status(200).json(plan);
  } catch (error) {
    return next(error);
  }
});

router.delete("/study-plans/:id", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudent(req);
    const plan = await StudyPlan.findById(req.params.id);
    if (!plan) return next(new AppError("Study plan not found.", 404));
    if (!student || String(plan.student) !== String(student._id)) return next(new AppError("Access denied.", 403));
    await plan.deleteOne();
    return res.status(200).json({ success: true });
  } catch (error) {
    return next(error);
  }
});

// ---------- Notification APIs ----------

router.get("/notifications", authenticate, async (req, res, next) => {
  try {
    const userId = req.user.userId || req.user.id;
    if (!userId || !String(userId).match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(200).json({ data: [], unreadCount: 0 });
    }
    const [data, unreadCount] = await Promise.all([
      Notification.find({ recipient: userId }).sort({ createdAt: -1 }).limit(50),
      Notification.countDocuments({ recipient: userId, read: false })
    ]);
    return res.status(200).json({ data, unreadCount });
  } catch (error) {
    return next(error);
  }
});

router.put("/notifications/:id/read", authenticate, async (req, res, next) => {
  try {
    const userId = req.user.userId || req.user.id;
    const notif = await Notification.findOneAndUpdate(
      { _id: req.params.id, recipient: userId },
      { read: true, readAt: new Date() },
      { new: true }
    );
    if (!notif) return next(new AppError("Notification not found.", 404));
    return res.status(200).json(notif);
  } catch (error) {
    return next(error);
  }
});

router.put("/notifications/read-all", authenticate, async (req, res, next) => {
  try {
    const userId = req.user.userId || req.user.id;
    await Notification.updateMany({ recipient: userId, read: false }, { read: true, readAt: new Date() });
    return res.status(200).json({ success: true });
  } catch (error) {
    return next(error);
  }
});

export default router;
