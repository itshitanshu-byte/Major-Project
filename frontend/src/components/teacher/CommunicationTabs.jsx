import React, { useEffect, useState } from "react";
import { apiClient, extractErrorMessage } from "../../utils/api";

export function DoubtsPanel({ showBrutalAlert }) {
  const [doubts, setDoubts] = useState([]);
  const [replyMap, setReplyMap] = useState({});

  const load = async () => {
    try {
      const res = await apiClient.get("/faculty/doubts");
      setDoubts(res.data || []);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to load student doubts."));
    }
  };

  useEffect(() => { load(); }, []);

  const respond = async (id) => {
    const answer = replyMap[id];
    if (!answer?.trim()) return;
    try {
      await apiClient.put(`/faculty/doubts/${id}/respond`, { answer });
      showBrutalAlert?.("Response sent and student notified.");
      load();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to send response."));
    }
  };

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// STUDENT DOUBT MANAGEMENT</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1rem", textTransform: "none" }}>Open & Resolved Doubts</h3>
      {doubts.length === 0 ? (
        <div className="glass-card text-center" style={{ padding: "2rem" }}><p style={{ fontWeight: 700 }}>No student doubts submitted yet.</p></div>
      ) : doubts.map((d) => (
        <div key={d._id} className="glass-card" style={{ marginBottom: "0.75rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="badge badge-primary">{d.subjectName}</span>
            <span className="badge" style={{ background: d.status === "resolved" ? "var(--color-green)" : "var(--color-yellow)", color: "#000", border: "1.5px solid #000" }}>{d.status}</span>
          </div>
          <p style={{ fontWeight: 700, marginTop: "0.5rem" }}>{d.studentName}: {d.question}</p>
          {d.answer ? (
            <p style={{ fontSize: "0.88rem", marginTop: "0.35rem", color: "var(--text-secondary)" }}><b>Reply:</b> {d.answer}</p>
          ) : (
            <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem" }}>
              <input className="brutal-input" placeholder="Write your explanation..." value={replyMap[d._id] || ""} onChange={(e) => setReplyMap({ ...replyMap, [d._id]: e.target.value })} />
              <button className="brutal-btn brutal-btn-dark" onClick={() => respond(d._id)}>Reply</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function ForumPanel({ showBrutalAlert }) {
  const [posts, setPosts] = useState([]);
  const [subjectName, setSubjectName] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  const load = async () => {
    try {
      const res = await apiClient.get("/faculty/forum");
      setPosts(res.data || []);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to load forum."));
    }
  };

  useEffect(() => { load(); }, []);

  const createPost = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post("/faculty/forum", { subjectName, title, body });
      setSubjectName(""); setTitle(""); setBody("");
      load();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to publish post."));
    }
  };

  const togglePin = async (p) => {
    await apiClient.put(`/faculty/forum/${p._id}/moderate`, { pinned: !p.pinned });
    load();
  };

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// DISCUSSION FORUM</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1rem", textTransform: "none" }}>Subject Discussions & Announcements</h3>
      <form onSubmit={createPost} className="glass-card" style={{ display: "flex", flexDirection: "column", gap: "0.65rem", marginBottom: "1.25rem" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: "0.65rem" }}>
          <input className="brutal-input" placeholder="Subject *" value={subjectName} onChange={(e) => setSubjectName(e.target.value)} required />
          <input className="brutal-input" placeholder="Post Title *" value={title} onChange={(e) => setTitle(e.target.value)} required />
        </div>
        <textarea className="brutal-input" rows={2} placeholder="Message *" value={body} onChange={(e) => setBody(e.target.value)} required />
        <button type="submit" className="brutal-btn brutal-btn-dark" style={{ alignSelf: "flex-start" }}>Publish Thread</button>
      </form>
      {posts.length === 0 ? (
        <div className="glass-card text-center" style={{ padding: "2rem" }}><p style={{ fontWeight: 700 }}>No discussion threads yet.</p></div>
      ) : posts.map((p) => (
        <div key={p._id} className="glass-card" style={{ marginBottom: "0.75rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="badge badge-primary">{p.subjectName} {p.pinned ? "· PINNED" : ""}</span>
            <button className="brutal-btn" onClick={() => togglePin(p)} style={{ fontSize: "0.72rem", padding: "0.2rem 0.6rem", background: "#fff" }}>{p.pinned ? "Unpin" : "Pin"}</button>
          </div>
          <h4 style={{ margin: "0.4rem 0 0.2rem", textTransform: "none" }}>{p.title}</h4>
          <p style={{ fontSize: "0.88rem" }}>{p.body}</p>
        </div>
      ))}
    </div>
  );
}

export function CounsellingPanel({ showBrutalAlert, recordType = "counselling" }) {
  const [students, setStudents] = useState([]);
  const [records, setRecords] = useState([]);
  const [studentId, setStudentId] = useState("");
  const [summary, setSummary] = useState("");
  const [actionTaken, setActionTaken] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");

  const load = async () => {
    try {
      const [sRes, rRes] = await Promise.all([
        apiClient.get("/students"),
        apiClient.get(`/faculty/counselling?recordType=${recordType}`)
      ]);
      setStudents(sRes.data || []);
      if (!studentId && sRes.data?.[0]?._id) setStudentId(sRes.data[0]._id);
      setRecords(rRes.data || []);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to load records."));
    }
  };

  useEffect(() => { load(); }, [recordType]);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post("/faculty/counselling", {
        studentId, recordType, summary, actionTaken, followUpDate: followUpDate || null,
        channel: recordType === "parent_communication" ? "email" : "in_person"
      });
      setSummary(""); setActionTaken(""); setFollowUpDate("");
      showBrutalAlert?.("Restricted record saved and audited.");
      load();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to save record."));
    }
  };

  const isParent = recordType === "parent_communication";

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">{isParent ? "// PARENT COMMUNICATION" : "// RESTRICTED COUNSELLING LOG"}</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1rem", textTransform: "none" }}>
        {isParent ? "Parent Progress Sharing & History" : "Confidential Academic Interventions"}
      </h3>
      <form onSubmit={handleSave} className="glass-card" style={{ display: "flex", flexDirection: "column", gap: "0.65rem", marginBottom: "1.25rem" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 180px", gap: "0.65rem" }}>
          <select className="brutal-select" value={studentId} onChange={(e) => setStudentId(e.target.value)} required>
            <option value="">Select Cohort Student</option>
            {students.map((s) => <option key={s._id} value={s._id}>{s.name} ({s.regNo})</option>)}
          </select>
          <input className="brutal-input" type="date" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} />
        </div>
        <textarea className="brutal-input" rows={2} placeholder={isParent ? "Progress summary shared with parent *" : "Intervention notes *"} value={summary} onChange={(e) => setSummary(e.target.value)} required />
        <input className="brutal-input" placeholder="Action Taken / Outcome" value={actionTaken} onChange={(e) => setActionTaken(e.target.value)} />
        <button type="submit" className="brutal-btn brutal-btn-dark" style={{ alignSelf: "flex-start" }}>Save Record</button>
      </form>
      {records.length === 0 ? (
        <div className="glass-card text-center" style={{ padding: "2rem" }}><p style={{ fontWeight: 700 }}>No records logged yet.</p></div>
      ) : records.map((r) => (
        <div key={r._id} className="glass-card" style={{ marginBottom: "0.75rem" }}>
          <b>{r.student?.name || "Student"} ({r.student?.regNo})</b> · <span className="badge badge-secondary">{r.channel}</span>
          <p style={{ fontSize: "0.88rem", marginTop: "0.35rem" }}>{r.summary}</p>
          {r.actionTaken && <p style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>Action: {r.actionTaken}</p>}
        </div>
      ))}
    </div>
  );
}
