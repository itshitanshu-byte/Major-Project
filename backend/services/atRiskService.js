import AcademicRecord from "../models/AcademicRecord.js";
import Attendance from "../models/Attendance.js";
import QuizAttempt from "../models/QuizAttempt.js";
import { calculateStudentPerformance } from "./academicCalcService.js";

export const DEFAULT_RISK_THRESHOLDS = {
  lowSubjectPercentage: 50,
  minAttendancePercentage: 75,
  poorQuizPercentage: 50,
  decliningSgpaDrop: 0.5,
  repeatedFailuresCount: 2
};

/**
 * Evaluates a single student's risk using ONLY real stored records.
 * Never fabricates missing attendance, marks, or quiz results.
 */
export async function analyzeStudentRisk(student, thresholds = DEFAULT_RISK_THRESHOLDS) {
  const [records, attendanceDocs, quizAttempts] = await Promise.all([
    AcademicRecord.find({ student: student._id }).sort({ semesterNumber: 1 }),
    Attendance.find({ student: student._id }),
    QuizAttempt.find({ student: student._id, evaluationStatus: "evaluated" })
  ]);

  const indicators = {
    academicRecordsCount: records.length,
    attendanceRecordsCount: attendanceDocs.length,
    quizAttemptsCount: quizAttempts.length,
    cgpa: null,
    attendancePercentage: null,
    averageQuizPercentage: null,
    failedSubjectsCount: 0,
    lowScoreSubjectsCount: 0,
    sgpaDelta: null
  };

  const reasons = [];
  const interventions = [];
  let score = 0;

  // 1. Academic records analysis
  if (records.length > 0) {
    const perf = calculateStudentPerformance(records);
    indicators.cgpa = perf.cgpa;
    indicators.failedSubjectsCount = records.filter((r) => r.resultStatus === "fail").length;
    indicators.lowScoreSubjectsCount = records.filter(
      (r) => r.resultStatus === "pass" && r.percentage < thresholds.lowSubjectPercentage
    ).length;

    if (indicators.failedSubjectsCount >= thresholds.repeatedFailuresCount) {
      score += 3;
      reasons.push(`Repeated failures detected (${indicators.failedSubjectsCount} failed subjects).`);
      interventions.push("Schedule mandatory remedial mentoring and subject backlog recovery plan.");
    } else if (indicators.failedSubjectsCount === 1) {
      score += 1;
      reasons.push("1 failed subject requires backlog clearance.");
      interventions.push("Assign targeted revision exercises for the failed subject.");
    }

    if (indicators.lowScoreSubjectsCount >= 2) {
      score += 2;
      reasons.push(`${indicators.lowScoreSubjectsCount} subjects scored below ${thresholds.lowSubjectPercentage}%.`);
      interventions.push("Review weak subject fundamentals during weekly office hours.");
    }

    const validSems = perf.semesters.filter((s) => s.sgpa !== null);
    if (validSems.length >= 2) {
      const delta = Math.round((validSems[validSems.length - 1].sgpa - validSems[validSems.length - 2].sgpa) * 100) / 100;
      indicators.sgpaDelta = delta;
      if (delta <= -thresholds.decliningSgpaDrop) {
        score += 2;
        reasons.push(`Declining semester performance (SGPA dropped by ${Math.abs(delta).toFixed(2)} points).`);
        interventions.push("Conduct one-on-one diagnostic check to identify recent learning blockers.");
      }
    }
  } else if (student.weakSubjects && student.weakSubjects.length > 0) {
    // Fallback to legacy Student.weakSubjects if structured AcademicRecord entries aren't created yet
    indicators.cgpa = student.cgpa;
    indicators.lowScoreSubjectsCount = student.weakSubjects.length;
    if (student.weakSubjects.length >= 2) {
      score += 2;
      reasons.push(`${student.weakSubjects.length} weak subjects flagged in student profile (< 50%).`);
      interventions.push("Enroll student in targeted topic remediation and guided practice.");
    } else {
      score += 1;
      reasons.push(`1 weak subject flagged in student profile (${student.weakSubjects[0].name}).`);
      interventions.push("Monitor progress on the flagged subject.");
    }
  }

  // 2. Attendance analysis (only when real attendance records exist)
  if (attendanceDocs.length > 0) {
    const presentCount = attendanceDocs.filter((a) => a.status === "present" || a.status === "late" || a.status === "excused").length;
    const pct = Math.round((presentCount / attendanceDocs.length) * 10000) / 100;
    indicators.attendancePercentage = pct;
    if (pct < thresholds.minAttendancePercentage) {
      score += pct < 60 ? 3 : 2;
      reasons.push(`Attendance shortage (${pct}% vs required ${thresholds.minAttendancePercentage}%).`);
      interventions.push("Issue attendance alert and contact student/mentor regarding missed classes.");
    }
  }

  // 3. Quiz performance analysis (only when real evaluated quiz attempts exist)
  if (quizAttempts.length > 0) {
    const avgQuiz =
      quizAttempts.reduce((sum, q) => sum + Number(q.percentage || 0), 0) / quizAttempts.length;
    indicators.averageQuizPercentage = Math.round(avgQuiz * 100) / 100;
    if (avgQuiz < thresholds.poorQuizPercentage) {
      score += 2;
      reasons.push(`Low average quiz performance (${indicators.averageQuizPercentage}%).`);
      interventions.push("Assign shorter formative quizzes and conceptual video lectures.");
    }
  }

  let riskCategory = "low";
  if (records.length === 0 && (!student.weakSubjects || student.weakSubjects.length === 0) && attendanceDocs.length === 0 && quizAttempts.length === 0) {
    riskCategory = "insufficient_data";
  } else if (score >= 5) {
    riskCategory = "high";
  } else if (score >= 2) {
    riskCategory = "medium";
  }

  return {
    studentId: student._id,
    name: student.name,
    regNo: student.regNo,
    branch: student.branch,
    group: student.group,
    riskCategory,
    riskScore: score,
    reasons,
    indicators,
    recommendedInterventions: [...new Set(interventions)]
  };
}
