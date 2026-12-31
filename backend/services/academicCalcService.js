import { AppError } from "../middleware/errorHandler.js";

// Configurable default 10-point university grading scale (override per subject/institution)
export const DEFAULT_GRADING_RULES = [
  { grade: "O", minPercentage: 90, gradePoints: 10 },
  { grade: "E", minPercentage: 80, gradePoints: 9 },
  { grade: "A", minPercentage: 70, gradePoints: 8 },
  { grade: "B", minPercentage: 60, gradePoints: 7 },
  { grade: "C", minPercentage: 50, gradePoints: 6 },
  { grade: "D", minPercentage: 40, gradePoints: 5 },
  { grade: "F", minPercentage: 0, gradePoints: 0 }
];

function round2(value) {
  return Math.round(value * 100) / 100;
}

export function normalizeGradingRules(rules) {
  const source = Array.isArray(rules) && rules.length > 0 ? rules : DEFAULT_GRADING_RULES;
  return [...source].sort((a, b) => b.minPercentage - a.minPercentage);
}

export function calculateGradeAndPoints(percentage, rules = DEFAULT_GRADING_RULES, resultStatus = "pass") {
  if (resultStatus === "absent") {
    return { grade: "AB", gradePoints: 0, resultStatus: "absent" };
  }
  if (resultStatus === "incomplete") {
    return { grade: "I", gradePoints: 0, resultStatus: "incomplete" };
  }
  const sorted = normalizeGradingRules(rules);
  const match = sorted.find((r) => percentage >= r.minPercentage) || sorted[sorted.length - 1];
  const isPass = match.gradePoints > 0;
  return {
    grade: match.grade,
    gradePoints: match.gradePoints,
    resultStatus: isPass ? "pass" : "fail"
  };
}

export function evaluateAcademicRecord({
  internalMarks = 0,
  externalMarks = 0,
  maxInternalMarks = 40,
  maxExternalMarks = 60,
  credits = 3,
  gradingRules = DEFAULT_GRADING_RULES,
  resultStatus = null
}) {
  const internal = Number(internalMarks);
  const external = Number(externalMarks);
  const maxInt = Number(maxInternalMarks);
  const maxExt = Number(maxExternalMarks);
  const cred = Number(credits);

  if (!Number.isFinite(maxInt) || maxInt < 0 || !Number.isFinite(maxExt) || maxExt < 0 || maxInt + maxExt <= 0) {
    throw new AppError("Invalid maximum marks configuration.", 400);
  }
  if (!Number.isFinite(cred) || cred <= 0 || cred > 20) {
    throw new AppError("Subject credits must be between 0.5 and 20.", 400);
  }

  if (resultStatus === "absent" || resultStatus === "incomplete") {
    return {
      internalMarks: 0,
      externalMarks: 0,
      maxInternalMarks: maxInt,
      maxExternalMarks: maxExt,
      totalMarks: 0,
      maxTotalMarks: maxInt + maxExt,
      percentage: 0,
      credits: cred,
      grade: resultStatus === "absent" ? "AB" : "I",
      gradePoints: 0,
      resultStatus
    };
  }

  if (!Number.isFinite(internal) || internal < 0 || internal > maxInt) {
    throw new AppError(`Internal marks must be between 0 and ${maxInt}.`, 400);
  }
  if (!Number.isFinite(external) || external < 0 || external > maxExt) {
    throw new AppError(`External marks must be between 0 and ${maxExt}.`, 400);
  }

  const totalMarks = round2(internal + external);
  const maxTotalMarks = round2(maxInt + maxExt);
  const percentage = round2((totalMarks / maxTotalMarks) * 100);
  const gradeInfo = calculateGradeAndPoints(percentage, gradingRules);

  return {
    internalMarks: round2(internal),
    externalMarks: round2(external),
    maxInternalMarks: maxInt,
    maxExternalMarks: maxExt,
    totalMarks,
    maxTotalMarks,
    percentage,
    credits: cred,
    ...gradeInfo
  };
}

/**
 * Credit-weighted SGPA = Sum(credits * gradePoints) / Sum(credits)
 * Excludes incomplete records; absent/failed records count as 0 gradePoints with credits included.
 */
export function calculateWeightedSGPA(records = []) {
  let weightedPoints = 0;
  let totalCredits = 0;
  let earnedCredits = 0;

  for (const r of records) {
    if (!r || r.resultStatus === "incomplete") continue;
    const credits = Number(r.credits);
    const gp = Number(r.gradePoints);
    if (!Number.isFinite(credits) || credits <= 0 || !Number.isFinite(gp)) continue;
    weightedPoints += credits * gp;
    totalCredits += credits;
    if (r.resultStatus === "pass" && gp > 0) {
      earnedCredits += credits;
    }
  }

  if (totalCredits === 0) {
    return { sgpa: null, totalCredits: 0, earnedCredits: 0 };
  }

  return {
    sgpa: round2(weightedPoints / totalCredits),
    totalCredits: round2(totalCredits),
    earnedCredits: round2(earnedCredits)
  };
}

/**
 * Credit-weighted CGPA computed across all valid subject academic records.
 */
export function calculateStudentPerformance(records = []) {
  const bySemester = new Map();
  for (const r of records) {
    const semKey = Number(r.semesterNumber);
    if (!Number.isFinite(semKey)) continue;
    if (!bySemester.has(semKey)) bySemester.set(semKey, []);
    bySemester.get(semKey).push(r);
  }

  const semesters = [];
  const sortedSemNums = [...bySemester.keys()].sort((a, b) => a - b);

  for (const semNum of sortedSemNums) {
    const semRecords = bySemester.get(semNum);
    const { sgpa, totalCredits, earnedCredits } = calculateWeightedSGPA(semRecords);
    const passed = semRecords.filter((r) => r.resultStatus === "pass").length;
    const failed = semRecords.filter((r) => r.resultStatus === "fail").length;
    const absent = semRecords.filter((r) => r.resultStatus === "absent").length;
    semesters.push({
      semesterNumber: semNum,
      sgpa,
      totalCredits,
      earnedCredits,
      subjectCount: semRecords.length,
      passed,
      failed,
      absent
    });
  }

  const overall = calculateWeightedSGPA(records);

  // Compute semester-to-semester improvement percentage using latest two valid SGPAs
  const validSems = semesters.filter((s) => s.sgpa !== null);
  let improvementPercentage = null;
  let trend = "insufficient_data";
  if (validSems.length >= 2) {
    const prev = validSems[validSems.length - 2].sgpa;
    const latest = validSems[validSems.length - 1].sgpa;
    if (prev > 0) {
      improvementPercentage = round2(((latest - prev) / prev) * 100);
      trend = improvementPercentage > 1 ? "improving" : improvementPercentage < -1 ? "declining" : "stable";
    }
  }

  return {
    cgpa: overall.sgpa,
    totalCredits: overall.totalCredits,
    earnedCredits: overall.earnedCredits,
    semesters,
    improvementPercentage,
    trend,
    weakSubjects: records
      .filter((r) => r.resultStatus === "fail" || (r.resultStatus === "pass" && r.percentage < 50))
      .map((r) => ({
        subjectName: r.subjectName,
        subjectCode: r.subjectCode,
        semesterNumber: r.semesterNumber,
        percentage: r.percentage,
        grade: r.grade,
        resultStatus: r.resultStatus
      }))
  };
}
