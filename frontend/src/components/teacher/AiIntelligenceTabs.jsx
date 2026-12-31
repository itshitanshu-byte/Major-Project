import React, { useEffect, useState } from "react";
import { apiClient, extractErrorMessage } from "../../utils/api";

export function QuestionPaperPanel({ showBrutalAlert }) {
  const [papers, setPapers] = useState([]);
  const [title, setTitle] = useState("");
  const [subjectName, setSubjectName] = useState("");
  const [topic, setTopic] = useState("");
  const [difficulty, setDifficulty] = useState("mixed");
  const [mcqCount, setMcqCount] = useState(3);
  const [descriptiveCount, setDescriptiveCount] = useState(2);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    try {
      const res = await apiClient.get("/faculty/question-papers");
      setPapers(res.data || []);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to load question papers."));
    }
  };

  useEffect(() => { load(); }, []);

  const handleGenerate = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiClient.post("/faculty/question-papers/generate", {
        title: title || `${subjectName} Draft Paper`,
        subjectName, topic, difficulty, mcqCount: Number(mcqCount), descriptiveCount: Number(descriptiveCount)
      });
      if (res.data?.notice) showBrutalAlert?.(res.data.notice);
      setTitle(""); setTopic("");
      load();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to generate paper."));
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (paper) => {
    try {
      const res = await apiClient.put(`/faculty/question-papers/${paper._id}/approve`, { saveToBank: true });
      showBrutalAlert?.(`Approved! Saved ${res.data?.savedToQuestionBank || 0} questions to the Question Bank.`);
      load();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to approve paper."));
    }
  };

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// AI QUESTION PAPER GENERATOR</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1rem", textTransform: "none" }}>Generate, Review & Approve Papers</h3>

      <form onSubmit={handleGenerate} className="glass-card" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "0.65rem", marginBottom: "1.5rem", alignItems: "end" }}>
        <input className="brutal-input" placeholder="Paper Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input className="brutal-input" placeholder="Subject *" value={subjectName} onChange={(e) => setSubjectName(e.target.value)} required />
        <input className="brutal-input" placeholder="Topic" value={topic} onChange={(e) => setTopic(e.target.value)} />
        <select className="brutal-select" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
          <option value="mixed">Mixed</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
        </select>
        <input className="brutal-input" type="number" min="0" max="20" value={mcqCount} onChange={(e) => setMcqCount(e.target.value)} placeholder="MCQs" />
        <input className="brutal-input" type="number" min="0" max="10" value={descriptiveCount} onChange={(e) => setDescriptiveCount(e.target.value)} placeholder="Desc" />
        <button type="submit" className="brutal-btn brutal-btn-dark" disabled={loading}>{loading ? "Generating..." : "Generate Draft"}</button>
      </form>

      {papers.length === 0 ? (
        <div className="glass-card text-center" style={{ padding: "2rem" }}><p style={{ fontWeight: 700 }}>No question papers generated yet.</p></div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {papers.map((p) => (
            <div key={p._id} className="glass-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
                <div>
                  <h4 style={{ margin: 0, textTransform: "none" }}>{p.title}</h4>
                  <p style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>{p.subjectName} · {p.questions?.length || 0} questions · Source: {p.source}</p>
                </div>
                <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                  <span className="badge" style={{ background: p.status === "saved_to_bank" ? "var(--color-green)" : "var(--color-yellow)", color: "#000", border: "1.5px solid #000" }}>{p.status}</span>
                  {p.status === "draft" && (
                    <button className="brutal-btn" onClick={() => handleApprove(p)} style={{ background: "var(--color-green)", padding: "0.35rem 0.75rem", fontSize: "0.75rem" }}>Approve & Save to Bank</button>
                  )}
                </div>
              </div>
              <ol style={{ paddingLeft: "1.25rem", marginTop: "0.6rem", fontSize: "0.85rem" }}>
                {(p.questions || []).map((q, idx) => <li key={idx}><b>[{q.type.toUpperCase()} · {q.marks}m]</b> {q.text}</li>)}
              </ol>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AnswerEvaluatorPanel({ showBrutalAlert }) {
  const [list, setList] = useState([]);
  const [subjectName, setSubjectName] = useState("");
  const [studentRegNo, setStudentRegNo] = useState("");
  const [questionText, setQuestionText] = useState("");
  const [referenceAnswer, setReferenceAnswer] = useState("");
  const [studentAnswer, setStudentAnswer] = useState("");
  const [maxMarks, setMaxMarks] = useState(10);

  const load = async () => {
    try {
      const res = await apiClient.get("/faculty/answer-evaluations");
      setList(res.data || []);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to load evaluations."));
    }
  };

  useEffect(() => { load(); }, []);

  const handleEvaluate = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post("/faculty/answer-evaluations", {
        subjectName, studentRegNo, questionText, referenceAnswer, studentAnswer, maxMarks: Number(maxMarks)
      });
      if (res.data?.notice) showBrutalAlert?.(res.data.notice);
      setQuestionText(""); setReferenceAnswer(""); setStudentAnswer("");
      load();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Evaluation failed."));
    }
  };

  const approve = async (ev, marks) => {
    try {
      await apiClient.put(`/faculty/answer-evaluations/${ev._id}/approve`, {
        finalMarks: Number(marks),
        teacherFeedback: ev.aiFeedback || "Reviewed and approved by faculty."
      });
      showBrutalAlert?.("Evaluation approved and finalized.");
      load();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to approve marks."));
    }
  };

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// AI ANSWER EVALUATOR (REQUIRES TEACHER APPROVAL)</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1rem", textTransform: "none" }}>Rubric-Based Descriptive Evaluation</h3>

      <form onSubmit={handleEvaluate} className="glass-card" style={{ display: "flex", flexDirection: "column", gap: "0.65rem", marginBottom: "1.5rem" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 100px", gap: "0.65rem" }}>
          <input className="brutal-input" placeholder="Subject *" value={subjectName} onChange={(e) => setSubjectName(e.target.value)} required />
          <input className="brutal-input" placeholder="Student Reg No" value={studentRegNo} onChange={(e) => setStudentRegNo(e.target.value)} />
          <input className="brutal-input" type="number" min="1" max="100" value={maxMarks} onChange={(e) => setMaxMarks(e.target.value)} />
        </div>
        <input className="brutal-input" placeholder="Question *" value={questionText} onChange={(e) => setQuestionText(e.target.value)} required />
        <textarea className="brutal-input" rows={2} placeholder="Reference Answer / Marking Rubric *" value={referenceAnswer} onChange={(e) => setReferenceAnswer(e.target.value)} required />
        <textarea className="brutal-input" rows={2} placeholder="Student Response *" value={studentAnswer} onChange={(e) => setStudentAnswer(e.target.value)} required />
        <button type="submit" className="brutal-btn brutal-btn-dark" style={{ alignSelf: "flex-start" }}>Evaluate (Draft)</button>
      </form>

      {list.map((ev) => (
        <div key={ev._id} className="glass-card" style={{ marginBottom: "0.75rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <b>{ev.subjectName} — {ev.studentRegNo || "Student"}</b>
            <span className="badge" style={{ background: ev.status === "approved" ? "var(--color-green)" : "var(--color-yellow)", color: "#000", border: "1.5px solid #000" }}>{ev.status}</span>
          </div>
          <p style={{ fontSize: "0.85rem", marginTop: "0.35rem" }}><b>Q:</b> {ev.questionText}</p>
          <p style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>AI Suggested: {ev.aiSuggestedMarks !== null ? `${ev.aiSuggestedMarks}/${ev.maxMarks}` : "Manual"} · {ev.aiFeedback || "Awaiting teacher review"}</p>
          {ev.status === "pending_approval" && (
            <button className="brutal-btn" onClick={() => approve(ev, ev.aiSuggestedMarks ?? Math.round(ev.maxMarks * 0.7))} style={{ marginTop: "0.5rem", background: "var(--color-green)", fontSize: "0.75rem", padding: "0.3rem 0.75rem" }}>Approve Final Marks</button>
          )}
        </div>
      ))}
    </div>
  );
}

export function LectureAssistantPanel({ showBrutalAlert }) {
  const [subjectName, setSubjectName] = useState("");
  const [topic, setTopic] = useState("");
  const [mode, setMode] = useState("notes");
  const [output, setOutput] = useState("");
  const [loading, setLoading] = useState(false);

  const handleGenerate = async (e) => {
    e.preventDefault();
    setLoading(true);
    setOutput("");
    try {
      const res = await apiClient.post("/faculty/ai/lecture-assistant", { subjectName, topic, mode });
      setOutput(res.data?.content || "");
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "AI Lecture Assistant unavailable."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// AI LECTURE ASSISTANT</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1rem", textTransform: "none" }}>Generate Lecture Notes & Practice Prompts</h3>
      <form onSubmit={handleGenerate} className="glass-card" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "0.65rem", marginBottom: "1rem", alignItems: "end" }}>
        <input className="brutal-input" placeholder="Subject *" value={subjectName} onChange={(e) => setSubjectName(e.target.value)} required />
        <input className="brutal-input" placeholder="Topic *" value={topic} onChange={(e) => setTopic(e.target.value)} required />
        <select className="brutal-select" value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="notes">Lecture Notes</option><option value="summary">Topic Summary</option><option value="examples">Examples</option><option value="practice_questions">Practice Questions</option>
        </select>
        <button type="submit" className="brutal-btn brutal-btn-dark" disabled={loading}>{loading ? "Generating..." : "Generate"}</button>
      </form>
      {output && (
        <div className="glass-card" style={{ whiteSpace: "pre-wrap", fontSize: "0.88rem", lineHeight: 1.55 }}>{output}</div>
      )}
    </div>
  );
}

export function ClassAnalyzerPanel({ showBrutalAlert }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    apiClient.get("/faculty/ai/class-analyzer")
      .then((res) => setData(res.data))
      .catch((err) => showBrutalAlert?.(extractErrorMessage(err, "Failed to run class analyzer.")));
  }, []);

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// CLASS PERFORMANCE ANALYZER</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1rem", textTransform: "none" }}>Cohort Insights & Difficult Subjects</h3>
      {!data ? <p>Analyzing cohort records...</p> : (
        <>
          <div className="dashboard-card-grid" style={{ marginBottom: "1.25rem" }}>
            <div className="dashboard-metrics-card secondary" style={{ textAlign: "center" }}>
              <p style={{ fontSize: "0.72rem", fontWeight: 700 }}>COHORT SIZE</p>
              <p style={{ fontSize: "2.2rem", fontWeight: 900, margin: 0 }}>{data.totalStudents}</p>
            </div>
            <div className="dashboard-metrics-card success" style={{ textAlign: "center" }}>
              <p style={{ fontSize: "0.72rem", fontWeight: 700 }}>AVERAGE CGPA</p>
              <p style={{ fontSize: "2.2rem", fontWeight: 900, margin: 0 }}>{data.averageCgpa !== null ? data.averageCgpa.toFixed(2) : "N/A"}</p>
            </div>
            <div className="dashboard-metrics-card accent" style={{ textAlign: "center" }}>
              <p style={{ fontSize: "0.72rem", fontWeight: 700 }}>NEEDING SUPPORT</p>
              <p style={{ fontSize: "2.2rem", fontWeight: 900, margin: 0 }}>{data.studentsNeedingSupport?.length || 0}</p>
            </div>
          </div>
          <div className="glass-card" style={{ marginBottom: "1rem" }}>
            <h4 style={{ marginTop: 0, textTransform: "none" }}>Difficult Subjects</h4>
            {(data.difficultSubjects || []).length === 0 ? <p style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>No weak subjects recorded across cohort.</p> : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
                {data.difficultSubjects.map((d) => <span key={d.subject} className="badge badge-warning">{d.subject} ({d.affectedStudents} students)</span>)}
              </div>
            )}
          </div>
          <div className="glass-card">
            <h4 style={{ marginTop: 0, textTransform: "none" }}>Actionable Teaching Recommendations</h4>
            <ul style={{ paddingLeft: "1.2rem" }}>
              {(data.recommendations || []).map((r, i) => <li key={i}>{r}</li>)}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
