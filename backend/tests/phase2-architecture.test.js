import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test_secret_key_for_evalx_phase2_verification_12345";
process.env.ADMIN_EMAIL = "superadmin@test.evalx.in";
process.env.ADMIN_PASSWORD_HASH = await bcrypt.hash("SuperAdmin!2026", 10);
process.env.ALLOWED_ORIGINS = "http://localhost:5173";
process.env.ALLOW_SEED = "false";

const { default: app } = await import("../server.js");
const { evaluateAcademicRecord, calculateWeightedSGPA, calculateStudentPerformance } = await import("../services/academicCalcService.js");

const TEST_MONGO_URI = "mongodb://127.0.0.1:27017/evalx_phase2_test";
await mongoose.connect(TEST_MONGO_URI, { serverSelectionTimeoutMS: 5000 });
await mongoose.connection.dropDatabase();

const server = http.createServer(app);
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const BASE = `http://127.0.0.1:${port}`;

async function req(method, path, { body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, json };
}

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

try {
  // 1. Unit tests for credit-weighted academic calculation engine
  await test("AcademicCalcService computes credit-weighted SGPA accurately", async () => {
    const r1 = evaluateAcademicRecord({ internalMarks: 36, externalMarks: 54, credits: 4 }); // 90% -> O (10)
    const r2 = evaluateAcademicRecord({ internalMarks: 24, externalMarks: 36, credits: 2 }); // 60% -> B (7)
    const r3 = evaluateAcademicRecord({ internalMarks: 10, externalMarks: 10, credits: 3, resultStatus: "incomplete" });
    assert.equal(r1.grade, "O");
    assert.equal(r1.gradePoints, 10);
    assert.equal(r2.grade, "B");
    assert.equal(r2.gradePoints, 7);
    assert.equal(r3.grade, "I");
    // Weighted = (4*10 + 2*7) / (4+2) = 54 / 6 = 9.00 (incomplete excluded!)
    const sgpa = calculateWeightedSGPA([r1, r2, r3]);
    assert.equal(sgpa.sgpa, 9);
    assert.equal(sgpa.totalCredits, 6);
  });

  await test("AcademicCalcService rejects marks exceeding max bounds", async () => {
    assert.throws(() => evaluateAcademicRecord({ internalMarks: 50, maxInternalMarks: 40, externalMarks: 40, maxExternalMarks: 60 }));
  });

  // 2. Unified Auth
  await test("Public registration blocks admin role escalation", async () => {
    const res = await req("POST", "/api/auth/register", {
      body: { name: "Hacker", email: "hack@test.in", password: "StrongPassword123", role: "super_admin" }
    });
    assert.equal(res.status, 403);
  });

  let studentToken, studentRefresh, studentId;
  await test("Student unified registration, /me, and refresh token rotation work", async () => {
    const reg = await req("POST", "/api/auth/register", {
      body: {
        name: "Aarav Verma",
        email: "aarav@student.edu",
        password: "StudentPass!2026",
        role: "student",
        regNo: "230120501",
        branch: "CSE",
        group: "4"
      }
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.json.token);
    assert.ok(reg.json.refreshToken);
    assert.equal(reg.json.user.password, undefined);
    studentToken = reg.json.token;
    studentRefresh = reg.json.refreshToken;
    studentId = reg.json.profile._id;

    const me = await req("GET", "/api/auth/me", { token: studentToken });
    assert.equal(me.status, 200);
    assert.equal(me.json.user.email, "aarav@student.edu");

    const ref = await req("POST", "/api/auth/refresh", { body: { refreshToken: studentRefresh } });
    assert.equal(ref.status, 200);
    assert.ok(ref.json.token);
    studentToken = ref.json.token;
    studentRefresh = ref.json.refreshToken;
  });

  let teacherToken, teacherId;
  await test("Teacher registers pending, admin logs in & approves", async () => {
    const tReg = await req("POST", "/api/auth/register", {
      body: {
        name: "Dr. Meera Das",
        email: "meera@faculty.edu",
        password: "TeacherPass!2026",
        role: "teacher",
        branch: "CSE",
        group: "4"
      }
    });
    assert.equal(tReg.status, 201);
    assert.equal(tReg.json.profile.status, "pending");
    teacherId = tReg.json.profile._id;

    const adminLogin = await req("POST", "/api/admin/login", {
      body: { email: "superadmin@test.evalx.in", password: "SuperAdmin!2026" }
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.json.token;

    const approve = await req("PUT", "/api/admin/teachers/meera@faculty.edu/approve", { token: adminToken });
    assert.equal(approve.status, 200);
    assert.equal(approve.json.status, "approved");

    const tLogin = await req("POST", "/api/auth/login", {
      body: { email: "meera@faculty.edu", password: "TeacherPass!2026" }
    });
    assert.equal(tLogin.status, 200);
    teacherToken = tLogin.json.token;

    // Store admin token for later tests
    globalThis.__adminToken = adminToken;
  });

  const adminToken = globalThis.__adminToken;

  // 3. Departments & Subjects
  let deptId, subjectId;
  await test("Admin creates department and subject", async () => {
    const dept = await req("POST", "/api/admin/departments", {
      token: adminToken,
      body: { name: "Computer Science & Engineering", code: "CSE", description: "Core CS department" }
    });
    assert.equal(dept.status, 201);
    deptId = dept.json._id;

    const subj = await req("POST", "/api/subjects", {
      token: adminToken,
      body: { name: "Data Structures", code: "CS301", credits: 4, semester: 3, departmentId: deptId, teacherId }
    });
    assert.equal(subj.status, 201);
    subjectId = subj.json._id;
  });

  await test("Cannot delete department referenced by a subject (409)", async () => {
    const del = await req("DELETE", `/api/admin/departments/${deptId}`, { token: adminToken });
    assert.equal(del.status, 409);
  });

  // 4. Student Profile & Academic Records
  await test("Student updates profile and adds credit-weighted academic records", async () => {
    const upd = await req("PUT", "/api/students/profile", {
      token: studentToken,
      body: { phone: "9876543210", skills: ["React", "Node.js", "MongoDB"], currentSemester: 3 }
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.json.skills.length, 3);

    const r1 = await req("POST", "/api/students/academic-records", {
      token: studentToken,
      body: { subjectId, semesterNumber: 3, academicYear: "2025-26", internalMarks: 34, externalMarks: 52 } // 86% -> E (9), 4 cr
    });
    assert.equal(r1.status, 201);
    assert.equal(r1.json.record.gradePoints, 9);

    const r2 = await req("POST", "/api/students/academic-records", {
      token: studentToken,
      body: { subjectName: "Discrete Math", subjectCode: "MA301", credits: 2, semesterNumber: 3, academicYear: "2025-26", internalMarks: 12, externalMarks: 18 } // 30% -> F (0), 2 cr
    });
    assert.equal(r2.status, 201);
    assert.equal(r2.json.record.resultStatus, "fail");
    // Weighted CGPA = (4*9 + 2*0) / 6 = 6.00
    assert.equal(r2.json.performance.cgpa, 6);
  });

  // 5. Attendance
  await test("Teacher marks attendance and student gets shortage alert (<75%)", async () => {
    await req("POST", "/api/attendance", {
      token: teacherToken,
      body: { studentId, subjectId, date: "2026-10-01", status: "present" }
    });
    await req("POST", "/api/attendance", {
      token: teacherToken,
      body: { studentId, subjectId, date: "2026-10-02", status: "absent" }
    });
    await req("POST", "/api/attendance", {
      token: teacherToken,
      body: { studentId, subjectId, date: "2026-10-03", status: "absent" }
    });

    const att = await req("GET", "/api/students/attendance", { token: studentToken });
    assert.equal(att.status, 200);
    assert.equal(att.json.summary.total, 3);
    assert.equal(att.json.summary.present, 1);
    assert.equal(att.json.summary.shortage, true);
  });

  // 6. Assignments & Submissions
  await test("Assignment creation, student submission, and teacher evaluation work", async () => {
    const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const aRes = await req("POST", "/api/assignments", {
      token: teacherToken,
      body: { title: "Tree Traversal Lab", subjectId, deadline: future, maxMarks: 50, branch: "CSE", group: "4" }
    });
    assert.equal(aRes.status, 201);
    const assignId = aRes.json._id;

    const sRes = await req("POST", `/api/assignments/${assignId}/submit`, {
      token: studentToken,
      body: { content: "Implemented inorder, preorder, and postorder traversal." }
    });
    assert.equal(sRes.status, 201);
    const subId = sRes.json._id;

    const evalRes = await req("PUT", `/api/submissions/${subId}/evaluate`, {
      token: teacherToken,
      body: { marks: 46, feedback: "Clean implementation!" }
    });
    assert.equal(evalRes.status, 200);
    assert.equal(evalRes.json.marks, 46);
    assert.equal(evalRes.json.evaluationStatus, "evaluated");
  });

  // 7. Examinations & Auto MCQ Evaluation
  await test("Exam hides correctAnswer from students and auto-grades MCQs", async () => {
    const qRes = await req("POST", "/api/questions", {
      token: teacherToken,
      body: {
        text: "Time complexity of binary search?",
        type: "mcq",
        options: ["O(1)", "O(log n)", "O(n)", "O(n log n)"],
        correctAnswer: "O(log n)",
        marks: 10,
        subjectId
      }
    });
    assert.equal(qRes.status, 201);
    const qId = qRes.json._id;

    const eRes = await req("POST", "/api/exams", {
      token: teacherToken,
      body: {
        title: "DSA Quiz 1",
        subjectId,
        durationMinutes: 20,
        totalMarks: 10,
        questions: [qId],
        startDate: new Date().toISOString(),
        endDate: new Date(Date.now() + 86400000).toISOString()
      }
    });
    assert.equal(eRes.status, 201);
    const examId = eRes.json._id;

    const view = await req("GET", `/api/exams/${examId}`, { token: studentToken });
    assert.equal(view.status, 200);
    assert.equal(view.json.questions[0].correctAnswer, undefined);

    const start = await req("POST", `/api/exams/${examId}/start`, { token: studentToken });
    assert.equal(start.status, 201);

    const sub = await req("POST", `/api/exams/${examId}/submit`, {
      token: studentToken,
      body: { answers: [{ questionId: qId, answer: "O(log n)" }] }
    });
    assert.equal(sub.status, 200);
    assert.equal(sub.json.score, 10);
    assert.equal(sub.json.percentage, 100);
    assert.equal(sub.json.evaluationStatus, "evaluated");
  });

  // 8. Study Plans
  await test("Study plan CRUD works for authenticated student", async () => {
    const c = await req("POST", "/api/study-plans", {
      token: studentToken,
      body: { title: "Mid-Sem Plan", subjects: ["Data Structures"], weeklyGoals: ["Finish trees & graphs"] }
    });
    assert.equal(c.status, 201);
    const planId = c.json._id;

    const list = await req("GET", "/api/study-plans", { token: studentToken });
    assert.equal(list.status, 200);
    assert.equal(list.json.length, 1);

    const u = await req("PUT", `/api/study-plans/${planId}`, { token: studentToken, body: { status: "completed" } });
    assert.equal(u.status, 200);
    assert.equal(u.json.status, "completed");

    const d = await req("DELETE", `/api/study-plans/${planId}`, { token: studentToken });
    assert.equal(d.status, 200);
  });

  // 9. At-Risk Student Detection
  await test("At-risk analysis classifies student using real stored failure + attendance shortage", async () => {
    const res = await req("GET", "/api/teachers/at-risk-students", { token: teacherToken });
    assert.equal(res.status, 200);
    assert.equal(res.json.totalEvaluated, 1);
    const assessment = res.json.atRiskStudents[0];
    assert.ok(assessment);
    assert.equal(assessment.riskCategory, "medium");
    assert.ok(assessment.reasons.some((r) => r.includes("Attendance shortage")));
    assert.ok(assessment.reasons.some((r) => r.includes("failed subject")));
  });

  // 10. Search, Pagination, Admin Dashboard, Audit Logs
  await test("Teacher search/pagination and Admin dashboard + audit logs work", async () => {
    const search = await req("GET", "/api/teachers/students?search=Aarav&page=1&limit=10", { token: teacherToken });
    assert.equal(search.status, 200);
    assert.equal(search.json.data.length, 1);
    assert.equal(search.json.pagination.total, 1);

    const dash = await req("GET", "/api/admin/dashboard", { token: adminToken });
    assert.equal(dash.status, 200);
    assert.equal(dash.json.stats.totalStudents, 1);
    assert.equal(dash.json.stats.departmentsCount, 1);
    assert.equal(dash.json.stats.subjectsCount, 1);
    assert.ok(dash.json.recentAuditLogs.length > 0);
  });

  console.log(`\nALL ${passed} PHASE 2 ARCHITECTURE TESTS PASSED.`);
} finally {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  server.close();
}
