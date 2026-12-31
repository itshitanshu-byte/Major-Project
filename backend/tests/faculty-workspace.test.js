import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test_secret_key_for_evalx_faculty_workspace_12345";
process.env.ADMIN_EMAIL = "superadmin@test.evalx.in";
process.env.ADMIN_PASSWORD_HASH = await bcrypt.hash("SuperAdmin!2026", 10);
process.env.NVIDIA_API_KEY = "";

const { default: app } = await import("../server.js");

const TEST_MONGO_URI = "mongodb://127.0.0.1:27017/evalx_faculty_test";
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
  const adminRes = await req("POST", "/api/admin/login", { body: { email: "superadmin@test.evalx.in", password: "SuperAdmin!2026" } });
  const adminToken = adminRes.json.token;

  await req("POST", "/api/auth/register", {
    body: { name: "Dr. Sen", email: "sen@faculty.edu", password: "Password!2026", role: "teacher", branch: "CSE", group: "4" }
  });
  await req("PUT", "/api/admin/teachers/sen@faculty.edu/approve", { token: adminToken });
  const tLogin = await req("POST", "/api/auth/login", { body: { email: "sen@faculty.edu", password: "Password!2026" } });
  const teacherToken = tLogin.json.token;

  const s1 = await req("POST", "/api/auth/register", {
    body: { name: "Maya Das", email: "maya@student.edu", password: "Password!2026", role: "student", regNo: "230120951", branch: "CSE", group: "4" }
  });
  const studentToken = s1.json.token;
  const studentId = s1.json.profile._id;

  const sOther = await req("POST", "/api/auth/register", {
    body: { name: "Other Branch", email: "other@student.edu", password: "Password!2026", role: "student", regNo: "230120952", branch: "CE", group: "9" }
  });
  const otherStudentId = sOther.json.profile._id;

  await test("Lesson Planner CRUD & completion status", async () => {
    const c = await req("POST", "/api/faculty/lessons", {
      token: teacherToken,
      body: { subjectName: "DBMS", title: "Normalization 1NF-3NF", unit: "Unit 2", scheduledDate: "2026-11-10", objectives: ["Understand anomalies"] }
    });
    assert.equal(c.status, 201);
    const u = await req("PUT", `/api/faculty/lessons/${c.json._id}`, { token: teacherToken, body: { status: "completed" } });
    assert.equal(u.status, 200);
    assert.equal(u.json.status, "completed");
  });

  await test("Syllabus tracks topic completion percentage", async () => {
    const s = await req("POST", "/api/faculty/syllabus", {
      token: teacherToken,
      body: { subjectName: "DBMS", subjectCode: "CS401", topics: [{ unit: "U1", title: "ER Diagrams" }, { unit: "U1", title: "Relational Algebra" }] }
    });
    assert.equal(s.status, 201);
    assert.equal(s.json.completionPercentage, 0);
    const topicId = s.json.topics[0]._id;
    const t = await req("PUT", `/api/faculty/syllabus/${s.json._id}/topics/${topicId}`, { token: teacherToken, body: { completed: true } });
    assert.equal(t.status, 200);
    assert.equal(t.json.completionPercentage, 50);
  });

  await test("Digital Gradebook enforces cohort isolation (403 for other branch)", async () => {
    const denied = await req("POST", "/api/faculty/gradebook", {
      token: teacherToken,
      body: { studentId: otherStudentId, subjectName: "DBMS", semesterNumber: 4, internalMarks: 30, externalMarks: 40 }
    });
    assert.equal(denied.status, 403);

    const ok = await req("POST", "/api/faculty/gradebook", {
      token: teacherToken,
      body: { studentId, subjectName: "DBMS", semesterNumber: 4, internalMarks: 34, externalMarks: 50, credits: 4 }
    });
    assert.equal(ok.status, 201);
    assert.equal(ok.json.record.totalMarks, 84);
  });

  await test("Timetable detects overlapping schedule conflicts (409)", async () => {
    const a = await req("POST", "/api/faculty/timetable", {
      token: teacherToken,
      body: { dayOfWeek: "Monday", startTime: "09:00", endTime: "10:00", subjectName: "DBMS", room: "LH-1" }
    });
    assert.equal(a.status, 201);
    const conflict = await req("POST", "/api/faculty/timetable", {
      token: teacherToken,
      body: { dayOfWeek: "Monday", startTime: "09:30", endTime: "10:30", subjectName: "OS", room: "LH-2" }
    });
    assert.equal(conflict.status, 409);
  });

  await test("Question Paper Generator creates draft & saves to Question Bank only on teacher approval", async () => {
    const gen = await req("POST", "/api/faculty/question-papers/generate", {
      token: teacherToken,
      body: { title: "DBMS Mid-Sem", subjectName: "DBMS", topic: "SQL Joins", mcqCount: 2, descriptiveCount: 1 }
    });
    assert.equal(gen.status, 201);
    assert.equal(gen.json.paper.status, "draft");

    const appRes = await req("PUT", `/api/faculty/question-papers/${gen.json.paper._id}/approve`, {
      token: teacherToken,
      body: { saveToBank: true }
    });
    assert.equal(appRes.status, 200);
    assert.equal(appRes.json.paper.status, "saved_to_bank");
    assert.equal(appRes.json.savedToQuestionBank, 3);
  });

  await test("Answer Evaluator never auto-publishes before teacher approval", async () => {
    const ev = await req("POST", "/api/faculty/answer-evaluations", {
      token: teacherToken,
      body: { subjectName: "DBMS", studentRegNo: "230120951", questionText: "Explain ACID.", referenceAnswer: "Atomicity, Consistency, Isolation, Durability.", studentAnswer: "Properties of transactions.", maxMarks: 10 }
    });
    assert.equal(ev.status, 201);
    assert.equal(ev.json.evaluation.status, "pending_approval");
    assert.equal(ev.json.evaluation.finalMarks, null);

    const appRes = await req("PUT", `/api/faculty/answer-evaluations/${ev.json.evaluation._id}/approve`, {
      token: teacherToken,
      body: { finalMarks: 6, teacherFeedback: "Mention all 4 properties." }
    });
    assert.equal(appRes.status, 200);
    assert.equal(appRes.json.status, "approved");
    assert.equal(appRes.json.finalMarks, 6);
  });

  await test("AI Lecture Assistant returns honest 503 when key missing; Class Analyzer returns real metrics", async () => {
    const lec = await req("POST", "/api/faculty/ai/lecture-assistant", {
      token: teacherToken,
      body: { subjectName: "DBMS", topic: "Indexing" }
    });
    assert.equal(lec.status, 503);

    const cls = await req("GET", "/api/faculty/ai/class-analyzer", { token: teacherToken });
    assert.equal(cls.status, 200);
    assert.equal(cls.json.totalStudents, 1);
  });

  await test("Doubt submission, teacher reply, notification, forum & counselling work", async () => {
    const d = await req("POST", "/api/faculty/doubts", {
      token: studentToken,
      body: { subjectName: "DBMS", topic: "BCNF", question: "Difference between 3NF and BCNF?" }
    });
    assert.equal(d.status, 201);

    const r = await req("PUT", `/api/faculty/doubts/${d.json._id}/respond`, {
      token: teacherToken,
      body: { answer: "In BCNF, every determinant must be a candidate key." }
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.status, "resolved");

    const notifs = await req("GET", "/api/notifications", { token: studentToken });
    assert.ok(notifs.json.unreadCount >= 1);

    const post = await req("POST", "/api/faculty/forum", {
      token: teacherToken,
      body: { subjectName: "DBMS", title: "Lab Guidelines", body: "Submit SQL scripts before Friday." }
    });
    assert.equal(post.status, 201);

    const counselDenied = await req("POST", "/api/faculty/counselling", {
      token: teacherToken,
      body: { studentId: otherStudentId, summary: "Unauthorized attempt" }
    });
    assert.equal(counselDenied.status, 403);

    const counselOk = await req("POST", "/api/faculty/counselling", {
      token: teacherToken,
      body: { studentId, recordType: "counselling", summary: "Reviewed study plan." }
    });
    assert.equal(counselOk.status, 201);
  });

  await test("Faculty Profile, Workload, Leave request & Admin review, and Reports Summary work", async () => {
    const prof = await req("PUT", "/api/faculty/profile", {
      token: teacherToken,
      body: { designation: "Associate Professor", qualifications: "Ph.D. CSE", experienceYears: 8, researchInterests: ["AI", "DBMS"] }
    });
    assert.equal(prof.status, 200);
    assert.equal(prof.json.experienceYears, 8);

    const wl = await req("GET", "/api/faculty/workload", { token: teacherToken });
    assert.equal(wl.status, 200);
    assert.equal(wl.json.weeklyTeachingHours, 1);

    const lv = await req("POST", "/api/faculty/leaves", {
      token: teacherToken,
      body: { leaveType: "academic", startDate: "2026-12-01", endDate: "2026-12-02", reason: "IEEE Conference" }
    });
    assert.equal(lv.status, 201);
    assert.equal(lv.json.status, "pending");

    const rev = await req("PUT", `/api/admin/leaves/${lv.json._id}/review`, {
      token: adminToken,
      body: { status: "approved", reviewNote: "Approved for conference." }
    });
    assert.equal(rev.status, 200);
    assert.equal(rev.json.status, "approved");

    const rep = await req("GET", "/api/faculty/reports/summary", { token: teacherToken });
    assert.equal(rep.status, 200);
    assert.equal(rep.json.syllabusCompletionPercentage, 50);
  });

  console.log(`\nALL ${passed} FACULTY WORKSPACE TESTS PASSED.`);
} finally {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  server.close();
}
