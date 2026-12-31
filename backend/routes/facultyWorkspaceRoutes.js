import express from "express";
import Teacher from "../models/Teacher.js";
import Student from "../models/Student.js";
import AcademicRecord from "../models/AcademicRecord.js";
import Attendance from "../models/Attendance.js";
import Assignment from "../models/Assignment.js";
import Examination from "../models/Examination.js";
import Question from "../models/Question.js";
import LessonPlan from "../models/LessonPlan.js";
import Syllabus from "../models/Syllabus.js";
import TimetableEntry from "../models/TimetableEntry.js";
import QuestionPaper from "../models/QuestionPaper.js";
import AnswerEvaluation from "../models/AnswerEvaluation.js";
import StudentDoubt from "../models/StudentDoubt.js";
import ForumPost from "../models/ForumPost.js";
import CounsellingRecord from "../models/CounsellingRecord.js";
import FacultyLeave from "../models/FacultyLeave.js";
import Notification from "../models/Notification.js";
import { authenticate, isAdminRole, requireApprovedTeacher, requireRole } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { createRateLimiter } from "../middleware/security.js";
import { sanitizeString } from "../middleware/validate.js";
import { callAiProvider } from "../services/aiEngineService.js";
import { DEFAULT_GRADING_RULES, calculateStudentPerformance, evaluateAcademicRecord } from "../services/academicCalcService.js";
import { logAudit } from "../services/auditService.js";

const router = express.Router();

const aiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  keyPrefix: "faculty-ai",
  message: "Faculty AI rate limit reached. Please wait a minute."
});

function timeToMinutes(hhmm) {
  const [h, m] = String(hhmm || "00:00").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function findTimetableConflicts(entries) {
  const conflicts = [];
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i];
      const b = entries[j];
      if (a.dayOfWeek !== b.dayOfWeek) continue;
      const aStart = timeToMinutes(a.startTime);
      const aEnd = timeToMinutes(a.endTime);
      const bStart = timeToMinutes(b.startTime);
      const bEnd = timeToMinutes(b.endTime);
      if (aStart < bEnd && bStart < aEnd) {
        conflicts.push({
          dayOfWeek: a.dayOfWeek,
          entryA: { id: a._id, subjectName: a.subjectName, time: `${a.startTime}-${a.endTime}` },
          entryB: { id: b._id, subjectName: b.subjectName, time: `${b.startTime}-${b.endTime}` }
        });
      }
    }
  }
  return conflicts;
}

function ensureTeacherCanAccessStudent(teacher, student, role) {
  if (isAdminRole(role)) return true;
  if (!teacher || !student) return false;
  return (
    student.college === teacher.college &&
    student.branch === teacher.branch &&
    student.group === teacher.group
  );
}

// ---------- 1. LESSON PLANNER ----------

router.get("/faculty/lessons", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const filter = req.user.role === "teacher" ? { teacher: req.teacher._id } : {};
    if (req.query.subjectName) filter.subjectName = sanitizeString(String(req.query.subjectName), 140);
    if (req.query.status) filter.status = sanitizeString(String(req.query.status), 30);
    const items = await LessonPlan.find(filter).sort({ scheduledDate: 1 });
    return res.status(200).json(items);
  } catch (err) {
    return next(err);
  }
});

router.post("/faculty/lessons", authenticate, requireRole("teacher"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const subjectName = sanitizeString(req.body?.subjectName, 140);
    const title = sanitizeString(req.body?.title, 180);
    const scheduledDate = req.body?.scheduledDate ? new Date(req.body.scheduledDate) : null;
    if (!subjectName || !title || !scheduledDate || Number.isNaN(scheduledDate.getTime())) {
      return next(new AppError("subjectName, title, and valid scheduledDate are required.", 400));
    }
    const objectives = Array.isArray(req.body?.objectives)
      ? req.body.objectives.map((o) => sanitizeString(String(o), 300)).filter(Boolean)
      : String(req.body?.objectives || "")
          .split("\n")
          .map((o) => o.trim())
          .filter(Boolean);

    const item = await LessonPlan.create({
      teacher: req.teacher._id,
      subjectName,
      title,
      unit: sanitizeString(req.body?.unit, 120),
      objectives,
      scheduledDate,
      durationMinutes: Number(req.body?.durationMinutes) || 60,
      notes: sanitizeString(req.body?.notes, 2000),
      branch: req.teacher.branch,
      group: req.teacher.group,
      status: "planned"
    });
    return res.status(201).json(item);
  } catch (err) {
    return next(err);
  }
});

router.put("/faculty/lessons/:id", authenticate, requireRole("teacher"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const item = await LessonPlan.findById(req.params.id);
    if (!item) return next(new AppError("Lesson plan not found.", 404));
    if (String(item.teacher) !== String(req.teacher._id)) return next(new AppError("Access denied.", 403));

    if (typeof req.body?.title === "string") item.title = sanitizeString(req.body.title, 180);
    if (typeof req.body?.notes === "string") item.notes = sanitizeString(req.body.notes, 2000);
    if (["planned", "in_progress", "completed", "cancelled"].includes(req.body?.status)) {
      item.status = req.body.status;
      item.completedAt = req.body.status === "completed" ? new Date() : null;
    }
    await item.save();
    return res.status(200).json(item);
  } catch (err) {
    return next(err);
  }
});

