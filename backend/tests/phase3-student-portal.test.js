import assert from "node:assert/strict";
import mongoose from "mongoose";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test_secret_key_for_evalx_phase3_verification_12345";
process.env.ALLOWED_ORIGINS = "http://localhost:5173";

const { default: app } = await import("../server.js");

const TEST_MONGO_URI = "mongodb://127.0.0.1:27017/evalx_phase3_test";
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
  // Register two separate students to test isolation
  const s1 = await req("POST", "/api/auth/register", {
    body: { name: "Riya Sen", email: "riya@student.edu", password: "Password!2026", role: "student", regNo: "230120701", branch: "CSE", group: "4" }
  });
  const s2 = await req("POST", "/api/auth/register", {
    body: { name: "Kabir Roy", email: "kabir@student.edu", password: "Password!2026", role: "student", regNo: "230120702", branch: "CSE", group: "4" }
  });
  const token1 = s1.json.token;
  const token2 = s2.json.token;

  await test("Student overview returns real metrics without fake values", async () => {
    const res = await req("GET", "/api/students/overview", { token: token1 });
    assert.equal(res.status, 200);
    assert.equal(res.json.metrics.completedAssignments, 0);
    assert.equal(res.json.metrics.attendancePercentage, null);
    assert.equal(res.json.student.regNo, "230120701");
  });

  await test("Student portfolio updates declared skills & career goal without altering marks", async () => {
    const res = await req("PATCH", "/api/students/portfolio", {
      token: token1,
      body: {
        headline: "Full Stack Learner",
        skills: ["React", "Node.js", "SQL", "Git"],
        programmingLanguages: ["JavaScript", "Python"],
        careerGoal: "Full Stack Developer",
        cgpa: 9.99 // must be ignored!
      }
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.headline, "Full Stack Learner");
    assert.equal(res.json.skills.length, 4);
    assert.equal(res.json.cgpa, 0);
  });

  let goalId;
  await test("Academic Goal CRUD works and auto-completes at target", async () => {
    const create = await req("POST", "/api/students/goals", {
      token: token1,
      body: { title: "Complete DSA Track", category: "course", targetValue: 100, currentValue: 40, unit: "%" }
    });
    assert.equal(create.status, 201);
    goalId = create.json._id;

    const upd = await req("PUT", `/api/students/goals/${goalId}`, {
      token: token1,
      body: { currentValue: 100, progressNote: "Finished!" }
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.json.status, "completed");
    assert.equal(upd.json.progressHistory.length, 2);
  });

  await test("Student 2 cannot modify or delete Student 1's goal (403)", async () => {
    const upd = await req("PUT", `/api/students/goals/${goalId}`, { token: token2, body: { currentValue: 10 } });
    assert.equal(upd.status, 403);
    const del = await req("DELETE", `/api/students/goals/${goalId}`, { token: token2 });
    assert.equal(del.status, 403);
  });

  await test("Career readiness calculates transparent skill gap & disclaimer", async () => {
    const res = await req("GET", "/api/students/career-readiness", { token: token1 });
    assert.equal(res.status, 200);
    assert.ok(res.json.disclaimer.includes("estimates"));
    const fs = res.json.roles.find((r) => r.role === "Full Stack Developer");
    assert.ok(fs.matchedSkills.includes("React"));
    assert.ok(fs.missingSkills.includes("MongoDB"));
  });

  await test("Report data separates official records, calculated analytics, and AI commentary", async () => {
    const res = await req("GET", "/api/students/report-data", { token: token1 });
    assert.equal(res.status, 200);
    assert.ok(res.json.officialRecords);
    assert.ok(res.json.calculatedAnalytics);
    assert.ok(Array.isArray(res.json.aiCommentary));
  });

  console.log(`\nALL ${passed} PHASE 3 STUDENT PORTAL TESTS PASSED.`);
} finally {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  server.close();
}
