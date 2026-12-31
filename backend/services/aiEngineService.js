import Student from "../models/Student.js";
import AcademicRecord from "../models/AcademicRecord.js";
import Attendance from "../models/Attendance.js";
import QuizAttempt from "../models/QuizAttempt.js";
import Submission from "../models/Submission.js";
import AIReport from "../models/AIReport.js";
import { calculateStudentPerformance } from "./academicCalcService.js";

export function isAiConfigured() {
  return Boolean(process.env.NVIDIA_API_KEY && process.env.NVIDIA_API_KEY.trim());
}

/**
 * Modular server-side AI provider caller (NVIDIA NIM).
 * Never accepts client-supplied API keys. Never pretends success on failure.
 */
export async function callAiProvider({ messages, model, temperature = 0.25, max_tokens = 1200 }) {
  const apiKey = process.env.NVIDIA_API_KEY && process.env.NVIDIA_API_KEY.trim();
  const chosenModel = model || process.env.NVIDIA_DEFAULT_MODEL || "meta/llama-3.1-70b-instruct";

  if (!apiKey) {
    return {
      ok: false,
      provider: "nvidia-nim",
      model: chosenModel,
      error: "NVIDIA_API_KEY is not configured on the server."
    };
  }

  try {
    const response = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({ model: chosenModel, messages, temperature, max_tokens }),
      signal: AbortSignal.timeout(30000)
    });

    const data = await response.json().catch(() => null);
    if (!response.ok) {
      return {
        ok: false,
        provider: "nvidia-nim",
        model: chosenModel,
        error: data?.error?.message || data?.detail || `Provider returned HTTP ${response.status}.`
      };
    }

    const content = data?.choices?.[0]?.message?.content || "";
    if (!content) {
      return {
        ok: false,
        provider: "nvidia-nim",
        model: chosenModel,
        error: "AI provider returned an empty response."
      };
    }

    return { ok: true, provider: "nvidia-nim", model: chosenModel, content };
  } catch (err) {
    return {
      ok: false,
      provider: "nvidia-nim",
      model: chosenModel,
      error: err.name === "TimeoutError" ? "AI provider request timed out." : err.message
    };
  }
}

/**
 * Loads real academic context for a student — NEVER fabricates missing data.
 */
export async function buildStudentAcademicContext(studentId) {
  const student = await Student.findById(studentId);
  if (!student) return null;

  const [records, attendanceDocs, quizAttempts, submissions] = await Promise.all([
    AcademicRecord.find({ student: student._id }).sort({ semesterNumber: 1 }),
    Attendance.find({ student: student._id }),
    QuizAttempt.find({ student: student._id, evaluationStatus: "evaluated" }),
    Submission.find({ student: student._id })
  ]);

  const performance = calculateStudentPerformance(records);

  let semesters = performance.semesters;
  if (records.length === 0 && Array.isArray(student.marks?.btech) && student.marks.btech.length > 0) {
    semesters = [...student.marks.btech]
      .sort((a, b) => a.sem - b.sem)
      .map((blk) => {
        const subs = blk.subjects || [];
        const avg = subs.length > 0 ? subs.reduce((s, x) => s + Number(x.score || 0), 0) / subs.length : 0;
        return {
          semesterNumber: blk.sem,
          sgpa: Math.round((avg / 10) * 100) / 100,
          subjectCount: subs.length,
          passed: subs.filter((x) => Number(x.score) >= 40).length,
          failed: subs.filter((x) => Number(x.score) < 40).length
        };
      });
  }

  const attendancePct =
    attendanceDocs.length > 0
      ? Math.round(
          (attendanceDocs.filter((a) => ["present", "late", "excused"].includes(a.status)).length /
            attendanceDocs.length) *
            10000
        ) / 100
      : null;

  const avgQuizPct =
    quizAttempts.length > 0
      ? Math.round((quizAttempts.reduce((s, q) => s + Number(q.percentage || 0), 0) / quizAttempts.length) * 100) / 100
      : null;

  const evaluatedSubs = submissions.filter((s) => s.evaluationStatus === "evaluated" && s.marks !== null);

  return {
    student,
    records,
    semesters,
    cgpa: performance.cgpa ?? student.cgpa ?? null,
    weakSubjects:
      performance.weakSubjects.length > 0
        ? performance.weakSubjects
        : (student.weakSubjects || []).map((w) => ({
            subjectName: w.name,
            percentage: w.score,
            reason: w.reason
          })),
    attendance: {
      totalClasses: attendanceDocs.length,
      percentage: attendancePct
    },
    quizzes: {
      attemptsCount: quizAttempts.length,
      averagePercentage: avgQuizPct
    },
    assignments: {
      submittedCount: submissions.length,
      evaluatedCount: evaluatedSubs.length
    },
    improvementPercentage: performance.improvementPercentage,
    trend: performance.trend
  };
}

