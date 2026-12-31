import React, { useEffect, useState } from "react";
import { apiClient, extractErrorMessage } from "../../utils/api";

export default function AssignmentsTab({ showBrutalAlert }) {
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState(null);
  const [content, setContent] = useState("");
  const [file, setFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get("/students/assignments");
      setAssignments(res.data || []);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to load assignments."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSubmit = async (assignmentId) => {
    setSubmitting(true);
    try {
      let fileId = null;
      if (file) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("category", "assignment_submission");
        const up = await apiClient.post("/uploads", fd);
        fileId = up.data?.id || null;
      }
      await apiClient.post(`/assignments/${assignmentId}/submit`, { content, fileId });
      showBrutalAlert?.("Assignment submitted successfully.");
      setActiveId(null);
      setContent("");
      setFile(null);
      load();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to submit assignment."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// ASSIGNMENT & TASK MANAGEMENT</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1.25rem", textTransform: "none" }}>
        Assignments & Submissions
      </h3>

      {loading ? (
        <p style={{ color: "var(--text-muted)" }}>Loading assignments...</p>
      ) : assignments.length === 0 ? (
        <div className="glass-card text-center" style={{ padding: "2rem" }}>
          <p style={{ fontWeight: 700 }}>No assignments published for your cohort yet.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {assignments.map((a) => {
            const overdue = new Date(a.deadline) < new Date();
            return (
              <div key={a._id} className="glass-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "0.5rem" }}>
                  <div>
                    <h4 style={{ margin: 0, textTransform: "none" }}>{a.title}</h4>
                    <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginTop: "0.2rem" }}>
                      {a.subject?.name || a.subjectName || "General"} · By {a.teacher?.name || "Faculty"} · Max {a.maxMarks} marks
                    </p>
                  </div>
                  <span className="badge" style={{ background: overdue ? "var(--color-pink)" : "var(--color-yellow)", color: "#000", border: "1.5px solid #000" }}>
                    Due: {new Date(a.deadline).toLocaleDateString()} {overdue ? "(Overdue)" : ""}
                  </span>
                </div>
                {a.description && <p style={{ fontSize: "0.9rem", marginTop: "0.6rem" }}>{a.description}</p>}

                {activeId === a._id ? (
                  <div style={{ marginTop: "0.9rem", display: "flex", flexDirection: "column", gap: "0.6rem" }}>
                    <textarea className="brutal-input" rows={3} placeholder="Enter your answer or notes..." value={content} onChange={(e) => setContent(e.target.value)} />
                    <input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} />
                    <div style={{ display: "flex", gap: "0.5rem" }}>
                      <button className="brutal-btn brutal-btn-dark" disabled={submitting} onClick={() => handleSubmit(a._id)}>
                        {submitting ? "Submitting..." : "Submit Assignment"}
                      </button>
                      <button className="brutal-btn" onClick={() => setActiveId(null)} style={{ background: "#fff" }}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <button className="brutal-btn" onClick={() => setActiveId(a._id)} style={{ marginTop: "0.75rem", padding: "0.4rem 0.9rem", fontSize: "0.8rem", background: "var(--color-green)" }}>
                    Submit / Update
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
