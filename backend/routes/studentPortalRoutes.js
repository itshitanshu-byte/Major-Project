import express from "express";
import Student from "../models/Student.js";
import AcademicRecord from "../models/AcademicRecord.js";
import AcademicGoal from "../models/AcademicGoal.js";
import Attendance from "../models/Attendance.js";
import Assignment from "../models/Assignment.js";
import Submission from "../models/Submission.js";
import Examination from "../models/Examination.js";
import QuizAttempt from "../models/QuizAttempt.js";
import Notification from "../models/Notification.js";
import AIReport from "../models/AIReport.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { sanitizeString } from "../middleware/validate.js";
import { calculateStudentPerformance } from "../services/academicCalcService.js";

const router = express.Router();

const CAREER_ROLE_REQUIREMENTS = [
  {
    role: "Software Developer",
    minCgpa: 6.5,
    requiredSkills: ["Data Structures", "Algorithms", "Git", "SQL", "OOP"],
    preferredLanguages: ["Java", "C++", "Python", "JavaScript"],
    roadmap: [
      "Master core DSA patterns (arrays, trees, graphs, DP).",
      "Build 2+ end-to-end software projects with tests and version control.",
      "Practice SQL queries and database schema design."
    ]
  },
  {
    role: "Full Stack Developer",
    minCgpa: 6.5,
    requiredSkills: ["React", "Node.js", "Express", "MongoDB", "SQL", "REST API", "Git", "HTML", "CSS"],
    preferredLanguages: ["JavaScript", "TypeScript"],
    roadmap: [
      "Build responsive UIs with React and state management.",
      "Design secure REST APIs with authentication and validation.",
      "Deploy a production full-stack application with CI/CD."
    ]
  },
  {
    role: "Data Analyst",
    minCgpa: 6.5,
    requiredSkills: ["SQL", "Excel", "Statistics", "Data Visualization", "Python", "Power BI"],
    preferredLanguages: ["Python", "R", "SQL"],
    roadmap: [
      "Master SQL joins, window functions, and aggregations.",
      "Create interactive dashboards in Power BI, Tableau, or Python.",
      "Complete exploratory data analysis case studies."
    ]
  },
  {
    role: "AI/ML Engineer",
    minCgpa: 7.0,
    requiredSkills: ["Python", "Machine Learning", "Deep Learning", "Linear Algebra", "Statistics", "Pandas", "NumPy"],
    preferredLanguages: ["Python", "C++"],
    roadmap: [
      "Strengthen linear algebra, probability, and calculus foundations.",
      "Train and evaluate ML models using scikit-learn and PyTorch.",
      "Deploy an ML inference API with clear evaluation metrics."
    ]
  },
  {
    role: "Cloud Engineer",
    minCgpa: 6.5,
    requiredSkills: ["Linux", "Docker", "Kubernetes", "Networking", "AWS", "CI/CD", "Terraform"],
    preferredLanguages: ["Python", "Bash", "Go"],
    roadmap: [
      "Learn Linux administration, networking, and containerization.",
      "Deploy multi-service apps on AWS, GCP, or Azure.",
      "Automate infrastructure provisioning with Terraform."
    ]
  },
  {
    role: "Cybersecurity Analyst",
    minCgpa: 6.5,
    requiredSkills: ["Networking", "Linux", "OWASP", "Cryptography", "Security", "Python"],
    preferredLanguages: ["Python", "Bash", "C"],
    roadmap: [
      "Understand TCP/IP, HTTP security headers, and OWASP Top 10.",
      "Practice CTF labs and log analysis workflows.",
      "Earn foundational certifications such as Security+."
    ]
  },
  {
    role: "DevOps Engineer",
    minCgpa: 6.5,
    requiredSkills: ["Linux", "Docker", "Kubernetes", "CI/CD", "Git", "Monitoring", "Cloud"],
    preferredLanguages: ["Python", "Bash", "YAML"],
    roadmap: [
      "Build automated build/test/deploy pipelines with GitHub Actions.",
      "Containerize applications and manage orchestration.",
      "Set up logging, metrics, and alerting for services."
    ]
  }
];

async function resolveStudent(req) {
  if (req.user.studentId) {
    const byId = await Student.findById(req.user.studentId);
    if (byId) return byId;
  }
  if (req.user.regNo) {
    const byReg = await Student.findOne({ regNo: req.user.regNo });
    if (byReg) return byReg;
  }
  if (req.user.userId) {
    return Student.findOne({ user: req.user.userId });
  }
  return null;
}