router.delete("/faculty/lessons/:id", authenticate, requireRole("teacher"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const item = await LessonPlan.findById(req.params.id);
    if (!item) return next(new AppError("Lesson plan not found.", 404));
    if (String(item.teacher) !== String(req.teacher._id)) return next(new AppError("Access denied.", 403));
    await item.deleteOne();
    return res.status(200).json({ success: true });
  } catch (err) {
    return next(err);
  }
});

// ---------- 2. SYLLABUS MANAGEMENT ----------

function attachSyllabusStats(doc) {
  const obj = typeof doc.toObject === "function" ? doc.toObject() : doc;
  const total = obj.topics?.length || 0;
  const completed = (obj.topics || []).filter((t) => t.completed).length;
  return {
    ...obj,
    totalTopics: total,
    completedTopics: completed,
    remainingTopics: total - completed,
    completionPercentage: total > 0 ? Math.round((completed / total) * 100) : 0
  };
}

router.get("/faculty/syllabus", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const filter = req.user.role === "teacher" ? { teacher: req.teacher._id } : {};
    const list = await Syllabus.find(filter).sort({ updatedAt: -1 });
    return res.status(200).json(list.map(attachSyllabusStats));
  } catch (err) {
    return next(err);
  }
});

router.post("/faculty/syllabus", authenticate, requireRole("teacher"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const subjectName = sanitizeString(req.body?.subjectName, 140);
    if (!subjectName) return next(new AppError("subjectName is required.", 400));
    const rawTopics = Array.isArray(req.body?.topics) ? req.body.topics : [];
    const topics = rawTopics
      .map((t) => ({
        title: sanitizeString(t?.title, 200),
        unit: sanitizeString(t?.unit, 120) || "Unit 1",
        hours: Number(t?.hours) || 2,
        completed: Boolean(t?.completed)
      }))
      .filter((t) => t.title);

    const doc = await Syllabus.create({
      teacher: req.teacher._id,
      subjectName,
      subjectCode: sanitizeString(req.body?.subjectCode, 30).toUpperCase(),
      semester: req.body?.semester ? Number(req.body.semester) : null,
      branch: req.teacher.branch,
      topics
    });
    return res.status(201).json(attachSyllabusStats(doc));
  } catch (err) {
    return next(err);
  }
});

router.post("/faculty/syllabus/:id/topics", authenticate, requireRole("teacher"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const doc = await Syllabus.findById(req.params.id);
    if (!doc) return next(new AppError("Syllabus not found.", 404));
    if (String(doc.teacher) !== String(req.teacher._id)) return next(new AppError("Access denied.", 403));

    const title = sanitizeString(req.body?.title, 200);
    const unit = sanitizeString(req.body?.unit, 120) || "Unit 1";
    if (!title) return next(new AppError("Topic title is required.", 400));

    doc.topics.push({ title, unit, hours: Number(req.body?.hours) || 2, completed: false });
    await doc.save();
    return res.status(201).json(attachSyllabusStats(doc));
  } catch (err) {
    return next(err);
  }
});

router.put("/faculty/syllabus/:id/topics/:topicId", authenticate, requireRole("teacher"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const doc = await Syllabus.findById(req.params.id);
    if (!doc) return next(new AppError("Syllabus not found.", 404));
    if (String(doc.teacher) !== String(req.teacher._id)) return next(new AppError("Access denied.", 403));

    const topic = doc.topics.id(req.params.topicId);
    if (!topic) return next(new AppError("Topic not found.", 404));

    topic.completed = req.body?.completed !== undefined ? Boolean(req.body.completed) : !topic.completed;
    topic.completedAt = topic.completed ? new Date() : null;
    await doc.save();
    return res.status(200).json(attachSyllabusStats(doc));
  } catch (err) {
    return next(err);
  }
});

router.delete("/faculty/syllabus/:id", authenticate, requireRole("teacher"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const doc = await Syllabus.findById(req.params.id);
    if (!doc) return next(new AppError("Syllabus not found.", 404));
    if (String(doc.teacher) !== String(req.teacher._id)) return next(new AppError("Access denied.", 403));
    await doc.deleteOne();
    return res.status(200).json({ success: true });
  } catch (err) {
    return next(err);
  }
});

// ---------- 3. DIGITAL GRADEBOOK ----------

router.get("/faculty/gradebook", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const studentFilter = req.user.role === "teacher"
      ? { college: req.teacher.college, branch: req.teacher.branch, group: req.teacher.group }
      : {};
    const students = await Student.find(studentFilter).select("_id name regNo cgpa branch group");
    const studentIds = students.map((s) => s._id);

    const recordFilter = { student: { $in: studentIds } };
    if (req.query.semesterNumber) recordFilter.semesterNumber = Number(req.query.semesterNumber);
    if (req.query.subjectName) recordFilter.subjectName = sanitizeString(String(req.query.subjectName), 140);

    const records = await AcademicRecord.find(recordFilter)
      .populate("student", "name regNo")
      .sort({ semesterNumber: -1, createdAt: -1 })
      .limit(200);

    return res.status(200).json({ students, records });
  } catch (err) {
    return next(err);
  }
});

