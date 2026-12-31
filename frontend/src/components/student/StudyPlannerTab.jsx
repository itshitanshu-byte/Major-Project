import React, { useEffect, useState } from "react";
import { apiClient, extractErrorMessage } from "../../utils/api";

export default function StudyPlannerTab({ showBrutalAlert }) {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [goal, setGoal] = useState("");
  const [taskText, setTaskText] = useState("");
  const [taskMinutes, setTaskMinutes] = useState(60);

  const fetchPlans = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get("/study-plans");
      setPlans(res.data || []);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to load study plans."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPlans();
  }, []);

  const handleCreatePlan = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await apiClient.post("/study-plans", {
        title: title.trim(),
        subjects: subject.trim() ? [subject.trim()] : [],
        weeklyGoals: goal.trim() ? [goal.trim()] : [],
        dailyTasks: taskText.trim()
          ? [{ title: taskText.trim(), subjectName: subject.trim(), day: "Today", durationMinutes: Number(taskMinutes) || 60, completed: false }]
          : []
      });
      setTitle("");
      setSubject("");
      setGoal("");
      setTaskText("");
      fetchPlans();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to create study plan."));
    }
  };

  const handleAddTask = async (plan, text, minutes = 60) => {
    if (!text.trim()) return;
    const updatedTasks = [
      ...(plan.dailyTasks || []),
      { title: text.trim(), subjectName: plan.subjects?.[0] || "", day: "Today", durationMinutes: Number(minutes) || 60, completed: false }
    ];
    try {
      await apiClient.put(`/study-plans/${plan._id}`, { dailyTasks: updatedTasks });
      fetchPlans();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to add task."));
    }
  };

  const handleToggleTask = async (plan, idx) => {
    const updatedTasks = (plan.dailyTasks || []).map((t, i) => (i === idx ? { ...t, completed: !t.completed } : t));
    try {
      await apiClient.put(`/study-plans/${plan._id}`, { dailyTasks: updatedTasks });
      fetchPlans();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to update task."));
    }
  };

  const handleDeletePlan = async (planId) => {
    try {
      await apiClient.delete(`/study-plans/${planId}`);
      fetchPlans();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to delete study plan."));
    }
  };

  const allTasks = plans.flatMap((p) => p.dailyTasks || []);
  const completedTasks = allTasks.filter((t) => t.completed);
  const plannedHours = Math.round((allTasks.reduce((s, t) => s + Number(t.durationMinutes || 0), 0) / 60) * 10) / 10;
  const completedHours = Math.round((completedTasks.reduce((s, t) => s + Number(t.durationMinutes || 0), 0) / 60) * 10) / 10;
  const completionPct = allTasks.length > 0 ? Math.round((completedTasks.length / allTasks.length) * 100) : 0;

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// SMART STUDY PLANNER</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1.25rem", textTransform: "none" }}>
        Daily & Weekly Study Schedules
      </h3>

      <div className="dashboard-card-grid" style={{ marginBottom: "1.5rem" }}>
        <div className="dashboard-metrics-card secondary" style={{ textAlign: "center" }}>
          <p style={{ fontSize: "0.72rem", fontWeight: 700 }}>PLANNED / COMPLETED HOURS</p>
          <p style={{ fontSize: "2rem", fontWeight: 900, margin: 0 }}>{completedHours}h / {plannedHours}h</p>
        </div>
        <div className="dashboard-metrics-card success" style={{ textAlign: "center" }}>
          <p style={{ fontSize: "0.72rem", fontWeight: 700 }}>TASKS COMPLETED</p>
          <p style={{ fontSize: "2rem", fontWeight: 900, margin: 0 }}>{completedTasks.length} / {allTasks.length}</p>
        </div>
        <div className="dashboard-metrics-card accent" style={{ textAlign: "center" }}>
          <p style={{ fontSize: "0.72rem", fontWeight: 700 }}>COMPLETION RATE</p>
          <p style={{ fontSize: "2rem", fontWeight: 900, margin: 0 }}>{completionPct}%</p>
        </div>
      </div>

      <form onSubmit={handleCreatePlan} className="glass-card" style={{ marginBottom: "1.5rem", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.75rem", alignItems: "end" }}>
        <div>
          <label className="brutal-label">Plan Title *</label>
          <input className="brutal-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Mid-Sem Revision" required />
        </div>
        <div>
          <label className="brutal-label">Subject</label>
          <input className="brutal-input" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Data Structures" />
        </div>
        <div>
          <label className="brutal-label">Weekly Goal</label>
          <input className="brutal-input" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Finish Trees & Graphs" />
        </div>
        <div>
          <label className="brutal-label">First Task (mins)</label>
          <div style={{ display: "flex", gap: "0.4rem" }}>
            <input className="brutal-input" value={taskText} onChange={(e) => setTaskText(e.target.value)} placeholder="Revise BFS/DFS" />
            <input className="brutal-input" type="number" min="5" max="600" value={taskMinutes} onChange={(e) => setTaskMinutes(e.target.value)} style={{ width: "70px" }} />
          </div>
        </div>
        <button type="submit" className="brutal-btn brutal-btn-dark">+ Create Plan</button>
      </form>

      {loading ? (
        <p style={{ color: "var(--text-muted)" }}>Loading study plans...</p>
      ) : plans.length === 0 ? (
        <div className="glass-card text-center" style={{ padding: "2rem" }}>
          <p style={{ fontWeight: 700 }}>No study plans saved yet. Create your first plan above!</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {plans.map((plan) => (
            <PlanCard key={plan._id} plan={plan} onToggleTask={handleToggleTask} onAddTask={handleAddTask} onDelete={handleDeletePlan} />
          ))}
        </div>
      )}
    </div>
  );
}

