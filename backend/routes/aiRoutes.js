import express from "express";
import Student from "../models/Student.js";
import AIReport from "../models/AIReport.js";
import { authenticate, isAdminRole, requireRole } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { createRateLimiter } from "../middleware/security.js";
import { sanitizeString } from "../middleware/validate.js";
import {
  buildStudentAcademicContext,
  callAiProvider,
  predictAcademicPerformance,
  saveAiReport
} from "../services/aiEngineService.js";

const router = express.Router();

const aiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 25,
  keyPrefix: "ai-engine",
  message: "AI request rate limit reached. Please wait a minute before trying again."
});

async function resolveStudentId(req) {
  if (req.user.role === "student") {
    if (req.user.studentId) return req.user.studentId;
    if (req.user.regNo) {
      const s = await Student.findOne({ regNo: req.user.regNo });
      if (s) return String(s._id);
    }
    if (req.user.userId) {
      const s = await Student.findOne({ user: req.user.userId });
      if (s) return String(s._id);
    }
    return null;
  }
  return req.body?.studentId || req.query?.studentId || null;
}

// GET /api/ai/reports
router.get("/reports", authenticate, async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === "student") {
      const sid = await resolveStudentId(req);
      if (!sid) return res.status(200).json([]);
      filter.student = sid;
    } else if (req.query.studentId) {
      filter.student = String(req.query.studentId);
    }
    const reports = await AIReport.find(filter).sort({ createdAt: -1 }).limit(30);
    return res.status(200).json(reports);
  } catch (error) {
    return next(error);
  }
});

// GET /api/ai/performance-prediction
router.get("/performance-prediction", authenticate, async (req, res, next) => {
  try {
    const studentId = await resolveStudentId(req);
    if (!studentId) return next(new AppError("Student identifier required.", 400));

    const ctx = await buildStudentAcademicContext(studentId);
    if (!ctx) return next(new AppError("Student not found.", 404));

    const forecast = predictAcademicPerformance(ctx.semesters);
    return res.status(200).json({
      student: { id: ctx.student._id, name: ctx.student.name, regNo: ctx.student.regNo },
      currentCgpa: ctx.cgpa,
      forecast
    });
  } catch (error) {
    return next(error);
  }
});

// POST /api/ai/advisor
router.post("/advisor", authenticate, aiLimiter, async (req, res, next) => {
  try {
    const studentId = await resolveStudentId(req);
    if (!studentId) return next(new AppError("Student profile not found.", 404));
    const ctx = await buildStudentAcademicContext(studentId);
    if (!ctx) return next(new AppError("Student profile not found.", 404));

    const promptSummary = `Student: ${ctx.student.name}, Branch: ${ctx.student.branch}, CGPA: ${ctx.cgpa ?? "N/A"}, Attendance: ${ctx.attendance.percentage ?? "N/A"}%, Quiz Avg: ${ctx.quizzes.averagePercentage ?? "N/A"}%, Weak subjects: ${JSON.stringify(ctx.weakSubjects)}, Semesters: ${JSON.stringify(ctx.semesters)}`;

    const aiRes = await callAiProvider({
      messages: [
        {
          role: "system",
          content: "You are evalX AI Academic Advisor. Provide concise, encouraging, actionable advice strictly grounded in the student's actual data. Never invent marks, attendance, or grades."
        },
        { role: "user", content: promptSummary }
      ]
    });

    const recommendations =
      ctx.weakSubjects.length > 0
        ? ctx.weakSubjects.slice(0, 5).map((w) => `Dedicate 3 focused hours this week to revising ${w.subjectName || w.name}.`)
        : ["Maintain your current study cadence and tackle advanced elective projects."];

    if (ctx.attendance.percentage !== null && ctx.attendance.percentage < 75) {
      recommendations.push(`Prioritize attending upcoming classes to raise attendance from ${ctx.attendance.percentage}% above 75%.`);
    }

    const analysis = aiRes.ok
      ? aiRes.content
      : `Based on stored records: CGPA is ${ctx.cgpa ?? "not yet recorded"}, ${ctx.semesters.length} semester(s) logged, ${ctx.weakSubjects.length} weak subject(s) flagged${ctx.attendance.percentage !== null ? `, attendance ${ctx.attendance.percentage}%` : ""}. (Live AI unavailable: ${aiRes.error})`;

    const report = await saveAiReport({
      studentId: ctx.student._id,
      reportType: "advisor",
      inputDataRef: `cgpa=${ctx.cgpa ?? "null"};weaks=${ctx.weakSubjects.length}`,
      analysis,
      recommendations,
      provider: aiRes.ok ? aiRes.provider : "local-engine",
      model: aiRes.ok ? aiRes.model : "rule-based-fallback",
      status: aiRes.ok ? "completed" : "fallback",
      userId: req.user.userId
    });

    return res.status(200).json({
      liveAi: aiRes.ok,
      provider: aiRes.ok ? aiRes.provider : "local-engine",
      notice: aiRes.ok ? null : `Live AI unavailable (${aiRes.error}). Returned grounded local analysis.`,
      analysis,
      recommendations,
      weakSubjects: ctx.weakSubjects,
      reportId: report?._id || null
    });
  } catch (error) {
    return next(error);
  }
});