router.post("/faculty/gradebook", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const student = await Student.findById(req.body?.studentId);
    if (!student) return next(new AppError("Student not found.", 404));
    if (!ensureTeacherCanAccessStudent(req.teacher, student, req.user.role)) {
      return next(new AppError("Access denied. Student is outside your assigned cohort.", 403));
    }

    const semesterNumber = Number(req.body?.semesterNumber);
    const subjectName = sanitizeString(req.body?.subjectName, 140);
    if (!subjectName || !Number.isInteger(semesterNumber) || semesterNumber < 1 || semesterNumber > 12) {
      return next(new AppError("Valid subjectName and semesterNumber (1-12) are required.", 400));
    }

    const evaluated = evaluateAcademicRecord({
      internalMarks: req.body?.internalMarks ?? 0,
      externalMarks: req.body?.externalMarks ?? 0,
      maxInternalMarks: req.body?.maxInternalMarks ?? 40,
      maxExternalMarks: req.body?.maxExternalMarks ?? 60,
      credits: req.body?.credits ?? 3,
      gradingRules: DEFAULT_GRADING_RULES,
      resultStatus: req.body?.resultStatus || null
    });

    const academicYear = sanitizeString(req.body?.academicYear, 20) || "2025-26";
    const record = await AcademicRecord.create({
      student: student._id,
      semesterNumber,
      subjectName,
      subjectCode: sanitizeString(req.body?.subjectCode, 30).toUpperCase(),
      academicYear,
      ...evaluated,
      remarks: sanitizeString(req.body?.remarks, 300),
      recordedBy: req.user.userId || null
    });

    const allRecords = await AcademicRecord.find({ student: student._id });
    const performance = calculateStudentPerformance(allRecords);
    if (performance.cgpa !== null) {
      student.cgpa = performance.cgpa;
      await student.save();
    }

    await logAudit({ req, action: "gradebook_entry", resource: "AcademicRecord", resourceId: record._id, metadata: { studentRegNo: student.regNo, subjectName } });
    return res.status(201).json({ record, performance });
  } catch (err) {
    return next(err);
  }
});

// ---------- 4. FACULTY TIMETABLE & CONFLICT DETECTION ----------

router.get("/faculty/timetable", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const filter = req.user.role === "teacher" ? { teacher: req.teacher._id } : {};
    const entries = await TimetableEntry.find(filter).sort({ dayOfWeek: 1, startTime: 1 });
    const conflicts = findTimetableConflicts(entries);
    return res.status(200).json({ entries, conflicts });
  } catch (err) {
    return next(err);
  }
});

router.post("/faculty/timetable", authenticate, requireRole("teacher"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const { dayOfWeek, startTime, endTime, subjectName, room, entryType } = req.body || {};
    if (!dayOfWeek || !/^\d{2}:\d{2}$/.test(String(startTime)) || !/^\d{2}:\d{2}$/.test(String(endTime)) || !subjectName) {
      return next(new AppError("dayOfWeek, startTime (HH:MM), endTime (HH:MM), and subjectName are required.", 400));
    }
    if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
      return next(new AppError("endTime must be after startTime.", 400));
    }

    const existing = await TimetableEntry.find({ teacher: req.teacher._id, dayOfWeek });
    const overlaps = existing.filter(
      (e) => timeToMinutes(startTime) < timeToMinutes(e.endTime) && timeToMinutes(e.startTime) < timeToMinutes(endTime)
    );
    if (overlaps.length > 0) {
      return next(
        new AppError(
          `Timetable conflict detected on ${dayOfWeek} with "${overlaps[0].subjectName}" (${overlaps[0].startTime}-${overlaps[0].endTime}).`,
          409
        )
      );
    }

    const entry = await TimetableEntry.create({
      teacher: req.teacher._id,
      dayOfWeek,
      startTime,
      endTime,
      subjectName: sanitizeString(subjectName, 140),
      branch: sanitizeString(req.body?.branch, 40) || req.teacher.branch,
      group: sanitizeString(req.body?.group, 20) || req.teacher.group,
      room: sanitizeString(room, 60),
      entryType: ["lecture", "lab", "tutorial", "office_hours"].includes(entryType) ? entryType : "lecture"
    });
    return res.status(201).json(entry);
  } catch (err) {
    return next(err);
  }
});

router.delete("/faculty/timetable/:id", authenticate, requireRole("teacher"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const entry = await TimetableEntry.findById(req.params.id);
    if (!entry) return next(new AppError("Timetable entry not found.", 404));
    if (String(entry.teacher) !== String(req.teacher._id)) return next(new AppError("Access denied.", 403));
    await entry.deleteOne();
    return res.status(200).json({ success: true });
  } catch (err) {
    return next(err);
  }
});

// ---------- 5. AI QUESTION PAPER GENERATOR ----------

router.get("/faculty/question-papers", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const filter = req.user.role === "teacher" ? { teacher: req.teacher._id } : {};
    const papers = await QuestionPaper.find(filter).sort({ createdAt: -1 });
    return res.status(200).json(papers);
  } catch (err) {
    return next(err);
  }
});

