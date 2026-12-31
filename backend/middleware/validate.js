import { AppError } from "./errorHandler.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_AI_MODELS = new Set([
  "meta/llama-3.1-70b-instruct",
  "meta/llama-3.1-8b-instruct",
  "meta/llama-3.3-70b-instruct"
]);

export function sanitizeString(value, maxLen = 200) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, maxLen);
}

export function isValidEmail(email) {
  return typeof email === "string" && email.length <= 254 && EMAIL_REGEX.test(email.trim());
}

export function validateScore(value, fieldName) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    throw new AppError(`${fieldName} must be a valid number between 0 and 100.`, 400);
  }
  return Math.round(num * 100) / 100;
}

export function validateStudentPayload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new AppError("Invalid student payload.", 400);
  }

  const name = sanitizeString(body.name, 120);
  const regNo = sanitizeString(body.regNo, 40);
  const college = sanitizeString(body.college, 150);
  const branch = sanitizeString(body.branch, 40);
  const group = sanitizeString(body.group, 20);

  if (!name || name.length < 2) {
    throw new AppError("Student name must be at least 2 characters.", 400);
  }
  if (!regNo || !/^[A-Za-z0-9_-]{3,40}$/.test(regNo)) {
    throw new AppError("Registration number must be 3-40 alphanumeric characters.", 400);
  }
  if (!college) {
    throw new AppError("College name is required.", 400);
  }
  if (!branch) {
    throw new AppError("Branch is required.", 400);
  }
  if (!group) {
    throw new AppError("Group is required.", 400);
  }

  const rawTimeline = body.timeline && typeof body.timeline === "object" ? body.timeline : {};
  const timeline = {
    tenth: Boolean(rawTimeline.tenth ?? true),
    twelfth: Boolean(rawTimeline.twelfth ?? false),
    diploma: Boolean(rawTimeline.diploma ?? false),
    btech: Boolean(rawTimeline.btech ?? true)
  };

  const rawMarks = body.marks && typeof body.marks === "object" ? body.marks : {};

  const tenthScore = timeline.tenth && rawMarks.tenth ? validateScore(rawMarks.tenth.score, "10th score") : null;
  const twelfthScore = timeline.twelfth && rawMarks.twelfth ? validateScore(rawMarks.twelfth.score, "12th score") : null;
  const diplomaScore = timeline.diploma && rawMarks.diploma ? validateScore(rawMarks.diploma.score, "Diploma score") : null;
  const diplomaWeak = timeline.diploma && rawMarks.diploma ? sanitizeString(rawMarks.diploma.weak, 300) : "";

  const btech = [];
  if (Array.isArray(rawMarks.btech)) {
    if (rawMarks.btech.length > 12) {
      throw new AppError("Too many semester records provided.", 400);
    }
    for (const semBlock of rawMarks.btech) {
      if (!semBlock || typeof semBlock !== "object") continue;
      const sem = Number(semBlock.sem);
      if (!Number.isInteger(sem) || sem < 1 || sem > 8) {
        throw new AppError("Semester number must be an integer between 1 and 8.", 400);
      }
      if (!Array.isArray(semBlock.subjects) || semBlock.subjects.length === 0) {
        throw new AppError(`Semester ${sem} must include at least one subject.`, 400);
      }
      if (semBlock.subjects.length > 20) {
        throw new AppError(`Semester ${sem} has too many subjects.`, 400);
      }
      const subjects = semBlock.subjects.map((sub) => {
        const subName = sanitizeString(sub?.name, 120);
        if (!subName) {
          throw new AppError(`All subject names in Semester ${sem} are required.`, 400);
        }
        const subScore = validateScore(sub?.score, `Score for ${subName}`);
        if (subScore === null) {
          throw new AppError(`Valid score (0-100) is required for ${subName}.`, 400);
        }
        return { name: subName, score: subScore };
      });
      btech.push({ sem, subjects });
    }
  }

  // Recompute weakSubjects and cgpa server-side to prevent client tampering
  const weakSubjects = [];
  if (timeline.diploma && diplomaWeak) {
    diplomaWeak.split(",").forEach((item) => {
      const trimmed = sanitizeString(item, 120);
      if (trimmed) {
        weakSubjects.push({ name: trimmed, score: 50, reason: "Flagged in Diploma Records" });
      }
    });
  }

  let totalScoreSum = 0;
  let totalSubjectsCount = 0;
  for (const semBlock of btech) {
    for (const sub of semBlock.subjects) {
      totalScoreSum += sub.score;
      totalSubjectsCount += 1;
      if (sub.score < 50) {
        weakSubjects.push({
          name: sub.name,
          score: sub.score,
          reason: `B.Tech Sem ${semBlock.sem} (Score: ${sub.score}/100)`
        });
      }
    }
  }

  let cgpa = 0;
  if (totalSubjectsCount > 0) {
    cgpa = Math.round((totalScoreSum / totalSubjectsCount / 10) * 100) / 100;
  } else {
    let sum = 0;
    let count = 0;
    if (tenthScore !== null) { sum += tenthScore; count += 1; }
    if (twelfthScore !== null) { sum += twelfthScore; count += 1; }
    if (diplomaScore !== null) { sum += diplomaScore; count += 1; }
    cgpa = count > 0 ? Math.round((sum / count / 10) * 100) / 100 : 0;
  }

  return {
    name,
    regNo,
    college,
    branch,
    group,
    timeline,
    marks: {
      tenth: {
        board: rawMarks.tenth ? sanitizeString(rawMarks.tenth.board, 80) : "",
        score: tenthScore
      },
      twelfth: {
        board: rawMarks.twelfth ? sanitizeString(rawMarks.twelfth.board, 80) : "",
        score: twelfthScore
      },
      diploma: {
        stream: rawMarks.diploma ? sanitizeString(rawMarks.diploma.stream, 100) : "",
        score: diplomaScore,
        weak: diplomaWeak
      },
      btech
    },
    cgpa,
    weakSubjects
  };
}

