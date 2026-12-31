import React, { useEffect, useState } from "react";
import { apiClient, extractErrorMessage } from "../../utils/api";

export default function AttendanceTab({ showBrutalAlert }) {
  const [data, setData] = useState({ records: [], summary: { total: 0, present: 0, absent: 0, percentage: null, shortage: false } });
  const [loading, setLoading] = useState(true);
  const [futureAttend, setFutureAttend] = useState(5);
  const [futureMiss, setFutureMiss] = useState(0);

  useEffect(() => {
    apiClient
      .get("/students/attendance")
      .then((res) => setData(res.data))
      .catch((err) => showBrutalAlert?.(extractErrorMessage(err, "Failed to load attendance.")))
      .finally(() => setLoading(false));
  }, []);

  const { total, present, absent, percentage, shortage } = data.summary || {};
  const projectedTotal = (total || 0) + Number(futureAttend || 0) + Number(futureMiss || 0);
  const projectedPresent = (present || 0) + Number(futureAttend || 0);
  const projectedPct = projectedTotal > 0 ? Math.round((projectedPresent / projectedTotal) * 10000) / 100 : null;

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// OFFICIAL ATTENDANCE & ELIGIBILITY</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1.25rem", textTransform: "none" }}>
        Attendance Dashboard
      </h3>

      {loading ? (
        <p style={{ color: "var(--text-muted)" }}>Loading attendance records...</p>
      ) : (
        <>
          <div className="dashboard-card-grid" style={{ marginBottom: "1.5rem" }}>
            <div className="dashboard-metrics-card success" style={{ textAlign: "center" }}>
              <p style={{ fontSize: "0.72rem", fontWeight: 700 }}>OVERALL ATTENDANCE</p>
              <p style={{ fontSize: "2.4rem", fontWeight: 900, margin: 0 }}>{percentage !== null ? `${percentage}%` : "N/A"}</p>
            </div>
            <div className="dashboard-metrics-card secondary" style={{ textAlign: "center" }}>
              <p style={{ fontSize: "0.72rem", fontWeight: 700 }}>ATTENDED / TOTAL</p>
              <p style={{ fontSize: "2.4rem", fontWeight: 900, margin: 0 }}>{present} / {total}</p>
            </div>
            <div className="dashboard-metrics-card accent" style={{ textAlign: "center", background: shortage ? "var(--color-pink)" : "var(--color-yellow)" }}>
              <p style={{ fontSize: "0.72rem", fontWeight: 700 }}>STATUS (MIN 75%)</p>
              <p style={{ fontSize: "1.6rem", fontWeight: 900, margin: "0.4rem 0 0" }}>
                {total === 0 ? "No Data" : shortage ? "⚠️ Shortage" : "✅ Eligible"}
              </p>
            </div>
          </div>

          {/* Hypothetical Calculator */}
          <div className="glass-card" style={{ marginBottom: "1.5rem", background: "var(--bg-brutal)" }}>
            <p className="mono-tag" style={{ fontSize: "0.72rem" }}>// HYPOTHETICAL ELIGIBILITY CALCULATOR (NOT OFFICIAL RECORD)</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem", alignItems: "end", marginTop: "0.75rem" }}>
              <div>
                <label className="brutal-label">Future Classes Attended</label>
                <input className="brutal-input" type="number" min="0" value={futureAttend} onChange={(e) => setFutureAttend(e.target.value)} style={{ width: "120px" }} />
              </div>
              <div>
                <label className="brutal-label">Future Classes Missed</label>
                <input className="brutal-input" type="number" min="0" value={futureMiss} onChange={(e) => setFutureMiss(e.target.value)} style={{ width: "120px" }} />
              </div>
              <div>
                <p style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>Projected Attendance</p>
                <p style={{ fontSize: "1.6rem", fontWeight: 900, margin: 0 }}>
                  {projectedPct !== null ? `${projectedPct}%` : "N/A"}
                </p>
              </div>
            </div>
          </div>

          {data.records.length === 0 ? (
            <div className="glass-card text-center" style={{ padding: "2rem" }}>
              <p style={{ fontWeight: 700 }}>No official attendance records have been marked yet.</p>
            </div>
          ) : (
            <table className="data-table" style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
              <thead>
                <tr style={{ borderBottom: "3px solid #000", fontFamily: "var(--font-brutal-mono)", fontSize: "0.75rem" }}>
                  <th style={{ padding: "0.6rem" }}>DATE</th>
                  <th style={{ padding: "0.6rem" }}>SUBJECT</th>
                  <th style={{ padding: "0.6rem" }}>STATUS</th>
                  <th style={{ padding: "0.6rem" }}>REMARKS</th>
                </tr>
              </thead>
              <tbody>
                {data.records.map((r) => (
                  <tr key={r._id}>
                    <td>{new Date(r.date).toLocaleDateString()}</td>
                    <td><b>{r.subject?.name || "Subject"}</b></td>
                    <td>
                      <span className="badge" style={{ background: r.status === "absent" ? "var(--color-pink)" : "var(--color-green)", color: "#000", border: "1.5px solid #000" }}>
                        {r.status}
                      </span>
                    </td>
                    <td>{r.remarks || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  );
}
