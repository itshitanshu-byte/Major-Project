import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import http from "node:http";

// Configure test env BEFORE importing app
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test_secret_key_for_evalx_phase1_verification_12345";
process.env.ADMIN_EMAIL = "admin@test.evalx.in";
process.env.ADMIN_PASSWORD_HASH = await bcrypt.hash("StrongAdminPass!99", 10);
process.env.ALLOWED_ORIGINS = "http://localhost:5173";
process.env.ALLOW_SEED = "false";
process.env.NVIDIA_API_KEY = "";

const { default: app } = await import("../server.js");
const { default: Teacher } = await import("../models/Teacher.js");
const { default: Student } = await import("../models/Student.js");

const TEST_MONGO_URI = process.env.MONGO_URI_TEST || "mongodb://127.0.0.1:27017/evalx_phase1_test";
await mongoose.connect(TEST_MONGO_URI, { serverSelectionTimeoutMS: 5000 });
await Teacher.deleteMany({});
await Student.deleteMany({});

const server = http.createServer(app);
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const BASE = `http://127.0.0.1:${port}`;

async function req(method, path, { body, token, headers = {} } = {}) {
  const h = { ...headers };
  if (body !== undefined) h["Content-Type"] = "application/json";
  if (token) h.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, headers: res.headers, json, text };
}

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

