import React, { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from "recharts";

function classifyScore(pct) {
  if (pct >= 80) return { label: "Excellent", bg: "var(--color-green)", color: "#000" };
  if (pct >= 65) return { label: "Good", bg: "var(--color-blue)", color: "#000" };
  if (pct >= 50) return { label: "Average", bg: "var(--color-yellow)", color: "#000" };
  return { label: "Needs improvement", bg: "var(--color-pink)", color: "#000" };
}

export default function AnalyticsCharts({ semesters = [], legacyBtech = [], structuredRecords = [] }) {
  const [selectedSem, setSelectedSem] = useState("all");

  // Unify subjects from structured AcademicRecords OR legacy marks.btech
  const allSubjects = useMemo(() => {
    if (structuredRecords.length > 0) {
      return structuredRecords.map((r) => ({
        sem: r.semesterNumber,
        name: r.subjectName,
        code: r.subjectCode || "—",
        internal: r.internalMarks,
        external: r.externalMarks,
        total: r.totalMarks,
        maxTotal: r.maxTotalMarks || 100,
        percentage: r.percentage,
        grade: r.grade,
        credits: r.credits,
        gradePoints: r.gradePoints,
        academicYear: r.academicYear
      }));
    }
    const flat = [];
    (legacyBtech || []).forEach((blk) => {
      (blk.subjects || []).forEach((sub) => {
        flat.push({
          sem: blk.sem,
          name: sub.name,
          code: "—",
          internal: null,
          external: null,
          total: sub.score,
          maxTotal: 100,
          percentage: sub.score,
          grade: sub.score >= 90 ? "O" : sub.score >= 80 ? "E" : sub.score >= 70 ? "A" : sub.score >= 60 ? "B" : sub.score >= 50 ? "C" : sub.score >= 40 ? "D" : "F",
          credits: sub.credits || 3,
          gradePoints: null,
          academicYear: "Recorded"
        });
      });
    });
    return flat;
  }, [structuredRecords, legacyBtech]);

  const semNumbers = useMemo(() => {
    const nums = new Set(allSubjects.map((s) => s.sem));
    return [...nums].sort((a, b) => a - b);
  }, [allSubjects]);

  const filteredSubjects = useMemo(() => {
    if (selectedSem === "all") return allSubjects;
    return allSubjects.filter((s) => String(s.sem) === String(selectedSem));
  }, [allSubjects, selectedSem]);

  const sgpaChartData = useMemo(() => {
    return (semesters || []).map((s, idx) => {
      const runningAvg =
        semesters
          .slice(0, idx + 1)
          .filter((x) => x.sgpa !== null)
          .reduce((acc, x, _, arr) => acc + x.sgpa / arr.length, 0);
      return {
        label: `Sem ${s.semesterNumber}`,
        SGPA: s.sgpa ?? 0,
        CGPA: Math.round(runningAvg * 100) / 100
      };
    });
  }, [semesters]);

  const semComparison = useMemo(() => {
    const valid = (semesters || []).filter((s) => s.sgpa !== null);
    if (valid.length < 2) return null;
    const prev = valid[valid.length - 2];
    const curr = valid[valid.length - 1];
    const delta = Math.round((curr.sgpa - prev.sgpa) * 100) / 100;
    return { prev, curr, delta, status: delta > 0.05 ? "improved" : delta < -0.05 ? "declined" : "stable" };
  }, [semesters]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {/* Filter Toolbar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <span className="mono-tag">// INTERACTIVE ACADEMIC ANALYTICS</span>
          <h3 style={{ fontSize: "1.6rem", marginTop: "0.25rem", textTransform: "none" }}>
            Semester & Subject Performance
          </h3>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <label className="brutal-label" style={{ margin: 0, fontSize: "0.75rem" }}>Filter Semester:</label>
          <select
            className="brutal-select"
            value={selectedSem}
            onChange={(e) => setSelectedSem(e.target.value)}
            style={{ width: "auto", padding: "0.4rem 0.75rem", fontSize: "0.85rem" }}
          >
            <option value="all">All Semesters</option>
            {semNumbers.map((n) => (
              <option key={n} value={String(n)}>Semester {n}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Semester Comparison Banner */}
      {semComparison && (
        <div
          className="glass-card"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "1rem",
            background:
              semComparison.status === "improved"
                ? "var(--color-green)"
                : semComparison.status === "declined"
                ? "var(--color-pink)"
                : "var(--color-yellow)"
          }}
        >
          <div>
            <p className="mono-tag" style={{ fontSize: "0.72rem" }}>// SEMESTER COMPARISON</p>
            <p style={{ fontWeight: 800, fontSize: "1rem", marginTop: "0.2rem" }}>
              Sem {semComparison.prev.semesterNumber} ({semComparison.prev.sgpa.toFixed(2)}) → Sem {semComparison.curr.semesterNumber} ({semComparison.curr.sgpa.toFixed(2)})
            </p>
          </div>
          <span className="badge badge-primary" style={{ background: "#fff", color: "#000", border: "2px solid #000" }}>
            {semComparison.status === "improved" ? "▲ Improved" : semComparison.status === "declined" ? "▼ Declined" : "● Stable"} ({semComparison.delta >= 0 ? "+" : ""}{semComparison.delta.toFixed(2)} SGPA)
          </span>
        </div>
      )}

      {/* Charts Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "1.5rem" }}>
        {/* SGPA & CGPA Line Chart */}
        <div className="dashboard-panel" style={{ padding: "1.25rem", margin: 0 }}>
          <h4 style={{ fontSize: "1.05rem", marginBottom: "0.75rem", textTransform: "none" }}>SGPA & CGPA Progression</h4>
          {sgpaChartData.length === 0 ? (
            <p style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>No semester records available yet.</p>
          ) : (
            <div style={{ width: "100%", height: 240 }}>
              <ResponsiveContainer>
                <LineChart data={sgpaChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ddd" />
                  <XAxis dataKey="label" />
                  <YAxis domain={[0, 10]} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="SGPA" stroke="#111" strokeWidth={3} dot={{ r: 5 }} />
                  <Line type="monotone" dataKey="CGPA" stroke="#ff4d4d" strokeWidth={2.5} strokeDasharray="5 5" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Academic Progress Area Chart */}
        <div className="dashboard-panel" style={{ padding: "1.25rem", margin: 0 }}>
          <h4 style={{ fontSize: "1.05rem", marginBottom: "0.75rem", textTransform: "none" }}>Cumulative Progress Trend</h4>
          {sgpaChartData.length === 0 ? (
            <p style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>Log semesters to view cumulative progress.</p>
          ) : (
            <div style={{ width: "100%", height: 240 }}>
              <ResponsiveContainer>
                <AreaChart data={sgpaChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ddd" />
                  <XAxis dataKey="label" />
                  <YAxis domain={[0, 10]} />
                  <Tooltip />
                  <Area type="monotone" dataKey="SGPA" stroke="#000" fill="#fde047" fillOpacity={0.6} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Subject-wise Marks Bar Chart */}
      <div className="dashboard-panel" style={{ padding: "1.25rem", margin: 0 }}>
        <h4 style={{ fontSize: "1.05rem", marginBottom: "0.75rem", textTransform: "none" }}>
          Subject-wise Marks Comparison {selectedSem !== "all" ? `(Semester ${selectedSem})` : "(All Semesters)"}
        </h4>
        {filteredSubjects.length === 0 ? (
          <p style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>No subject records found for the selected filter.</p>
        ) : (
          <div style={{ width: "100%", height: 280 }}>
            <ResponsiveContainer>
              <BarChart data={filteredSubjects} margin={{ bottom: 25 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ddd" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-15} textAnchor="end" interval={0} />
                <YAxis domain={[0, 100]} />
                <Tooltip />
                <Legend />
                <Bar dataKey="percentage" name="Score (%)" fill="#7dd3fc" stroke="#000" strokeWidth={1.5} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Subject Classification Heatmap */}
      {filteredSubjects.length > 0 && (
        <div className="dashboard-panel" style={{ padding: "1.25rem", margin: 0 }}>
          <h4 style={{ fontSize: "1.05rem", marginBottom: "0.75rem", textTransform: "none" }}>Subject Performance Heatmap</h4>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: "0.75rem" }}>
            {filteredSubjects.map((sub, i) => {
              const cls = classifyScore(sub.percentage);
              return (
                <div
                  key={`${sub.sem}-${sub.name}-${i}`}
                  style={{
                    background: cls.bg,
                    color: cls.color,
                    border: "2px solid #000",
                    borderRadius: "10px",
                    padding: "0.8rem",
                    boxShadow: "3px 3px 0 #000"
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.72rem", fontFamily: "var(--font-brutal-mono)", fontWeight: 700 }}>
                    <span>Sem {sub.sem}</span>
                    <span>Grade: {sub.grade}</span>
                  </div>
                  <p style={{ fontWeight: 800, fontSize: "0.9rem", margin: "0.35rem 0 0.25rem" }}>{sub.name}</p>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.78rem" }}>
                    <b>{sub.percentage}%</b>
                    <span>{cls.label}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Detailed Semester Table */}
      {filteredSubjects.length > 0 && (
        <div className="dashboard-panel" style={{ padding: "1.25rem", margin: 0, overflowX: "auto" }}>
          <h4 style={{ fontSize: "1.05rem", marginBottom: "0.75rem", textTransform: "none" }}>Detailed Academic Ledger</h4>
          <table className="data-table" style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
            <thead>
              <tr style={{ borderBottom: "3px solid #000", fontFamily: "var(--font-brutal-mono)", fontSize: "0.75rem" }}>
                <th style={{ padding: "0.6rem" }}>SEM</th>
                <th style={{ padding: "0.6rem" }}>CODE</th>
                <th style={{ padding: "0.6rem" }}>SUBJECT</th>
                <th style={{ padding: "0.6rem" }}>CREDITS</th>
                <th style={{ padding: "0.6rem" }}>INTERNAL</th>
                <th style={{ padding: "0.6rem" }}>EXTERNAL</th>
                <th style={{ padding: "0.6rem" }}>TOTAL</th>
                <th style={{ padding: "0.6rem" }}>GRADE</th>
                <th style={{ padding: "0.6rem" }}>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {filteredSubjects.map((sub, i) => {
                const cls = classifyScore(sub.percentage);
                return (
                  <tr key={i}>
                    <td>{sub.sem}</td>
                    <td>{sub.code}</td>
                    <td><b>{sub.name}</b></td>
                    <td>{sub.credits}</td>
                    <td>{sub.internal !== null ? sub.internal : "—"}</td>
                    <td>{sub.external !== null ? sub.external : "—"}</td>
                    <td>{sub.total}/{sub.maxTotal}</td>
                    <td><span className="badge badge-primary">{sub.grade}</span></td>
                    <td><span className="badge" style={{ background: cls.bg, color: "#000", border: "1.5px solid #000" }}>{cls.label}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
