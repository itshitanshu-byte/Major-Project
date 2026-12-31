# evalX – AI-Powered Academic Intelligence & Student Success Platform

evalX is a full-stack academic intelligence platform built for **C. V. Raman Global University** using **React + Vite**, **Node.js + Express**, **MongoDB + Mongoose**, **Recharts**, and a server-side **NVIDIA NIM** AI provider architecture.

## Key Modules
1. **Security & Core Infrastructure (Phase 1)**: bcrypt password hashing, JWT access/refresh tokens, RBAC (`student`, `teacher`, `department_admin`, `super_admin`), env-driven CORS, rate limiting, security headers, centralized error handling, XSS sanitization, and guarded database seeding.
2. **Database & REST APIs (Phase 2)**: 20+ Mongoose models with validation, indexes, credit-weighted SGPA/CGPA calculation (`services/academicCalcService.js`), transparent multi-indicator at-risk analysis (`services/atRiskService.js`), audit logging, server-side search/pagination, and access-controlled file uploads (`multer`, 5 MB limit, UUID filenames).
3. **Student Portal (Phase 3)**: Real-time overview metrics, interactive Recharts analytics (line/area/bar/heatmap), Smart Study Planner, Academic Goal Tracker, Attendance Dashboard & hypothetical eligibility calculator, Assignments & submissions, Online Examination Centre (timer + auto-submit + hidden answer key), Digital Portfolio (PDF/print export), Career & Placement Readiness, and Notification Centre.
4. **AI Intelligence Engine (Phase 4)**: Server-side AI advisor, weakness detection, doubt solver, revision notes generator, interview coach, explainable OLS academic performance forecasting, AI report persistence, and admin AI usage analytics.
5. **Teacher, Admin & Platform Modules (Phases 5–7)**: Teacher roster/at-risk/attendance/assignments/exams, Admin dashboard/departments/config/analytics/audit logs, Learning Resource Centre, Placement Drives & applications, Announcements, and authorized CSV export.

## Prerequisites
- Node.js 18+
- MongoDB 6+ running locally or remotely (Atlas)

## Environment Setup (`backend/.env`)
Copy `backend/.env.example` to `backend/.env` and set:
```env
PORT=5050
NODE_ENV=development
MONGO_URI=mongodb://127.0.0.1:27017/evalx
JWT_SECRET=<at-least-32-random-characters>
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:5050
ADMIN_EMAIL=admin@evalx.in
ADMIN_PASSWORD_HASH=<bcrypt-hash>
NVIDIA_API_KEY=<optional-server-side-key>
ALLOW_SEED=false
```

Generate an admin bcrypt password hash:
```powershell
cd backend
node -e "import('bcryptjs').then(b=>console.log(b.default.hashSync('YOUR_STRONG_PASSWORD', 12)))"
```

## Running Locally
```powershell
# Backend (http://localhost:5050)
cd backend
npm install
npm start

# Frontend (http://localhost:5173)
cd frontend
npm install
npm run dev
```

## Running Automated Tests
```powershell
cd backend
npm run test:security   # Phase 1: 21 security tests
npm run test:phase2     # Phase 2: 14 architecture & calculation tests
npm run test:phase3     # Phase 3: 6 student portal tests
npm run test:platform   # Phases 4-8: 8 AI, admin & platform tests
```

## Production Build & Backup Notes
- Build frontend: `cd frontend && npm run build` (served automatically from `frontend/dist` by `backend/server.js`).
- Health check endpoint: `GET /health` returns `{ status, db, aiConfigured }`.
- MongoDB backup: `mongodump --uri="$MONGO_URI" --out=./backups/$(date +%Y%m%d)`.
- Restore: `mongorestore --uri="$MONGO_URI" ./backups/<folder>`.
- Never commit `.env` files or set `ALLOW_SEED=true` in production.