// ---------- GET /api/students/overview ----------
router.get("/students/overview", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudent(req);
    if (!student) return next(new AppError("Student profile not found.", 404));

    const userId = req.user.userId || req.user.id;
    const now = new Date();

    const [records, attendanceDocs, assignments, submissions, exams, unreadNotifications, aiReports] = await Promise.all([
      AcademicRecord.find({ student: student._id }).sort({ semesterNumber: 1, subjectName: 1 }),
      Attendance.find({ student: student._id }),
      Assignment.find({
        status: { $in: ["published", "closed"] },
        $or: [
          { assignedStudents: student._id },
          { branch: student.branch, group: student.group },
          { branch: student.branch, group: "" }
        ]
      }),
      Submission.find({ student: student._id }),
      Examination.find({ status: { $in: ["scheduled", "active"] }, endDate: { $gte: now } }),
      userId && String(userId).match(/^[0-9a-fA-F]{24}$/)
        ? Notification.countDocuments({ recipient: userId, read: false })
        : Promise.resolve(0),
      AIReport.find({ student: student._id }).sort({ createdAt: -1 }).limit(5)
    ]);

    const performance = calculateStudentPerformance(records);

    // Build semester chart data from structured AcademicRecords OR legacy Student.marks.btech
    let semesterSummary = performance.semesters;
    let cgpa = performance.cgpa;
    let overallPercentage = null;

    if (records.length > 0) {
      const avgPct = records.reduce((s, r) => s + Number(r.percentage || 0), 0) / records.length;
      overallPercentage = Math.round(avgPct * 100) / 100;
    } else if (Array.isArray(student.marks?.btech) && student.marks.btech.length > 0) {
      const sorted = [...student.marks.btech].sort((a, b) => a.sem - b.sem);
      semesterSummary = sorted.map((blk) => {
        const subs = blk.subjects || [];
        const avg = subs.length > 0 ? subs.reduce((s, sub) => s + Number(sub.score || 0), 0) / subs.length : 0;
        return {
          semesterNumber: blk.sem,
          sgpa: Math.round((avg / 10) * 100) / 100,
          totalCredits: subs.reduce((s, sub) => s + Number(sub.credits || 3), 0),
          earnedCredits: subs.filter((sub) => Number(sub.score) >= 40).reduce((s, sub) => s + Number(sub.credits || 3), 0),
          subjectCount: subs.length,
          passed: subs.filter((sub) => Number(sub.score) >= 40).length,
          failed: subs.filter((sub) => Number(sub.score) < 40).length,
          absent: 0
        };
      });
      cgpa = student.cgpa;
      const allSubs = sorted.flatMap((blk) => blk.subjects || []);
      if (allSubs.length > 0) {
        overallPercentage = Math.round((allSubs.reduce((s, sub) => s + Number(sub.score || 0), 0) / allSubs.length) * 100) / 100;
      }
    }

    const latestSem = semesterSummary.length > 0 ? semesterSummary[semesterSummary.length - 1] : null;
    let improvementPct = performance.improvementPercentage;
    if (improvementPct === null && semesterSummary.length >= 2) {
      const prev = semesterSummary[semesterSummary.length - 2].sgpa;
      const latest = semesterSummary[semesterSummary.length - 1].sgpa;
      if (prev > 0) improvementPct = Math.round(((latest - prev) / prev) * 10000) / 100;
    }

    const totalClasses = attendanceDocs.length;
    const presentClasses = attendanceDocs.filter((a) => ["present", "late", "excused"].includes(a.status)).length;
    const attendancePercentage = totalClasses > 0 ? Math.round((presentClasses / totalClasses) * 10000) / 100 : null;

    return res.status(200).json({
      student: {
        id: student._id,
        name: student.name,
        regNo: student.regNo,
        college: student.college,
        branch: student.branch,
        group: student.group,
        currentSemester: student.currentSemester,
        academicStatus: student.academicStatus,
        admissionYear: student.admissionYear,
        careerGoal: student.careerGoal
      },
      metrics: {
        cgpa,
        currentSgpa: latestSem?.sgpa ?? null,
        overallPercentage,
        completedSemesters: semesterSummary.length,
        attendancePercentage,
        totalClasses,
        completedAssignments: submissions.length,
        totalAssignments: assignments.length,
        upcomingExams: exams.length,
        improvementPercentage: improvementPct,
        unreadNotifications
      },
      semesters: semesterSummary,
      recordsCount: records.length,
      hasStructuredRecords: records.length > 0,
      recentAiReports: aiReports
    });
  } catch (error) {
    return next(error);
  }
});