/**
 * Explainable statistical linear-regression forecast for next semester SGPA.
 * Refuses to invent accuracy when historical data is insufficient.
 */
export function predictAcademicPerformance(semesters = []) {
  const valid = semesters.filter((s) => Number.isFinite(Number(s.sgpa)) && Number(s.sgpa) > 0);
  if (valid.length < 2) {
    return {
      status: "insufficient_data",
      confidence: "none",
      predictedSgpa: null,
      range: null,
      disclaimer: "At least 2 completed semesters with valid SGPA are required to generate a statistical forecast.",
      historicalSemesters: valid.map((s) => ({ semesterNumber: s.semesterNumber, sgpa: Number(s.sgpa) })),
      contributingIndicators: [],
      interventions: ["Log completed semester records to unlock trend forecasting."]
    };
  }

  const n = valid.length;
  const xs = valid.map((_, i) => i + 1);
  const ys = valid.map((s) => Number(s.sgpa));
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;

  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - meanX) * (ys[i] - meanY);
    den += (xs[i] - meanX) ** 2;
  }

  const slope = den !== 0 ? num / den : 0;
  const intercept = meanY - slope * meanX;
  const rawPred = intercept + slope * (n + 1);
  const predictedSgpa = Math.round(Math.min(10, Math.max(0, rawPred)) * 100) / 100;

  // Residual std error gives a transparent uncertainty band
  const residuals = ys.map((y, i) => y - (intercept + slope * xs[i]));
  const mse = residuals.reduce((s, r) => s + r * r, 0) / Math.max(1, n - 1);
  const stdErr = Math.round(Math.max(0.25, Math.sqrt(mse)) * 100) / 100;

  const low = Math.round(Math.max(0, predictedSgpa - stdErr) * 100) / 100;
  const high = Math.round(Math.min(10, predictedSgpa + stdErr) * 100) / 100;
  const confidence = n >= 4 ? "moderate" : "low";
  const trendDirection = slope > 0.08 ? "upward" : slope < -0.08 ? "downward" : "stable";

  return {
    status: "forecast_ready",
    method: "ordinary_least_squares_trend",
    confidence,
    predictedSgpa,
    range: { low, high },
    slopePerSemester: Math.round(slope * 100) / 100,
    trendDirection,
    disclaimer: "This forecast is a statistical estimate based only on past recorded SGPAs. Actual future results depend on effort, exam difficulty, and coursework.",
    historicalSemesters: valid.map((s) => ({ semesterNumber: s.semesterNumber, sgpa: Number(s.sgpa) })),
    contributingIndicators: [
      `${n} historical semesters analyzed (average SGPA: ${Math.round(meanY * 100) / 100}).`,
      `Semester trend slope: ${slope >= 0 ? "+" : ""}${Math.round(slope * 100) / 100} SGPA per semester (${trendDirection}).`
    ],
    interventions:
      trendDirection === "downward"
        ? ["Prioritize revising weak subjects from the last 2 semesters.", "Schedule regular faculty office-hour reviews."]
        : ["Maintain consistent weekly revision cadence.", "Target higher-credit subjects to maximize CGPA gain."]
  };
}

export async function saveAiReport({ studentId, reportType, inputDataRef, analysis, recommendations, provider, model, status, userId }) {
  try {
    return await AIReport.create({
      student: studentId,
      reportType,
      inputDataRef: String(inputDataRef || "").slice(0, 300),
      analysis: String(analysis || "").slice(0, 20000),
      recommendations: Array.isArray(recommendations) ? recommendations.slice(0, 20) : [],
      provider,
      model,
      status,
      generatedBy: userId && String(userId).match(/^[0-9a-fA-F]{24}$/) ? userId : null
    });
  } catch {
    return null;
  }
}
