import React, { useEffect, useState } from "react";
import { apiClient, extractErrorMessage } from "../../utils/api";

export default function CareerTab({ showBrutalAlert }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get("/students/career-readiness");
      setData(res.data);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to load career readiness."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSetGoal = async (role) => {
    try {
      await apiClient.patch("/students/portfolio", { careerGoal: role });
      showBrutalAlert?.(`Career goal updated to ${role}.`);
      load();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to save career goal."));
    }
  };

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// CAREER & PLACEMENT READINESS</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "0.75rem", textTransform: "none" }}>
        Skill Gap Analysis & Career Paths
      </h3>

      {loading ? (
        <p style={{ color: "var(--text-muted)" }}>Analyzing declared skills & eligibility...</p>
      ) : !data ? (
        <p style={{ color: "var(--text-muted)" }}>Unable to load career analysis.</p>
      ) : (
        <>
          <div className="glass-card" style={{ background: "var(--color-yellow)", marginBottom: "1.25rem", fontSize: "0.85rem" }}>
            <b>Note:</b> {data.disclaimer}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: "1rem" }}>
            {(data.roles || []).map((r) => {
              const isGoal = data.selectedGoal === r.role;
              return (
                <div key={r.role} className="glass-card" style={{ borderWidth: isGoal ? "3.5px" : "2px", background: isGoal ? "#fefce8" : "#fff" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                    <h4 style={{ margin: 0, textTransform: "none" }}>{r.role}</h4>
                    <span className="badge" style={{ background: r.cgpaEligible ? "var(--color-green)" : "var(--color-pink)", color: "#000", border: "1.5px solid #000" }}>
                      {r.estimatedReadinessScore}% est.
                    </span>
                  </div>
                  <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: "0.3rem" }}>
                    Min CGPA: {r.minCgpa} ({r.cgpaEligible ? "Eligible" : "Below threshold"}) · Skill match: {r.skillMatchPercentage}%
                  </p>
                  {r.missingSkills.length > 0 && (
                    <div style={{ marginTop: "0.6rem" }}>
                      <p style={{ fontSize: "0.75rem", fontWeight: 700, marginBottom: "0.25rem" }}>Skill Gaps:</p>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.3rem" }}>
                        {r.missingSkills.map((s) => (
                          <span key={s} className="badge badge-warning" style={{ fontSize: "0.7rem" }}>{s}</span>
                        ))}
                      </div>
                    </div>
                  )}
                  <ul style={{ paddingLeft: "1.1rem", fontSize: "0.8rem", marginTop: "0.6rem" }}>
                    {r.roadmap.slice(0, 2).map((step, i) => <li key={i}>{step}</li>)}
                  </ul>
                  <button className="brutal-btn" onClick={() => handleSetGoal(r.role)} style={{ marginTop: "0.75rem", width: "100%", padding: "0.35rem", fontSize: "0.78rem", background: isGoal ? "var(--color-green)" : "#fff" }}>
                    {isGoal ? "✓ Selected Career Goal" : "Set as Career Goal"}
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