// ---------- Extended Profile Update (safe fields only — marks/CGPA blocked) ----------
router.patch("/students/portfolio", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudent(req);
    if (!student) return next(new AppError("Student profile not found.", 404));

    const b = req.body || {};
    if (typeof b.headline === "string") student.headline = sanitizeString(b.headline, 160);
    if (typeof b.bio === "string") student.bio = sanitizeString(b.bio, 1200);
    if (typeof b.githubUrl === "string") student.githubUrl = sanitizeString(b.githubUrl, 300);
    if (typeof b.linkedinUrl === "string") student.linkedinUrl = sanitizeString(b.linkedinUrl, 300);
    if (typeof b.careerGoal === "string") student.careerGoal = sanitizeString(b.careerGoal, 100);
    if (typeof b.phone === "string") student.phone = sanitizeString(b.phone, 25);

    const strArr = (arr, max = 40, len = 60) =>
      Array.isArray(arr) ? arr.map((x) => sanitizeString(String(x), len)).filter(Boolean).slice(0, max) : undefined;

    if (b.skills !== undefined) student.skills = strArr(b.skills) || [];
    if (b.programmingLanguages !== undefined) student.programmingLanguages = strArr(b.programmingLanguages) || [];
    if (b.softSkills !== undefined) student.softSkills = strArr(b.softSkills) || [];
    if (b.achievements !== undefined) student.achievements = strArr(b.achievements, 30, 200) || [];

    if (Array.isArray(b.projects)) {
      student.projects = b.projects.slice(0, 20).map((p) => ({
        title: sanitizeString(p?.title, 140) || "Untitled Project",
        description: sanitizeString(p?.description, 1000),
        techStack: Array.isArray(p?.techStack) ? p.techStack.map((t) => sanitizeString(String(t), 40)).filter(Boolean) : [],
        repoUrl: sanitizeString(p?.repoUrl, 300),
        demoUrl: sanitizeString(p?.demoUrl, 300)
      }));
    }
    if (Array.isArray(b.certifications)) {
      student.certifications = b.certifications.slice(0, 25).map((c) => ({
        title: sanitizeString(c?.title, 140) || "Certification",
        issuer: sanitizeString(c?.issuer, 120),
        issuedDate: c?.issuedDate ? new Date(c.issuedDate) : null,
        credentialUrl: sanitizeString(c?.credentialUrl, 300)
      }));
    }
    if (Array.isArray(b.internships)) {
      student.internships = b.internships.slice(0, 15).map((i) => ({
        company: sanitizeString(i?.company, 140) || "Company",
        role: sanitizeString(i?.role, 120) || "Intern",
        duration: sanitizeString(i?.duration, 80),
        description: sanitizeString(i?.description, 1000)
      }));
    }

    await student.save();
    return res.status(200).json(student);
  } catch (error) {
    return next(error);
  }
});

// ---------- Academic Goal Tracker CRUD ----------
router.get("/students/goals", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudent(req);
    if (!student) return next(new AppError("Student profile not found.", 404));
    const goals = await AcademicGoal.find({ student: student._id }).sort({ status: 1, deadline: 1, createdAt: -1 });
    return res.status(200).json(goals);
  } catch (error) {
    return next(error);
  }
});

router.post("/students/goals", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudent(req);
    if (!student) return next(new AppError("Student profile not found.", 404));

    const title = sanitizeString(req.body?.title, 180);
    const targetValue = Number(req.body?.targetValue ?? 100);
    const currentValue = Math.max(0, Number(req.body?.currentValue ?? 0));
    if (!title || !Number.isFinite(targetValue) || targetValue <= 0) {
      return next(new AppError("Valid goal title and positive targetValue are required.", 400));
    }

    const goal = await AcademicGoal.create({
      student: student._id,
      title,
      description: sanitizeString(req.body?.description, 1000),
      category: ["cgpa", "subject", "course", "attendance", "certification", "exam", "other"].includes(req.body?.category)
        ? req.body.category
        : "other",
      targetValue,
      currentValue,
      unit: sanitizeString(req.body?.unit, 20) || "%",
      deadline: req.body?.deadline ? new Date(req.body.deadline) : null,
      status: currentValue >= targetValue ? "completed" : "active",
      progressHistory: [{ value: currentValue, note: "Goal created" }]
    });
    return res.status(201).json(goal);
  } catch (error) {
    return next(error);
  }
});

router.put("/students/goals/:id", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudent(req);
    const goal = await AcademicGoal.findById(req.params.id);
    if (!goal) return next(new AppError("Goal not found.", 404));
    if (!student || String(goal.student) !== String(student._id)) {
      return next(new AppError("Access denied.", 403));
    }

    if (typeof req.body?.title === "string") goal.title = sanitizeString(req.body.title, 180);
    if (typeof req.body?.description === "string") goal.description = sanitizeString(req.body.description, 1000);
    if (req.body?.targetValue !== undefined) goal.targetValue = Math.max(1, Number(req.body.targetValue));
    if (req.body?.currentValue !== undefined) {
      const nextVal = Math.max(0, Number(req.body.currentValue));
      goal.currentValue = nextVal;
      goal.progressHistory.push({
        value: nextVal,
        note: sanitizeString(req.body?.progressNote, 200) || "Progress updated"
      });
      if (nextVal >= goal.targetValue) goal.status = "completed";
    }
    if (["active", "completed", "paused"].includes(req.body?.status)) goal.status = req.body.status;
    await goal.save();
    return res.status(200).json(goal);
  } catch (error) {
    return next(error);
  }
});