try {
  await test("Health endpoint works and exposes security headers", async () => {
    const res = await req("GET", "/health");
    assert.equal(res.status, 200);
    assert.equal(res.json.status, "ok");
    assert.equal(res.json.db, "connected");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-frame-options"), "DENY");
    assert.equal(res.headers.get("x-powered-by"), null);
  });

  await test("CORS rejects disallowed origin", async () => {
    const res = await req("GET", "/api/health", { headers: { Origin: "https://evil.example.com" } });
    assert.equal(res.status, 403);
  });

  await test("CORS allows configured origin", async () => {
    const res = await req("GET", "/api/health", { headers: { Origin: "http://localhost:5173" } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("access-control-allow-origin"), "http://localhost:5173");
  });

  await test("Unauthenticated access to protected routes is rejected (401)", async () => {
    assert.equal((await req("GET", "/api/students")).status, 401);
    assert.equal((await req("GET", "/api/admin/teachers")).status, 401);
    assert.equal((await req("PUT", "/api/admin/teachers/a@b.com/approve")).status, 401);
    assert.equal((await req("DELETE", "/api/admin/teachers/a@b.com")).status, 401);
    assert.equal((await req("POST", "/api/teachers/target", { body: { groupKey: "k", target: 20 } })).status, 401);
    assert.equal((await req("POST", "/api/seed")).status, 401);
    assert.equal((await req("POST", "/api/ai/chat", { body: { messages: [{ role: "user", content: "hi" }] } })).status, 401);
  });

  await test("Hardcoded old admin password is rejected", async () => {
    const res = await req("POST", "/api/admin/login", { body: { email: "admin@evalx.in", password: "admin123" } });
    assert.equal(res.status, 401);
  });

  let adminToken;
  await test("Admin login works with bcrypt env hash and returns JWT", async () => {
    const res = await req("POST", "/api/admin/login", { body: { email: "admin@test.evalx.in", password: "StrongAdminPass!99" } });
    assert.equal(res.status, 200);
    assert.equal(res.json.success, true);
    assert.ok(res.json.token);
    adminToken = res.json.token;
  });

  await test("Seed endpoint stays disabled even for admin when ALLOW_SEED=false", async () => {
    const res = await req("POST", "/api/seed", { token: adminToken });
    assert.equal(res.status, 403);
  });

  await test("Teacher signup validates weak password", async () => {
    const res = await req("POST", "/api/teachers/signup", {
      body: { name: "Prof Weak", email: "weak@test.edu", password: "123", college: "CGU", branch: "CSE", group: "4" }
    });
    assert.equal(res.status, 400);
  });

  let teacherToken;
  await test("Teacher signup hashes password with bcrypt and omits password from response", async () => {
    const res = await req("POST", "/api/teachers/signup", {
      body: { name: "Prof Test", email: "prof@test.edu", password: "StrongPassword123", college: "CGU", branch: "CSE", group: "4" }
    });
    assert.equal(res.status, 201);
    assert.equal(res.json.teacher.password, undefined);
    assert.equal(res.json.teacher.status, "pending");
    assert.ok(res.json.token);
    teacherToken = res.json.token;

    const dbTeacher = await Teacher.findOne({ email: "prof@test.edu" }).select("+password");
    assert.notEqual(dbTeacher.password, "StrongPassword123");
    assert.ok(dbTeacher.password.startsWith("$2"));
  });

  await test("Pending teacher cannot access students or admin APIs", async () => {
    assert.equal((await req("GET", "/api/students", { token: teacherToken })).status, 403);
    assert.equal((await req("GET", "/api/admin/teachers", { token: teacherToken })).status, 403);
  });

  await test("Admin lists teachers without password field and approves teacher", async () => {
    const list = await req("GET", "/api/admin/teachers", { token: adminToken });
    assert.equal(list.status, 200);
    assert.equal(list.json.length, 1);
    assert.equal(list.json[0].password, undefined);

    const approve = await req("PUT", "/api/admin/teachers/prof@test.edu/approve", { token: adminToken });
    assert.equal(approve.status, 200);
    assert.equal(approve.json.status, "approved");
    assert.equal(approve.json.password, undefined);

    // Refresh teacher token
    const login = await req("POST", "/api/teachers/login", { body: { email: "prof@test.edu", password: "StrongPassword123" } });
    assert.equal(login.status, 200);
    assert.equal(login.json.teacher.password, undefined);
    teacherToken = login.json.token;
  });

  await test("Approved teacher still cannot access admin routes (403)", async () => {
    assert.equal((await req("GET", "/api/admin/teachers", { token: teacherToken })).status, 403);
    assert.equal((await req("DELETE", "/api/admin/teachers/prof@test.edu", { token: teacherToken })).status, 403);
  });

  let studentToken;
  await test("Student creation validates scores and recomputes CGPA & weakSubjects server-side", async () => {
    const bad = await req("POST", "/api/students", {
      body: {
        name: "Bad Score",
        regNo: "230129999",
        college: "CGU",
        branch: "CSE",
        group: "4",
        timeline: { tenth: true, btech: true },
        marks: { tenth: { board: "CBSE", score: 150 }, btech: [] }
      }
    });
    assert.equal(bad.status, 400);

    const res = await req("POST", "/api/students", {
      body: {
        name: "Test Student",
        regNo: "230120900",
        college: "CGU",
        branch: "CSE",
        group: "4",
        timeline: { tenth: true, twelfth: true, diploma: false, btech: true },
        marks: {
          tenth: { board: "CBSE", score: 90 },
          twelfth: { board: "CBSE", score: 85 },
          btech: [{ sem: 1, subjects: [{ name: "Math", score: 40 }, { name: "Physics", score: 80 }] }]
        },
        cgpa: 10, // forged client value — server must ignore
        weakSubjects: [] // forged client value — server must recompute
      }
    });
    assert.equal(res.status, 201);
    assert.equal(res.json.student.cgpa, 6);
    assert.equal(res.json.student.weakSubjects.length, 1);
    assert.equal(res.json.student.weakSubjects[0].name, "Math");
    studentToken = res.json.token;
    assert.ok(studentToken);
  });

  await test("Unauthenticated user cannot overwrite existing student record (409)", async () => {
    const res = await req("POST", "/api/students", {
      body: {
        name: "Hijack Attempt",
        regNo: "230120900",
        college: "CGU",
        branch: "CSE",
        group: "4",
        timeline: { tenth: true, btech: false },
        marks: { tenth: { board: "CBSE", score: 10 } }
      }
    });
    assert.equal(res.status, 409);
  });

  await test("Student cannot access teacher or admin APIs (403)", async () => {
    assert.equal((await req("GET", "/api/students", { token: studentToken })).status, 403);
    assert.equal((await req("GET", "/api/admin/teachers", { token: studentToken })).status, 403);
    assert.equal((await req("POST", "/api/teachers/target", { token: studentToken, body: { groupKey: "CGU_CSE_4", target: 50 } })).status, 403);
  });

  await test("Student can read their own profile via /api/students/me", async () => {
    const res = await req("GET", "/api/students/me", { token: studentToken });
    assert.equal(res.status, 200);
    assert.equal(res.json.regNo, "230120900");
  });

  await test("Approved teacher can list students in their own cohort", async () => {
    const res = await req("GET", "/api/students", { token: teacherToken });
    assert.equal(res.status, 200);
    assert.equal(res.json.length, 1);
    assert.equal(res.json[0].regNo, "230120900");
  });

  await test("Teacher cannot update another group's target (403) but can update own", async () => {
    const other = await req("POST", "/api/teachers/target", {
      token: teacherToken,
      body: { groupKey: "CGU_CSIT_2", target: 40 }
    });
    assert.equal(other.status, 403);

    const own = await req("POST", "/api/teachers/target", {
      token: teacherToken,
      body: { groupKey: "CGU_CSE_4", target: 45 }
    });
    assert.equal(own.status, 200);
    assert.equal(own.json.target, 45);
  });

  await test("AI chat fails honestly with 503 when NVIDIA_API_KEY is missing on server (ignores client apiKey)", async () => {
    const res = await req("POST", "/api/ai/chat", {
      token: studentToken,
      body: {
        apiKey: "nvapi-should-be-ignored",
        messages: [{ role: "user", content: "Explain recursion" }]
      }
    });
    assert.equal(res.status, 503);
  });

  await test("Unknown API route returns clean JSON 404", async () => {
    const res = await req("GET", "/api/does-not-exist");
    assert.equal(res.status, 404);
    assert.ok(res.json.error);
  });

  await test("Malformed JSON body returns clean 400", async () => {
    const raw = await fetch(`${BASE}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad json"
    });
    assert.equal(raw.status, 400);
  });

  console.log(`\nALL ${passed} PHASE 1 SECURITY TESTS PASSED.`);
} finally {
  await Teacher.deleteMany({});
  await Student.deleteMany({});
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  server.close();
}