router.post("/faculty/question-papers/generate", authenticate, requireRole("teacher"), requireApprovedTeacher, aiLimiter, async (req, res, next) => {
  try {
    const title = sanitizeString(req.body?.title, 180) || "Draft Question Paper";
    const subjectName = sanitizeString(req.body?.subjectName, 140);
    const topic = sanitizeString(req.body?.topic, 200) || "Core Concepts";
    const difficulty = ["easy", "medium", "hard", "mixed"].includes(req.body?.difficulty) ? req.body.difficulty : "mixed";
    const mcqCount = Math.min(20, Math.max(0, Number(req.body?.mcqCount ?? 3)));
    const descCount = Math.min(10, Math.max(0, Number(req.body?.descriptiveCount ?? 2)));
    const totalMarks = Math.min(500, Math.max(1, Number(req.body?.totalMarks ?? 30)));

    if (!subjectName) return next(new AppError("subjectName is required.", 400));
    if (mcqCount + descCount === 0) return next(new AppError("Request at least one question.", 400));

    const aiRes = await callAiProvider({
      messages: [
        {
          role: "system",
          content: `Generate a structured exam paper JSON array ONLY (no markdown). Each item: {"text":"...","type":"mcq"|"descriptive","options":["A","B","C","D"],"correctAnswer":"...","marks":number,"difficulty":"easy"|"medium"|"hard"}.`
        },
        {
          role: "user",
          content: `Subject: ${subjectName}\nTopic: ${topic}\nDifficulty: ${difficulty}\nMCQ count: ${mcqCount}\nDescriptive count: ${descCount}\nTarget Total Marks: ${totalMarks}`
        }
      ],
      temperature: 0.3,
      max_tokens: 1600
    });

    let questions = [];
    let source = "ai";
    let notice = null;

    if (aiRes.ok) {
      try {
        const cleaned = aiRes.content.replace(/```json/gi, "").replace(/```/g, "").trim();
        const parsed = JSON.parse(cleaned);
        if (Array.isArray(parsed) && parsed.length > 0) {
          questions = parsed.map((q) => ({
            text: sanitizeString(q?.text, 2000),
            type: ["mcq", "descriptive", "true_false"].includes(q?.type) ? q.type : "descriptive",
            options: Array.isArray(q?.options) ? q.options.map((o) => sanitizeString(String(o), 300)) : [],
            correctAnswer: sanitizeString(q?.correctAnswer, 1000),
            marks: Number(q?.marks) || 2,
            difficulty: ["easy", "medium", "hard"].includes(q?.difficulty) ? q.difficulty : "medium"
          }));
        } else {
          throw new Error("Invalid JSON structure from AI.");
        }
      } catch {
        source = "fallback";
        notice = "AI returned non-JSON output; generated editable template draft for manual review.";
      }
    } else {
      source = "fallback";
      notice = `Live AI unavailable (${aiRes.error}). Created an editable draft paper template — review and customize before approving.`;
    }

    if (questions.length === 0) {
      for (let i = 1; i <= mcqCount; i++) {
        questions.push({
          text: `[Draft MCQ ${i}] Key concept question on ${topic} (${subjectName}) — edit before publishing.`,
          type: "mcq",
          options: ["Option A", "Option B", "Option C", "Option D"],
          correctAnswer: "Option A",
          marks: 2,
          difficulty: difficulty === "mixed" ? "medium" : difficulty
        });
      }
      for (let i = 1; i <= descCount; i++) {
        questions.push({
          text: `[Draft Descriptive ${i}] Explain and analyze ${topic} in ${subjectName} with an example.`,
          type: "descriptive",
          options: [],
          correctAnswer: "Teacher reference rubric required.",
          marks: 5,
          difficulty: difficulty === "mixed" ? "medium" : difficulty
        });
      }
    }

    const paper = await QuestionPaper.create({
      teacher: req.teacher._id,
      title,
      subjectName,
      topic,
      difficulty,
      totalMarks,
      questions,
      source,
      status: "draft"
    });

    return res.status(201).json({ paper, liveAi: source === "ai", notice });
  } catch (err) {
    return next(err);
  }
});

router.put("/faculty/question-papers/:id/approve", authenticate, requireRole("teacher"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const paper = await QuestionPaper.findById(req.params.id);
    if (!paper) return next(new AppError("Question paper not found.", 404));
    if (String(paper.teacher) !== String(req.teacher._id)) return next(new AppError("Access denied.", 403));

    if (Array.isArray(req.body?.questions) && req.body.questions.length > 0) {
      paper.questions = req.body.questions;
    }

    const saveToBank = Boolean(req.body?.saveToBank ?? true);
    let savedCount = 0;

    if (saveToBank && paper.status !== "saved_to_bank") {
      const docs = paper.questions
        .filter((q) => q.text && q.correctAnswer)
        .map((q) => ({
          text: q.text,
          type: q.type,
          options: q.options || [],
          correctAnswer: q.correctAnswer,
          marks: q.marks || 1,
          subjectName: paper.subjectName,
          difficulty: q.difficulty || "medium",
          createdBy: req.user.userId || null
        }));
      if (docs.length > 0) {
        const inserted = await Question.insertMany(docs);
        savedCount = inserted.length;
      }
      paper.status = "saved_to_bank";
    } else {
      paper.status = "approved";
    }
    paper.approvedAt = new Date();
    await paper.save();

    return res.status(200).json({ paper, savedToQuestionBank: savedCount });
  } catch (err) {
    return next(err);
  }
});

// ---------- 6. AI ANSWER EVALUATOR ----------

router.get("/faculty/answer-evaluations", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const filter = req.user.role === "teacher" ? { teacher: req.teacher._id } : {};
    const list = await AnswerEvaluation.find(filter).sort({ createdAt: -1 }).limit(50);
    return res.status(200).json(list);
  } catch (err) {
    return next(err);
  }
});

