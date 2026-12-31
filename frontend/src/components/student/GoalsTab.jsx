import React, { useEffect, useState } from "react";
import { apiClient, extractErrorMessage } from "../../utils/api";

export default function GoalsTab({ showBrutalAlert }) {
  const [goals, setGoals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("cgpa");
  const [targetValue, setTargetValue] = useState(8.5);
  const [currentValue, setCurrentValue] = useState(7.0);
  const [unit, setUnit] = useState("CGPA");
  const [deadline, setDeadline] = useState("");

  const fetchGoals = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get("/students/goals");
      setGoals(res.data || []);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to load goals."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGoals();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post("/students/goals", {
        title,
        category,
        targetValue: Number(targetValue),
        currentValue: Number(currentValue),
        unit,
        deadline: deadline || null
      });
      setTitle("");
      setDeadline("");
      fetchGoals();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to create goal."));
    }
  };

  const handleProgress = async (goal, nextVal) => {
    try {
      await apiClient.put(`/students/goals/${goal._id}`, {
        currentValue: Number(nextVal),
        progressNote: `Updated to ${nextVal} ${goal.unit}`
      });
      fetchGoals();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to update goal."));
    }
  };

  const handleDelete = async (id) => {
    try {
      await apiClient.delete(`/students/goals/${id}`);
      fetchGoals();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to delete goal."));
    }
  };

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// ACADEMIC GOAL TRACKER</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1.25rem", textTransform: "none" }}>
        Personal Academic Milestones
      </h3>

      <form onSubmit={handleCreate} className="glass-card" style={{ marginBottom: "1.5rem", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "0.75rem", alignItems: "end" }}>
        <div>
          <label className="brutal-label">Goal Title *</label>
          <input className="brutal-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Achieve 8.5 CGPA" required />
        </div>
        <div>
          <label className="brutal-label">Category</label>
          <select className="brutal-select" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="cgpa">CGPA</option>
            <option value="subject">Subject Improvement</option>
            <option value="attendance">Attendance</option>
            <option value="certification">Certification</option>
            <option value="course">Course Completion</option>
            <option value="exam">Exam Prep</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div>
          <label className="brutal-label">Current / Target</label>
          <div style={{ display: "flex", gap: "0.35rem" }}>
            <input className="brutal-input" type="number" step="0.1" value={currentValue} onChange={(e) => setCurrentValue(e.target.value)} />
            <input className="brutal-input" type="number" step="0.1" value={targetValue} onChange={(e) => setTargetValue(e.target.value)} required />
          </div>
        </div>
        <div>
          <label className="brutal-label">Unit</label>
          <input className="brutal-input" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="%, CGPA, modules" />
        </div>
        <div>
          <label className="brutal-label">Deadline</label>
          <input className="brutal-input" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </div>
        <button type="submit" className="brutal-btn brutal-btn-dark">+ Add Goal</button>
      </form>

      {loading ? (
        <p style={{ color: "var(--text-muted)" }}>Loading goals...</p>
      ) : goals.length === 0 ? (
        <div className="glass-card text-center" style={{ padding: "2rem" }}>
          <p style={{ fontWeight: 700 }}>No academic goals set yet.</p>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "1rem" }}>
          {goals.map((g) => {
            const pct = Math.min(100, Math.round((Number(g.currentValue || 0) / Number(g.targetValue || 1)) * 100));
            return (
              <div key={g._id} className="glass-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                  <span className="badge badge-primary">{g.category}</span>
                  <span className="badge" style={{ background: g.status === "completed" ? "var(--color-green)" : "var(--color-yellow)", color: "#000", border: "1.5px solid #000" }}>{g.status}</span>
                </div>
                <h4 style={{ margin: "0.6rem 0 0.25rem", textTransform: "none" }}>{g.title}</h4>
                <p style={{ fontSize: "0.85rem", fontFamily: "var(--font-brutal-mono)" }}>
                  {g.currentValue} / {g.targetValue} {g.unit} ({pct}%)
                </p>
                <div style={{ height: "12px", background: "#eee", border: "2px solid #000", borderRadius: "6px", overflow: "hidden", margin: "0.6rem 0" }}>
                  <div style={{ width: `${pct}%`, height: "100%", background: g.status === "completed" ? "var(--color-green)" : "var(--color-blue)" }}></div>
                </div>
                {g.deadline && (
                  <p style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>Due: {new Date(g.deadline).toLocaleDateString()}</p>
                )}
                <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.75rem" }}>
                  <button className="brutal-btn" onClick={() => handleProgress(g, Math.min(g.targetValue, Number((g.currentValue + (g.targetValue * 0.1)).toFixed(2))))} style={{ flex: 1, padding: "0.3rem 0.6rem", fontSize: "0.75rem", background: "var(--color-green)" }}>+10% Progress</button>
                  <button className="brutal-btn" onClick={() => handleDelete(g._id)} style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem", background: "var(--color-danger)", boxShadow: "none" }}>Delete</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