export function validateTeacherSignup(body) {
  if (!body || typeof body !== "object") {
    throw new AppError("Invalid registration payload.", 400);
  }
  const name = sanitizeString(body.name, 120);
  const email = sanitizeString(body.email, 254).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  const college = sanitizeString(body.college, 150);
  const branch = sanitizeString(body.branch, 40);
  const group = sanitizeString(body.group, 20);

  if (!name || name.length < 2) {
    throw new AppError("Full name must be at least 2 characters.", 400);
  }
  if (!isValidEmail(email)) {
    throw new AppError("Please provide a valid email address.", 400);
  }
  if (password.length < 8) {
    throw new AppError("Password must be at least 8 characters long.", 400);
  }
  if (password.length > 128) {
    throw new AppError("Password must not exceed 128 characters.", 400);
  }
  if (!college || !branch || !group) {
    throw new AppError("College, branch, and group are required.", 400);
  }

  return { name, email, password, college, branch, group };
}

export function validateLoginPayload(body) {
  if (!body || typeof body !== "object") {
    throw new AppError("Invalid login payload.", 400);
  }
  const email = sanitizeString(body.email, 254).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  if (!isValidEmail(email) || !password) {
    throw new AppError("Valid email and password are required.", 400);
  }
  return { email, password };
}

export function validateGroupTarget(body) {
  if (!body || typeof body !== "object") {
    throw new AppError("Invalid target payload.", 400);
  }
  const groupKey = sanitizeString(body.groupKey, 220);
  const target = Number(body.target);
  if (!groupKey) {
    throw new AppError("groupKey is required.", 400);
  }
  if (!Number.isInteger(target) || target < 1 || target > 500) {
    throw new AppError("Target capacity must be an integer between 1 and 500.", 400);
  }
  return { groupKey, target };
}

export function validateAiChat(body) {
  if (!body || typeof body !== "object") {
    throw new AppError("Invalid AI request payload.", 400);
  }
  if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 20) {
    throw new AppError("Messages must be a non-empty array of up to 20 entries.", 400);
  }

  const allowedRoles = new Set(["system", "user", "assistant"]);
  const messages = body.messages.map((m) => {
    if (!m || typeof m !== "object" || !allowedRoles.has(m.role) || typeof m.content !== "string") {
      throw new AppError("Each message must have a valid role (system/user/assistant) and string content.", 400);
    }
    const content = m.content.trim().slice(0, 8000);
    if (!content) {
      throw new AppError("Message content cannot be empty.", 400);
    }
    return { role: m.role, content };
  });

  const requestedModel = typeof body.model === "string" ? body.model.trim() : "";
  const model = ALLOWED_AI_MODELS.has(requestedModel)
    ? requestedModel
    : (process.env.NVIDIA_DEFAULT_MODEL || "meta/llama-3.1-70b-instruct");

  const temperature = body.temperature !== undefined ? Number(body.temperature) : 0.2;
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
    throw new AppError("Temperature must be a number between 0 and 2.", 400);
  }

  const maxTokens = body.max_tokens !== undefined ? Number(body.max_tokens) : 1024;
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 2048) {
    throw new AppError("max_tokens must be an integer between 1 and 2048.", 400);
  }

  return { model, messages, temperature, max_tokens: maxTokens };
}