router.post("/faculty/answer-evaluations", authenticate, requireRole("teacher"), requireApprovedTeacher, aiLimiter, async (req, res, next) => {
  try {
    const subjectName = sanitizeString(req.body?.subjectName, 140);
    const questionText = sanitizeString(req.body?.questionText, 2000);
    const referenceAnswer = sanitizeString(req.body?.referenceAnswer, 4000);
    const rubric = sanitizeString(req.body?.rubric, 2000);
    const studentAnswer = sanitizeString(req.body?.studentAnswer, 5000);
    const maxMarks = Math.min(100, Math.max(1, Number(req.body?.maxMarks ?? 10)));

    if (!subjectName || !questionText || !referenceAnswer || !studentAnswer) {
      return next(new AppError("subjectName, questionText, referenceAnswer, and studentAnswer are required.", 400));
    }

    const aiRes = await callAiProvider({
      messages: [
        {
          role: "system",
          content: `Evaluate a student's descriptive answer strictly against the reference answer and rubric. Return JSON ONLY: {"suggestedMarks":number,"feedback":"...","missingConcepts":["..."]}. Suggested marks must be between 0 and ${maxMarks}.`
        },
        {
          role: "user",
          content: `Question: ${questionText}\nMax Marks: ${maxMarks}\nReference Answer: ${referenceAnswer}\nRubric: ${rubric || "Accuracy and completeness"}\nStudent Answer: ${studentAnswer}`
        }
      ],
      temperature: 0.1,
      max_tokens: 700
    });

    let aiSuggestedMarks = null;
    let aiFeedback = "";
    let missingConcepts = [];
    let aiProvider = "manual-pending";
    let notice = null;

    if (aiRes.ok) {
      try {
        const cleaned = aiRes.content.replace(/```json/gi, "").replace(/```/g, "").trim();
        const parsed = JSON.parse(cleaned);
        aiSuggestedMarks = Math.min(maxMarks, Math.max(0, Number(parsed.suggestedMarks) || 0));
        aiFeedback = sanitizeString(parsed.feedback, 3000);
        missingConcepts = Array.isArray(parsed.missingConcepts) ? parsed.missingConcepts.map((m) => sanitizeString(String(m), 200)).slice(0, 10) : [];
        aiProvider = aiRes.provider;
      } catch {
        aiFeedback = aiRes.content.slice(0, 2000);
        aiProvider = aiRes.provider;
        notice = "AI returned narrative feedback instead of structured marks; enter marks manually.";
      }
    } else {
      notice = `Live AI unavailable (${aiRes.error}). Evaluation saved for manual teacher grading — never auto-published.`;
    }

    const evaluation = await AnswerEvaluation.create({
      teacher: req.teacher._id,
      studentRegNo: sanitizeString(req.body?.studentRegNo, 40),
      subjectName,
      questionText,
      referenceAnswer,
      rubric,
      studentAnswer,
      maxMarks,
      aiSuggestedMarks,
      aiFeedback,
      missingConcepts,
      aiProvider,
      status: "pending_approval" // NEVER auto-published!
    });

    return res.status(201).json({ evaluation, liveAi: aiRes.ok, notice });
  } catch (err) {
    return next(err);
  }
});

router.put("/faculty/answer-evaluations/:id/approve", authenticate, requireRole("teacher"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const ev = await AnswerEvaluation.findById(req.params.id);
    if (!ev) return next(new AppError("Evaluation not found.", 404));
    if (String(ev.teacher) !== String(req.teacher._id)) return next(new AppError("Access denied.", 403));

    const finalMarks = Number(req.body?.finalMarks);
    if (!Number.isFinite(finalMarks) || finalMarks < 0 || finalMarks > ev.maxMarks) {
      return next(new AppError(`finalMarks must be between 0 and ${ev.maxMarks}.`, 400));
    }
    ev.finalMarks = finalMarks;
    ev.teacherFeedback = sanitizeString(req.body?.teacherFeedback, 3000);
    ev.status = "approved";
    ev.approvedAt = new Date();
    await ev.save();

    return res.status(200).json(ev);
  } catch (err) {
    return next(err);
  }
});

// ---------- 7. AI LECTURE ASSISTANT ----------

router.post("/faculty/ai/lecture-assistant", authenticate, requireRole("teacher"), requireApprovedTeacher, aiLimiter, async (req, res, next) => {
  try {
    const subjectName = sanitizeString(req.body?.subjectName, 140);
    const topic = sanitizeString(req.body?.topic, 200);
    const mode = ["notes", "summary", "examples", "practice_questions"].includes(req.body?.mode) ? req.body.mode : "notes";
    if (!subjectName || !topic) return next(new AppError("subjectName and topic are required.", 400));

    const aiRes = await callAiProvider({
      messages: [
        { role: "system", content: `You are evalX AI Lecture Assistant for faculty. Generate crisp, classroom-ready ${mode.replace("_", " ")} with clear headings. Mark as AI-generated draft for teacher review.` },
        { role: "user", content: `Subject: ${subjectName}\nTopic: ${topic}\nOutput format: ${mode}` }
      ],
      temperature: 0.3,
      max_tokens: 1200
    });

    if (!aiRes.ok) {
      return res.status(503).json({
        error: `AI Lecture Assistant is currently unavailable (${aiRes.error}). Configure NVIDIA_API_KEY in backend/.env.`,
        liveAi: false
      });
    }

    return res.status(200).json({ liveAi: true, mode, subjectName, topic, content: aiRes.content });
  } catch (err) {
    return next(err);
  }
});

// ---------- 8. AI CLASS PERFORMANCE ANALYZER ----------

