import React, { useEffect, useState } from "react";
import { apiClient, extractErrorMessage } from "../../utils/api";

export function FacultyProfilePanel({ showBrutalAlert }) {
  const [profile, setProfile] = useState({});
  const [designation, setDesignation] = useState("");
  const [qualifications, setQualifications] = useState("");
  const [experienceYears, setExperienceYears] = useState(0);
  const [researchInterests, setResearchInterests] = useState("");
  const [certifications, setCertifications] = useState("");

  useEffect(() => {
    apiClient.get("/faculty/profile").then((res) => {
      const p = res.data || {};
      setProfile(p);
      setDesignation(p.designation || "");
      setQualifications(p.qualifications || "");
      setExperienceYears(p.experienceYears || 0);
      setResearchInterests((p.researchInterests || []).join(", "));
      setCertifications((p.certifications || []).join(", "));
    }).catch(() => {});
  }, []);

  const save = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.put("/faculty/profile", {
        designation, qualifications, experienceYears: Number(experienceYears),
        researchInterests: researchInterests.split(",").map((s) => s.trim()).filter(Boolean),
        certifications: certifications.split(",").map((s) => s.trim()).filter(Boolean)
      });
      setProfile(res.data);
      showBrutalAlert?.("Faculty profile & research workspace updated.");
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to save profile."));
    }
  };

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// FACULTY PROFILE & RESEARCH</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1rem", textTransform: "none" }}>{profile.name || "Faculty"} — Profile & Research</h3>
      <form onSubmit={save} className="glass-card" style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 120px", gap: "0.65rem" }}>
          <input className="brutal-input" placeholder="Designation" value={designation} onChange={(e) => setDesignation(e.target.value)} />
          <input className="brutal-input" type="number" min="0" max="60" placeholder="Exp yrs" value={experienceYears} onChange={(e) => setExperienceYears(e.target.value)} />
        </div>
        <input className="brutal-input" placeholder="Qualifications (e.g. Ph.D. CSE, M.Tech)" value={qualifications} onChange={(e) => setQualifications(e.target.value)} />
        <input className="brutal-input" placeholder="Research Interests (comma-separated)" value={researchInterests} onChange={(e) => setResearchInterests(e.target.value)} />
        <input className="brutal-input" placeholder="Certifications (comma-separated)" value={certifications} onChange={(e) => setCertifications(e.target.value)} />
        <button type="submit" className="brutal-btn brutal-btn-dark" style={{ alignSelf: "flex-start" }}>Save Profile</button>
      </form>
    </div>
  );
}

export function WorkloadPanel({ showBrutalAlert }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    apiClient.get("/faculty/workload")
      .then((res) => setData(res.data))
      .catch((err) => showBrutalAlert?.(extractErrorMessage(err, "Failed to load workload.")));
  }, []);

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// FACULTY WORKLOAD</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1rem", textTransform: "none" }}>Teaching Hours & Allocation Summary</h3>
      {!data ? <p>Loading workload...</p> : (
        <div className="dashboard-card-grid">
          <div className="dashboard-metrics-card secondary" style={{ textAlign: "center" }}>
            <p style={{ fontSize: "0.72rem", fontWeight: 700 }}>WEEKLY HOURS</p>
            <p style={{ fontSize: "2.2rem", fontWeight: 900, margin: 0 }}>{data.weeklyTeachingHours}h</p>
          </div>
          <div className="dashboard-metrics-card success" style={{ textAlign: "center" }}>
            <p style={{ fontSize: "0.72rem", fontWeight: 700 }}>ASSIGNED STUDENTS</p>
            <p style={{ fontSize: "2.2rem", fontWeight: 900, margin: 0 }}>{data.assignedStudents}</p>
          </div>
          <div className="dashboard-metrics-card accent" style={{ textAlign: "center" }}>
            <p style={{ fontSize: "0.72rem", fontWeight: 700 }}>TIMETABLE CONFLICTS</p>
            <p style={{ fontSize: "2.2rem", fontWeight: 900, margin: 0 }}>{data.conflictsCount}</p>
          </div>
        </div>
      )}
    </div>
  );
}

export function LeavePanel({ showBrutalAlert }) {
  const [leaves, setLeaves] = useState([]);
  const [leaveType, setLeaveType] = useState("casual");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");

  const load = async () => {
    try {
      const res = await apiClient.get("/faculty/leaves");
      setLeaves(res.data || []);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to load leaves."));
    }
  };

  useEffect(() => { load(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post("/faculty/leaves", { leaveType, startDate, endDate, reason });
      setStartDate(""); setEndDate(""); setReason("");
      showBrutalAlert?.("Leave request submitted for admin approval.");
      load();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to submit leave."));
    }
  };

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// FACULTY LEAVE MANAGEMENT</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1rem", textTransform: "none" }}>Submit & Track Leave Requests</h3>
      <form onSubmit={submit} className="glass-card" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "0.65rem", marginBottom: "1.25rem", alignItems: "end" }}>
        <select className="brutal-select" value={leaveType} onChange={(e) => setLeaveType(e.target.value)}>
          <option value="casual">Casual</option><option value="sick">Sick</option><option value="earned">Earned</option><option value="academic">Academic</option><option value="emergency">Emergency</option>
        </select>
        <input className="brutal-input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
        <input className="brutal-input" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
        <input className="brutal-input" placeholder="Reason *" value={reason} onChange={(e) => setReason(e.target.value)} required />
        <button type="submit" className="brutal-btn brutal-btn-dark">Submit Request</button>
      </form>
      {leaves.length === 0 ? (
        <div className="glass-card text-center" style={{ padding: "2rem" }}><p style={{ fontWeight: 700 }}>No leave requests yet.</p></div>
      ) : leaves.map((l) => (
        <div key={l._id} className="glass-card" style={{ marginBottom: "0.65rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <b>{l.leaveType.toUpperCase()}</b> · {new Date(l.startDate).toLocaleDateString()} – {new Date(l.endDate).toLocaleDateString()}
            <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", margin: 0 }}>{l.reason}</p>
          </div>
          <span className="badge" style={{ background: l.status === "approved" ? "var(--color-green)" : l.status === "rejected" ? "var(--color-pink)" : "var(--color-yellow)", color: "#000", border: "1.5px solid #000" }}>{l.status}</span>
        </div>
      ))}
    </div>
  );
}

