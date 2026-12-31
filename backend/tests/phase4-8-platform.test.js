import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test_secret_key_for_evalx_phase4_8_verification_12345";
process.env.ADMIN_EMAIL = "superadmin@test.evalx.in";
process.env.ADMIN_PASSWORD_HASH = await bcrypt.hash("SuperAdmin!2026", 10);
process.env.NVIDIA_API_KEY = "";

const { default: app } = await import("../server.js");
const { predictAcademicPerformance } = await import("../services/aiEngineService.js");

const TEST_MONGO_URI = "mongodb://127.0.0.1:27017/evalx_platform_test";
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
  return { status: res.status, json, text, headers: res.headers };
}

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

try {
  // Register admin, teacher, student
  const adminRes = await req("POST", "/api/admin/login", { body: { email: "superadmin@test.evalx.in", password: "SuperAdmin!2026" } });
  const adminToken = adminRes.json.token;

  const tReg = await req("POST", "/api/auth/register", {
    body: { name: "Prof. Rao", email: "rao@faculty.edu", password: "Password!2026", role: "teacher", branch: "CSE", group: "4" }
  });
  await req("PUT", `/api/admin/teachers/rao@faculty.edu/approve`, { token: adminToken });
  const tLogin = await req("POST", "/api/auth/login", { body: { email: "rao@faculty.edu", password: "Password!2026" } });
  const teacherToken = tLogin.json.token;

  const sReg = await req("POST", "/api/auth/register", {
    body: { name: "Neha Gupta", email: "neha@student.edu", password: "Password!2026", role: "student", regNo: "230120801", branch: "CSE", group: "4" }
  });
  const studentToken = sReg.json.token;

  await test("Performance predictor refuses forecast with <2 semesters", async () => {
    const res = predictAcademicPerformance([{ semesterNumber: 1, sgpa: 7.5 }]);
    assert.equal(res.status, "insufficient_data");
    assert.equal(res.predictedSgpa, null);
  });

  await test("Performance predictor computes explainable linear forecast with range", async () => {
    const res = predictAcademicPerformance([
      { semesterNumber: 1, sgpa: 7.0 },
      { semesterNumber: 2, sgpa: 7.5 },
      { semesterNumber: 3, sgpa: 8.0 }
    ]);
    assert.equal(res.status, "forecast_ready");
    assert.equal(res.trendDirection, "upward");
    assert.ok(res.predictedSgpa >= 8.0 && res.predictedSgpa <= 10.0);
    assert.ok(res.range.low <= res.predictedSgpa && res.range.high >= res.predictedSgpa);
  });

  await test("AI Advisor falls back honestly when NVIDIA_API_KEY is unset and persists AIReport", async () => {
    const res = await req("POST", "/api/ai/advisor", { token: studentToken });
    assert.equal(res.status, 200);
    assert.equal(res.json.liveAi, false);
    assert.equal(res.json.provider, "local-engine");
    assert.ok(res.json.reportId);

    const reports = await req("GET", "/api/ai/reports", { token: studentToken });
    assert.equal(reports.status, 200);
    assert.equal(reports.json.length, 1);
  });

  await test("AI Doubt Solver & Notes return honest 503 when key missing", async () => {
    const d = await req("POST", "/api/ai/doubt-solver", { token: studentToken, body: { question: "What is B+ tree?" } });
    assert.equal(d.status, 503);
    const n = await req("POST", "/api/ai/notes", { token: studentToken, body: { subject: "DBMS", topic: "Normalization" } });
    assert.equal(n.status, 503);
  });

  await test("Admin AI usage stats aggregate reports accurately", async () => {
    const stats = await req("GET", "/api/ai/usage-stats", { token: adminToken });
    assert.equal(stats.status, 200);
    assert.equal(stats.json.totalReports, 1);
    assert.equal(stats.json.fallbackReports, 1);
  });

  await test("Institution config read/update and analytics work", async () => {
    const cfg = await req("PUT", "/api/admin/config", {
      token: adminToken,
      body: { minAttendancePercentage: 80, academicYear: "2026-27" }
    });
    assert.equal(cfg.status, 200);
    assert.equal(cfg.json.minAttendancePercentage, 80);

    const analytics = await req("GET", "/api/admin/analytics", { token: adminToken });
    assert.equal(analytics.status, 200);
    assert.ok(Array.isArray(analytics.json.byBranch));
  });

  await test("Announcements, Learning Resources, and Placement Drives work end-to-end", async () => {
    const ann = await req("POST", "/api/announcements", {
      token: teacherToken,
      body: { title: "Mid-Sem Schedule", body: "Exams begin next Monday.", targetRole: "student" }
    });
    assert.equal(ann.status, 201);
    const listAnn = await req("GET", "/api/announcements", { token: studentToken });
    assert.equal(listAnn.status, 200);
    assert.equal(listAnn.json.length, 1);

    const resItem = await req("POST", "/api/resources", {
      token: teacherToken,
      body: { title: "DSA Cheat Sheet", type: "notes", subjectName: "Data Structures" }
    });
    assert.equal(resItem.status, 201);
    const listRes = await req("GET", "/api/resources", { token: studentToken });
    assert.equal(listRes.json.length, 1);

    const drive = await req("POST", "/api/placements", {
      token: adminToken,
      body: { companyName: "Acme Corp", roleTitle: "SDE Intern", deadline: new Date(Date.now() + 864000000).toISOString(), minCgpa: 6.0 }
    });
    assert.equal(drive.status, 201);

    const apply = await req("POST", `/api/placements/${drive.json._id}/apply`, { token: studentToken });
    assert.equal(apply.status, 201);
    const dup = await req("POST", `/api/placements/${drive.json._id}/apply`, { token: studentToken });
    assert.equal(dup.status, 409);
  });

  await test("Authorized CSV export works for teachers and blocks students (403)", async () => {
    const denied = await req("GET", "/api/reports/export/students.csv", { token: studentToken });
    assert.equal(denied.status, 403);

    const csv = await req("GET", "/api/reports/export/students.csv", { token: teacherToken });
    assert.equal(csv.status, 200);
    assert.ok(csv.text.includes("RegNo,Name,Branch,Group,CGPA"));
    assert.ok(csv.text.includes("Neha Gupta"));
  });

  console.log(`\nALL ${passed} PHASE 4-8 PLATFORM TESTS PASSED.`);
} finally {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  server.close();
}