router.get("/faculty/ai/class-analyzer", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const filter = req.user.role === "teacher"
      ? { college: req.teacher.college, branch: req.teacher.branch, group: req.teacher.group }
      : {};
    const students = await Student.find(filter);
    const totalStudents = students.length;

    const avgCgpa = totalStudents > 0
      ? Math.round((students.reduce((s, st) => s + Number(st.cgpa || 0), 0) / totalStudents) * 100) / 100
      : null;

    // Aggregate weak subjects across the cohort strictly from real stored profiles
    const subjectCounts = {};
    for (const st of students) {
      for (const w of st.weakSubjects || []) {
        subjectCounts[w.name] = (subjectCounts[w.name] || 0) + 1;
      }
    }
    const difficultSubjects = Object.entries(subjectCounts)
      .map(([subject, affectedStudents]) => ({ subject, affectedStudents }))
      .sort((a, b) => b.affectedStudents - a.affectedStudents);

    const studentsNeedingSupport = students
      .filter((s) => Number(s.cgpa || 0) < 6 || (s.weakSubjects || []).length >= 2)
      .map((s) => ({ id: s._id, name: s.name, regNo: s.regNo, cgpa: s.cgpa, weakCount: s.weakSubjects?.length || 0 }));

    const recommendations = [];
    if (difficultSubjects.length > 0) {
      recommendations.push(`Schedule a targeted revision session for "${difficultSubjects[0].subject}" (${difficultSubjects[0].affectedStudents} students flagged).`);
    }
    if (studentsNeedingSupport.length > 0) {
      recommendations.push(`Arrange check-in mentoring with ${studentsNeedingSupport.length} student(s) showing low CGPA or multiple weak subjects.`);
    }
    if (recommendations.length === 0 && totalStudents > 0) {
      recommendations.push("Cohort performance is steady; consider introducing enrichment problem sets.");
    }

    return res.status(200).json({
      totalStudents,
      averageCgpa: avgCgpa,
      difficultSubjects,
      studentsNeedingSupport,
      recommendations
    });
  } catch (err) {
    return next(err);
  }
});

// ---------- 9. STUDENT DOUBT MANAGEMENT ----------

router.get("/faculty/doubts", authenticate, async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === "teacher" && req.teacher) {
      filter.branch = req.teacher.branch;
      filter.group = req.teacher.group;
    } else if (req.user.role === "student" && req.user.regNo) {
      filter.studentRegNo = req.user.regNo;
    }
    if (req.query.status) filter.status = sanitizeString(String(req.query.status), 20);
    const items = await StudentDoubt.find(filter).sort({ status: 1, createdAt: -1 });
    return res.status(200).json(items);
  } catch (err) {
    return next(err);
  }
});

router.post("/faculty/doubts", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = req.user.studentId
      ? await Student.findById(req.user.studentId)
      : await Student.findOne({ regNo: req.user.regNo });
    if (!student) return next(new AppError("Student profile not found.", 404));

    const subjectName = sanitizeString(req.body?.subjectName, 140);
    const question = sanitizeString(req.body?.question, 2000);
    if (!subjectName || !question) return next(new AppError("subjectName and question are required.", 400));

    const doubt = await StudentDoubt.create({
      student: student._id,
      studentName: student.name,
      studentRegNo: student.regNo,
      subjectName,
      topic: sanitizeString(req.body?.topic, 160),
      question,
      branch: student.branch,
      group: student.group,
      status: "open"
    });
    return res.status(201).json(doubt);
  } catch (err) {
    return next(err);
  }
});

router.put("/faculty/doubts/:id/respond", authenticate, requireRole("teacher"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const doubt = await StudentDoubt.findById(req.params.id);
    if (!doubt) return next(new AppError("Doubt not found.", 404));
    const answer = sanitizeString(req.body?.answer, 3000);
    if (!answer) return next(new AppError("Answer text is required.", 400));

    doubt.answer = answer;
    doubt.answeredBy = req.teacher._id;
    doubt.answeredAt = new Date();
    doubt.status = "resolved";
    await doubt.save();

    if (doubt.student) {
      const stu = await Student.findById(doubt.student);
      if (stu?.user) {
        await Notification.create({
          recipient: stu.user,
          title: `Doubt Answered: ${doubt.subjectName}`,
          message: `${req.teacher.name} responded to your question on ${doubt.topic || doubt.subjectName}.`,
          type: "info"
        });
      }
    }
    return res.status(200).json(doubt);
  } catch (err) {
    return next(err);
  }
});

// ---------- 10. DISCUSSION FORUM ----------

router.get("/faculty/forum", authenticate, async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === "teacher" && req.teacher) {
      filter.branch = req.teacher.branch;
      filter.group = req.teacher.group;
    }
    const posts = await ForumPost.find(filter).sort({ pinned: -1, createdAt: -1 }).limit(100);
    return res.status(200).json(posts);
  } catch (err) {
    return next(err);
  }
});

router.post("/faculty/forum", authenticate, async (req, res, next) => {
  try {
    const subjectName = sanitizeString(req.body?.subjectName, 140);
    const title = sanitizeString(req.body?.title, 180);
    const body = sanitizeString(req.body?.body, 3000);
    if (!subjectName || !title || !body) return next(new AppError("subjectName, title, and body are required.", 400));

    const branch = req.teacher?.branch || sanitizeString(req.body?.branch, 40) || "";
    const group = req.teacher?.group || sanitizeString(req.body?.group, 20) || "";

    const post = await ForumPost.create({
      subjectName,
      title,
      body,
      authorName: req.teacher?.name || req.user.name || req.user.email || "User",
      authorRole: req.user.role,
      branch,
      group,
      pinned: req.user.role === "teacher" ? Boolean(req.body?.pinned) : false
    });
    return res.status(201).json(post);
  } catch (err) {
    return next(err);
  }
});