function PlanCard({ plan, onToggleTask, onAddTask, onDelete }) {
  const [newTask, setNewTask] = useState("");
  return (
    <div className="glass-card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
        <div>
          <h4 style={{ margin: 0, textTransform: "none" }}>{plan.title}</h4>
          <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: "0.2rem" }}>
            {(plan.subjects || []).join(", ") || "General"} · {(plan.weeklyGoals || []).join(" · ") || "No weekly goal"}
          </p>
        </div>
        <button className="brutal-btn" onClick={() => onDelete(plan._id)} style={{ padding: "0.3rem 0.65rem", fontSize: "0.75rem", background: "var(--color-danger)", boxShadow: "none" }}>Delete</button>
      </div>

      <div style={{ marginTop: "0.9rem", display: "flex", flexDirection: "column", gap: "0.45rem" }}>
        {(plan.dailyTasks || []).map((t, idx) => (
          <label key={t._id || idx} style={{ display: "flex", alignItems: "center", gap: "0.6rem", cursor: "pointer", fontSize: "0.9rem" }}>
            <input type="checkbox" checked={Boolean(t.completed)} onChange={() => onToggleTask(plan, idx)} />
            <span style={{ textDecoration: t.completed ? "line-through" : "none", flex: 1 }}>{t.title}</span>
            <span className="badge badge-secondary">{t.durationMinutes || 60} min</span>
          </label>
        ))}
      </div>

      <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.9rem" }}>
        <input className="brutal-input" value={newTask} onChange={(e) => setNewTask(e.target.value)} placeholder="Add another task..." style={{ padding: "0.4rem 0.65rem", fontSize: "0.85rem" }} />
        <button
          type="button"
          className="brutal-btn"
          onClick={() => {
            onAddTask(plan, newTask, 60);
            setNewTask("");
          }}
          style={{ padding: "0.4rem 0.85rem", fontSize: "0.8rem", background: "var(--color-yellow)" }}
        >
          Add
        </button>
      </div>
    </div>
  );
}
