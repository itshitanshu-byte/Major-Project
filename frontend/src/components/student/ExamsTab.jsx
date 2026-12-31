import React, { useEffect, useState } from "react";
import { apiClient, extractErrorMessage } from "../../utils/api";

export default function ExamsTab({ showBrutalAlert }) {
  const [exams, setExams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeExam, setActiveExam] = useState(null);
  const [answers, setAnswers] = useState({});
  const [secondsLeft, setSecondsLeft] = useState(null);
  const [result, setResult] = useState(null);

  const loadExams = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get("/exams");
      setExams(res.data || []);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to load examinations."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadExams();
  }, []);

  useEffect(() => {
    if (!activeExam || secondsLeft === null) return;
    if (secondsLeft <= 0) {
      handleSubmitExam();
      return;
    }
    const id = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [activeExam, secondsLeft]);

  const handleStart = async (examId) => {
    try {
      const res = await apiClient.post(`/exams/${examId}/start`);
      const exam = res.data?.exam;
      setActiveExam(exam);
      setAnswers({});
      setResult(null);
      setSecondsLeft((exam?.durationMinutes || 30) * 60);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Could not start examination."));
    }
  };

  const handleSubmitExam = async () => {
    if (!activeExam) return;
    const payload = Object.entries(answers).map(([questionId, answer]) => ({ questionId, answer }));
    try {
      const res = await apiClient.post(`/exams/${activeExam._id}/submit`, { answers: payload });
      setResult(res.data);
      setActiveExam(null);
      setSecondsLeft(null);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to submit examination."));
    }
  };

  const formatTime = (sec) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  if (activeExam) {
    return (
      <div className="dashboard-panel">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
          <h3 style={{ margin: 0, textTransform: "none" }}>{activeExam.title}</h3>
          <span className="badge" style={{ background: secondsLeft < 60 ? "var(--color-pink)" : "var(--color-yellow)", color: "#000", border: "2px solid #000", fontSize: "0.95rem" }}>
            ⏱ {formatTime(secondsLeft || 0)}
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {(activeExam.questions || []).map((q, idx) => (
            <div key={q._id} className="glass-card">
              <p style={{ fontWeight: 800, marginBottom: "0.5rem" }}>Q{idx + 1}. {q.text} <span className="badge badge-secondary">{q.marks} pts</span></p>
              {q.type === "descriptive" ? (
                <textarea className="brutal-input" rows={3} value={answers[q._id] || ""} onChange={(e) => setAnswers({ ...answers, [q._id]: e.target.value })} placeholder="Write your answer..." />
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                  {(q.options || []).map((opt, oi) => (
                    <label key={oi} style={{ display: "flex", alignItems: "center", gap: "0.5rem", cursor: "pointer" }}>
                      <input type="radio" name={q._id} checked={answers[q._id] === opt} onChange={() => setAnswers({ ...answers, [q._id]: opt })} />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <div style={{ display: "flex", gap: "0.75rem", marginTop: "1.25rem" }}>
          <button className="brutal-btn brutal-btn-dark" onClick={handleSubmitExam}>Submit Examination</button>
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// ONLINE EXAMINATION CENTRE</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1.25rem", textTransform: "none" }}>
        Examinations & Quizzes
      </h3>

      {result && (
        <div className="glass-card" style={{ background: "var(--color-green)", marginBottom: "1.25rem" }}>
          <h4 style={{ margin: 0 }}>Examination Submitted</h4>
          <p style={{ marginTop: "0.35rem", fontWeight: 700 }}>
            Score: {result.score} / {result.totalMarks} ({result.percentage}%) · Status: {result.evaluationStatus}
          </p>
        </div>
      )}

      {loading ? (
        <p style={{ color: "var(--text-muted)" }}>Loading examinations...</p>
      ) : exams.length === 0 ? (
        <div className="glass-card text-center" style={{ padding: "2rem" }}>
          <p style={{ fontWeight: 700 }}>No examinations scheduled yet.</p>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "1rem" }}>
          {exams.map((e) => (
            <div key={e._id} className="glass-card">
              <span className="badge badge-primary">{e.status}</span>
              <h4 style={{ margin: "0.5rem 0 0.25rem", textTransform: "none" }}>{e.title}</h4>
              <p style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                Duration: {e.durationMinutes} min · Total: {e.totalMarks} marks
              </p>
              <p style={{ fontSize: "0.78rem", marginTop: "0.25rem" }}>
                Window: {new Date(e.startDate).toLocaleDateString()} – {new Date(e.endDate).toLocaleDateString()}
              </p>
              <button className="brutal-btn brutal-btn-dark" onClick={() => handleStart(e._id)} style={{ marginTop: "0.75rem", width: "100%", padding: "0.45rem" }}>
                Start Examination
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