router.post("/faculty/forum/:id/reply", authenticate, async (req, res, next) => {
  try {
    const post = await ForumPost.findById(req.params.id);
    if (!post) return next(new AppError("Discussion post not found.", 404));
    if (post.locked) return next(new AppError("This discussion thread is locked.", 403));
    const body = sanitizeString(req.body?.body, 2000);
    if (!body) return next(new AppError("Reply body is required.", 400));

    post.replies.push({
      authorName: req.teacher?.name || req.user.name || req.user.email || "User",
      authorRole: req.user.role,
      body
    });
    await post.save();
    return res.status(201).json(post);
  } catch (err) {
    return next(err);
  }
});

router.put("/faculty/forum/:id/moderate", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const post = await ForumPost.findById(req.params.id);
    if (!post) return next(new AppError("Post not found.", 404));
    if (req.body?.pinned !== undefined) post.pinned = Boolean(req.body.pinned);
    if (req.body?.locked !== undefined) post.locked = Boolean(req.body.locked);
    await post.save();
    return res.status(200).json(post);
  } catch (err) {
    return next(err);
  }
});

// ---------- 11 & 12. PARENT COMMUNICATION & RESTRICTED COUNSELLING ----------

router.get("/faculty/counselling", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const filter = req.user.role === "teacher" ? { teacher: req.teacher._id } : {};
    if (req.query.recordType) filter.recordType = sanitizeString(String(req.query.recordType), 30);
    const items = await CounsellingRecord.find(filter)
      .populate("student", "name regNo branch group cgpa")
      .sort({ createdAt: -1 });
    return res.status(200).json(items);
  } catch (err) {
    return next(err);
  }
});

router.post("/faculty/counselling", authenticate, requireRole("teacher"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const student = await Student.findById(req.body?.studentId);
    if (!student) return next(new AppError("Student not found.", 404));
    if (!ensureTeacherCanAccessStudent(req.teacher, student, req.user.role)) {
      return next(new AppError("Access denied. Cannot log records for students outside your cohort.", 403));
    }
    const summary = sanitizeString(req.body?.summary, 2000);
    if (!summary) return next(new AppError("Summary is required.", 400));

    const record = await CounsellingRecord.create({
      teacher: req.teacher._id,
      student: student._id,
      recordType: req.body?.recordType === "parent_communication" ? "parent_communication" : "counselling",
      summary,
      actionTaken: sanitizeString(req.body?.actionTaken, 1500),
      outcome: sanitizeString(req.body?.outcome, 1000),
      followUpDate: req.body?.followUpDate ? new Date(req.body.followUpDate) : null,
      channel: ["in_person", "email", "phone", "online", "report"].includes(req.body?.channel) ? req.body.channel : "in_person",
      status: ["open", "in_progress", "resolved", "shared"].includes(req.body?.status) ? req.body.status : "open"
    });
    await logAudit({ req, action: `create_${record.recordType}`, resource: "CounsellingRecord", resourceId: record._id });
    return res.status(201).json(record);
  } catch (err) {
    return next(err);
  }
});

// ---------- 13 & 16. FACULTY PROFILE & RESEARCH WORKSPACE ----------

router.get("/faculty/profile", authenticate, requireRole("teacher"), async (req, res, next) => {
  try {
    const teacher = await Teacher.findOne({ email: req.user.email });
    if (!teacher) return next(new AppError("Teacher not found.", 404));
    return res.status(200).json(teacher);
  } catch (err) {
    return next(err);
  }
});

router.put("/faculty/profile", authenticate, requireRole("teacher"), async (req, res, next) => {
  try {
    const teacher = await Teacher.findOne({ email: req.user.email });
    if (!teacher) return next(new AppError("Teacher not found.", 404));

    const b = req.body || {};
    if (typeof b.designation === "string") teacher.designation = sanitizeString(b.designation, 100);
    if (typeof b.qualifications === "string") teacher.qualifications = sanitizeString(b.qualifications, 300);
    if (b.experienceYears !== undefined) teacher.experienceYears = Math.min(60, Math.max(0, Number(b.experienceYears) || 0));
    if (Array.isArray(b.certifications)) teacher.certifications = b.certifications.map((c) => sanitizeString(String(c), 160)).filter(Boolean);
    if (Array.isArray(b.researchInterests)) teacher.researchInterests = b.researchInterests.map((c) => sanitizeString(String(c), 120)).filter(Boolean);
    if (Array.isArray(b.conferences)) teacher.conferences = b.conferences.map((c) => sanitizeString(String(c), 200)).filter(Boolean);
    if (Array.isArray(b.achievements)) teacher.achievements = b.achievements.map((c) => sanitizeString(String(c), 200)).filter(Boolean);
    if (Array.isArray(b.publications)) {
      teacher.publications = b.publications.slice(0, 30).map((p) => ({
        title: sanitizeString(p?.title, 240) || "Untitled Publication",
        venue: sanitizeString(p?.venue, 160),
        year: p?.year ? Number(p.year) : null,
        link: sanitizeString(p?.link, 300)
      }));
    }
    if (Array.isArray(b.researchProjects)) {
      teacher.researchProjects = b.researchProjects.slice(0, 20).map((p) => ({
        title: sanitizeString(p?.title, 200) || "Untitled Project",
        status: sanitizeString(p?.status, 40) || "ongoing",
        description: sanitizeString(p?.description, 800)
      }));
    }
    await teacher.save();
    return res.status(200).json(teacher);
  } catch (err) {
    return next(err);
  }
});