router.delete("/students/goals/:id", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudent(req);
    const goal = await AcademicGoal.findById(req.params.id);
    if (!goal) return next(new AppError("Goal not found.", 404));
    if (!student || String(goal.student) !== String(student._id)) {
      return next(new AppError("Access denied.", 403));
    }
    await goal.deleteOne();
    return res.status(200).json({ success: true });
  } catch (error) {
    return next(error);
  }
});

// ---------- Career & Placement Readiness (estimates based ONLY on declared skills & real CGPA) ----------
router.get("/students/career-readiness", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudent(req);
    if (!student) return next(new AppError("Student profile not found.", 404));

    const declaredSkills = [
      ...(student.skills || []),
      ...(student.programmingLanguages || [])
    ].map((s) => s.toLowerCase().trim());

    const attempts = await QuizAttempt.find({ student: student._id, evaluationStatus: "evaluated" });
    const avgQuiz = attempts.length > 0
      ? Math.round((attempts.reduce((s, a) => s + Number(a.percentage || 0), 0) / attempts.length) * 100) / 100
      : null;

    const roles = CAREER_ROLE_REQUIREMENTS.map((spec) => {
      const matchedSkills = spec.requiredSkills.filter((reqSkill) =>
        declaredSkills.some((d) => d.includes(reqSkill.toLowerCase()) || reqSkill.toLowerCase().includes(d))
      );
      const missingSkills = spec.requiredSkills.filter((reqSkill) => !matchedSkills.includes(reqSkill));
      const skillMatchPct = spec.requiredSkills.length > 0
        ? Math.round((matchedSkills.length / spec.requiredSkills.length) * 100)
        : 0;
      const cgpaEligible = Number(student.cgpa || 0) >= spec.minCgpa;
      // Transparent weighted estimate: 70% skill match + 30% CGPA eligibility
      const estimatedReadiness = Math.round(skillMatchPct * 0.7 + (cgpaEligible ? 30 : Math.min(25, (Number(student.cgpa || 0) / spec.minCgpa) * 30)));

      return {
        role: spec.role,
        minCgpa: spec.minCgpa,
        cgpaEligible,
        matchedSkills,
        missingSkills,
        preferredLanguages: spec.preferredLanguages,
        skillMatchPercentage: skillMatchPct,
        estimatedReadinessScore: estimatedReadiness,
        roadmap: spec.roadmap
      };
    });

    return res.status(200).json({
      disclaimer: "Readiness scores are estimates based only on your declared skills and recorded CGPA — not guaranteed placement outcomes.",
      studentCgpa: student.cgpa,
      declaredSkillsCount: declaredSkills.length,
      evaluatedQuizAverage: avgQuiz,
      selectedGoal: student.careerGoal || "",
      roles
    });
  } catch (error) {
    return next(error);
  }
});

// ---------- Downloadable Report Data ----------
router.get("/students/report-data", authenticate, requireRole("student"), async (req, res, next) => {
  try {
    const student = await resolveStudent(req);
    if (!student) return next(new AppError("Student profile not found.", 404));

    const [records, attendanceDocs, aiReports] = await Promise.all([
      AcademicRecord.find({ student: student._id }).sort({ semesterNumber: 1, subjectName: 1 }),
      Attendance.find({ student: student._id }),
      AIReport.find({ student: student._id }).sort({ createdAt: -1 }).limit(3)
    ]);

    const performance = calculateStudentPerformance(records);
    const total = attendanceDocs.length;
    const present = attendanceDocs.filter((a) => ["present", "late", "excused"].includes(a.status)).length;

    return res.status(200).json({
      generatedAt: new Date().toISOString(),
      officialRecords: {
        student: {
          name: student.name,
          regNo: student.regNo,
          college: student.college,
          branch: student.branch,
          group: student.group,
          currentSemester: student.currentSemester,
          admissionYear: student.admissionYear
        },
        marks: student.marks,
        structuredRecords: records,
        attendanceSummary: {
          totalClasses: total,
          attendedClasses: present,
          missedClasses: total - present,
          percentage: total > 0 ? Math.round((present / total) * 10000) / 100 : null
        }
      },
      calculatedAnalytics: performance,
      aiCommentary: aiReports
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