// POST /api/ai/weakness-detection
router.post("/weakness-detection", authenticate, aiLimiter, async (req, res, next) => {
  try {
    const studentId = await resolveStudentId(req);
    if (!studentId) return next(new AppError("Student not found.", 404));
    const ctx = await buildStudentAcademicContext(studentId);
    if (!ctx) return next(new AppError("Student not found.", 404));

    const weaknesses = ctx.weakSubjects.map((w) => ({
      subject: w.subjectName || w.name,
      score: w.percentage ?? w.score ?? null,
      reason: w.reason || (w.percentage < 40 ? "Below passing threshold (<40%)" : "Low subject performance (<50%)")
    }));

    return res.status(200).json({
      studentId: ctx.student._id,
      weakCount: weaknesses.length,
      weaknesses,
      dataSource: ctx.records.length > 0 ? "academic_records" : "student_profile",
      summary:
        weaknesses.length === 0
          ? "No weak subjects detected in currently available records."
          : `${weaknesses.length} subject(s) need targeted revision based on stored scores.`
    });
  } catch (error) {
    return next(error);
  }
});

// POST /api/ai/doubt-solver
router.post("/doubt-solver", authenticate, aiLimiter, async (req, res, next) => {
  try {
    const question = sanitizeString(req.body?.question, 2000);
    const subject = sanitizeString(req.body?.subject, 120) || "Engineering";
    if (!question) return next(new AppError("Please enter an academic question.", 400));

    const aiRes = await callAiProvider({
      messages: [
        {
          role: "system",
          content: `You are evalX AI Doubt Solver for ${subject}. Give clear, step-by-step explanations with one short example. Clearly mark that the explanation is AI-generated.`
        },
        { role: "user", content: question }
      ],
      temperature: 0.3,
      max_tokens: 900
    });

    if (!aiRes.ok) {
      return res.status(503).json({
        error: `AI Doubt Solver is currently unavailable: ${aiRes.error}`,
        liveAi: false
      });
    }

    return res.status(200).json({ liveAi: true, provider: aiRes.provider, model: aiRes.model, answer: aiRes.content });
  } catch (error) {
    return next(error);
  }
});

// POST /api/ai/notes
router.post("/notes", authenticate, aiLimiter, async (req, res, next) => {
  try {
    const subject = sanitizeString(req.body?.subject, 120);
    const topic = sanitizeString(req.body?.topic, 200);
    if (!subject || !topic) return next(new AppError("Subject and topic are required.", 400));

    const aiRes = await callAiProvider({
      messages: [
        {
          role: "system",
          content: "Generate concise structured revision notes: Key Concepts, Important Formulas/Definitions, Quick Summary, and 3 Practice Questions. Remind the user this is AI-generated study material."
        },
        { role: "user", content: `Subject: ${subject}\nTopic: ${topic}` }
      ],
      temperature: 0.25,
      max_tokens: 1200
    });

    if (!aiRes.ok) {
      return res.status(503).json({
        error: `AI Notes Generator is currently unavailable: ${aiRes.error}`,
        liveAi: false
      });
    }

    return res.status(200).json({ liveAi: true, subject, topic, notes: aiRes.content, disclaimer: "AI-generated revision notes — verify against official course syllabus." });
  } catch (error) {
    return next(error);
  }
});

// POST /api/ai/interview-coach
router.post("/interview-coach", authenticate, aiLimiter, async (req, res, next) => {
  try {
    const role = sanitizeString(req.body?.role, 100) || "Software Developer";
    const answer = sanitizeString(req.body?.answer, 3000);
    const question = sanitizeString(req.body?.question, 500);

    const prompt = answer
      ? `Role: ${role}\nInterview Question: ${question}\nCandidate Answer: ${answer}\nGive constructive technical & communication feedback and a suggested improvement.`
      : `Generate 3 realistic technical interview questions and 1 HR question for a ${role} fresher role.`;

    const aiRes = await callAiProvider({
      messages: [
        { role: "system", content: "You are an engineering interview coach. Be constructive, specific, and note that feedback is an estimate." },
        { role: "user", content: prompt }
      ],
      temperature: 0.4,
      max_tokens: 900
    });

    if (!aiRes.ok) {
      return res.status(503).json({ error: `AI Interview Coach is currently unavailable: ${aiRes.error}`, liveAi: false });
    }

    return res.status(200).json({
      liveAi: true,
      role,
      feedback: aiRes.content,
      disclaimer: "AI feedback is an estimate for practice, not an official hiring assessment."
    });
  } catch (error) {
    return next(error);
  }
});

// GET /api/ai/usage-stats (Admin only)
router.get("/usage-stats", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    const [totalReports, liveReports, fallbackReports, byType] = await Promise.all([
      AIReport.countDocuments(),
      AIReport.countDocuments({ status: "completed" }),
      AIReport.countDocuments({ status: "fallback" }),
      AIReport.aggregate([{ $group: { _id: "$reportType", count: { $sum: 1 } } }])
    ]);
    return res.status(200).json({
      totalReports,
      liveReports,
      fallbackReports,
      byType: byType.reduce((acc, row) => ({ ...acc, [row._id]: row.count }), {})
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