// ---------- 14. FACULTY WORKLOAD ----------

router.get("/faculty/workload", authenticate, requireRole("teacher"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const [entries, studentsCount, assignmentsCount, lessonsCount] = await Promise.all([
      TimetableEntry.find({ teacher: req.teacher._id }),
      Student.countDocuments({ college: req.teacher.college, branch: req.teacher.branch, group: req.teacher.group }),
      Assignment.countDocuments({ teacher: req.teacher._id }),
      LessonPlan.countDocuments({ teacher: req.teacher._id })
    ]);

    const weeklyMinutes = entries.reduce((sum, e) => sum + Math.max(0, timeToMinutes(e.endTime) - timeToMinutes(e.startTime)), 0);
    const conflicts = findTimetableConflicts(entries);
    const uniqueSubjects = [...new Set(entries.map((e) => e.subjectName))];

    return res.status(200).json({
      weeklyTeachingHours: Math.round((weeklyMinutes / 60) * 10) / 10,
      scheduledSessions: entries.length,
      subjectsCount: uniqueSubjects.length,
      subjects: uniqueSubjects,
      assignedStudents: studentsCount,
      assignmentsCreated: assignmentsCount,
      lessonPlansCreated: lessonsCount,
      conflictsCount: conflicts.length,
      conflicts
    });
  } catch (err) {
    return next(err);
  }
});

// ---------- 15. FACULTY LEAVE MANAGEMENT ----------

router.get("/faculty/leaves", authenticate, requireRole("teacher", "admin"), async (req, res, next) => {
  try {
    let filter = {};
    if (req.user.role === "teacher") {
      const teacher = await Teacher.findOne({ email: req.user.email });
      if (!teacher) return next(new AppError("Teacher not found.", 404));
      filter.teacher = teacher._id;
    }
    const leaves = await FacultyLeave.find(filter).sort({ createdAt: -1 });
    return res.status(200).json(leaves);
  } catch (err) {
    return next(err);
  }
});

router.post("/faculty/leaves", authenticate, requireRole("teacher"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const startDate = req.body?.startDate ? new Date(req.body.startDate) : null;
    const endDate = req.body?.endDate ? new Date(req.body.endDate) : null;
    const reason = sanitizeString(req.body?.reason, 1000);
    if (!startDate || !endDate || Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || !reason) {
      return next(new AppError("startDate, endDate, and reason are required.", 400));
    }
    if (endDate < startDate) return next(new AppError("endDate cannot be before startDate.", 400));

    const leave = await FacultyLeave.create({
      teacher: req.teacher._id,
      teacherName: req.teacher.name,
      leaveType: ["casual", "sick", "earned", "academic", "emergency"].includes(req.body?.leaveType) ? req.body.leaveType : "casual",
      startDate,
      endDate,
      reason,
      status: "pending"
    });
    return res.status(201).json(leave);
  } catch (err) {
    return next(err);
  }
});

router.put("/admin/leaves/:id/review", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    const leave = await FacultyLeave.findById(req.params.id);
    if (!leave) return next(new AppError("Leave request not found.", 404));
    const status = req.body?.status;
    if (!["approved", "rejected"].includes(status)) {
      return next(new AppError("Status must be 'approved' or 'rejected'.", 400));
    }
    leave.status = status;
    leave.reviewedBy = req.user.email || req.user.role;
    leave.reviewNote = sanitizeString(req.body?.reviewNote, 500);
    leave.reviewedAt = new Date();
    await leave.save();
    await logAudit({ req, action: `leave_${status}`, resource: "FacultyLeave", resourceId: leave._id });
    return res.status(200).json(leave);
  } catch (err) {
    return next(err);
  }
});

// ---------- 18. ADVANCED FACULTY REPORTS ----------

router.get("/faculty/reports/summary", authenticate, requireRole("teacher", "admin"), requireApprovedTeacher, async (req, res, next) => {
  try {
    const studentFilter = req.user.role === "teacher"
      ? { college: req.teacher.college, branch: req.teacher.branch, group: req.teacher.group }
      : {};
    const teacherFilter = req.user.role === "teacher" ? { teacher: req.teacher._id } : {};

    const [students, syllabi, assignments, exams, attendanceCount, lessonsCompleted] = await Promise.all([
      Student.find(studentFilter),
      Syllabus.find(teacherFilter),
      Assignment.countDocuments(teacherFilter),
      Examination.countDocuments(),
      Attendance.countDocuments(teacherFilter),
      LessonPlan.countDocuments({ ...teacherFilter, status: "completed" })
    ]);

    const avgCgpa = students.length > 0
      ? Math.round((students.reduce((s, x) => s + Number(x.cgpa || 0), 0) / students.length) * 100) / 100
      : null;

    const syllabusAvgCompletion = syllabi.length > 0
      ? Math.round(
          syllabi.map(attachSyllabusStats).reduce((s, x) => s + x.completionPercentage, 0) / syllabi.length
        )
      : null;

    return res.status(200).json({
      studentCount: students.length,
      averageCgpa: avgCgpa,
      assignmentsCount: assignments,
      examinationsCount: exams,
      attendanceRecordsCount: attendanceCount,
      completedLessonsCount: lessonsCompleted,
      syllabusCompletionPercentage: syllabusAvgCompletion
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