export function ResourceLibraryPanel({ showBrutalAlert }) {
  const [resources, setResources] = useState([]);
  const [title, setTitle] = useState("");
  const [subjectName, setSubjectName] = useState("");
  const [type, setType] = useState("notes");
  const [url, setUrl] = useState("");

  const load = async () => {
    try {
      const res = await apiClient.get("/resources");
      setResources(res.data || []);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to load resources."));
    }
  };

  useEffect(() => { load(); }, []);

  const add = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post("/resources", { title, subjectName, type, url });
      setTitle(""); setSubjectName(""); setUrl("");
      load();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to upload resource."));
    }
  };

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// TEACHING RESOURCE LIBRARY</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1rem", textTransform: "none" }}>Share Notes, Slides & Links</h3>
      <form onSubmit={add} className="glass-card" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "0.65rem", marginBottom: "1.25rem", alignItems: "end" }}>
        <input className="brutal-input" placeholder="Title *" value={title} onChange={(e) => setTitle(e.target.value)} required />
        <input className="brutal-input" placeholder="Subject" value={subjectName} onChange={(e) => setSubjectName(e.target.value)} />
        <select className="brutal-select" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="notes">Notes</option><option value="pdf">PDF</option><option value="slides">Slides</option><option value="video">Video</option><option value="link">Link</option>
        </select>
        <input className="brutal-input" placeholder="URL (optional)" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button type="submit" className="brutal-btn brutal-btn-dark">Add Resource</button>
      </form>
      {resources.length === 0 ? (
        <div className="glass-card text-center" style={{ padding: "2rem" }}><p style={{ fontWeight: 700 }}>No resources shared yet.</p></div>
      ) : resources.map((r) => (
        <div key={r._id} className="glass-card" style={{ marginBottom: "0.65rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div><span className="badge badge-primary">{r.type}</span> <b>{r.title}</b> <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>({r.subjectName || "General"})</span></div>
          {r.url && <a href={r.url} target="_blank" rel="noopener noreferrer" className="badge badge-secondary">Open ↗</a>}
        </div>
      ))}
    </div>
  );
}

export function FacultyReportsPanel({ showBrutalAlert }) {
  const [summary, setSummary] = useState(null);
  useEffect(() => {
    apiClient.get("/faculty/reports/summary")
      .then((res) => setSummary(res.data))
      .catch((err) => showBrutalAlert?.(extractErrorMessage(err, "Failed to load report summary.")));
  }, []);

  const exportCsv = async () => {
    try {
      const res = await apiClient.get("/reports/export/students.csv", { responseType: "blob" });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = "evalx-students-report.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to export CSV."));
    }
  };

  return (
    <div className="dashboard-panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem", marginBottom: "1rem" }}>
        <div>
          <span className="mono-tag">// ADVANCED FACULTY REPORTS</span>
          <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", margin: 0, textTransform: "none" }}>Performance, Syllabus & Export</h3>
        </div>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button className="brutal-btn" onClick={exportCsv} style={{ background: "var(--color-yellow)" }}>Download CSV</button>
          <button className="brutal-btn brutal-btn-dark" onClick={() => window.print()}>Print / PDF</button>
        </div>
      </div>
      {summary && (
        <div className="dashboard-card-grid">
          <div className="dashboard-metrics-card secondary" style={{ textAlign: "center" }}><p style={{ fontSize: "0.72rem", fontWeight: 700 }}>STUDENTS</p><p style={{ fontSize: "2rem", fontWeight: 900, margin: 0 }}>{summary.studentCount}</p></div>
          <div className="dashboard-metrics-card success" style={{ textAlign: "center" }}><p style={{ fontSize: "0.72rem", fontWeight: 700 }}>AVG CGPA</p><p style={{ fontSize: "2rem", fontWeight: 900, margin: 0 }}>{summary.averageCgpa !== null ? summary.averageCgpa.toFixed(2) : "N/A"}</p></div>
          <div className="dashboard-metrics-card accent" style={{ textAlign: "center" }}><p style={{ fontSize: "0.72rem", fontWeight: 700 }}>SYLLABUS %</p><p style={{ fontSize: "2rem", fontWeight: 900, margin: 0 }}>{summary.syllabusCompletionPercentage !== null ? `${summary.syllabusCompletionPercentage}%` : "N/A"}</p></div>
        </div>
      )}
    </div>
  );
}
