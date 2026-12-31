import React, { useEffect, useState } from "react";
import { apiClient, extractErrorMessage } from "../../utils/api";

export function LessonPlannerPanel({ showBrutalAlert }) {
  const [lessons, setLessons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [subjectName, setSubjectName] = useState("");
  const [title, setTitle] = useState("");
  const [unit, setUnit] = useState("");
  const [scheduledDate, setScheduledDate] = useState("");
  const [objectives, setObjectives] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get("/faculty/lessons");
      setLessons(res.data || []);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to load lesson plans."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post("/faculty/lessons", { subjectName, title, unit, scheduledDate, objectives });
      setSubjectName(""); setTitle(""); setUnit(""); setScheduledDate(""); setObjectives("");
      showBrutalAlert?.("Lesson plan created.");
      load();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to create lesson plan."));
    }
  };

  const toggleComplete = async (lesson) => {
    try {
      await apiClient.put(`/faculty/lessons/${lesson._id}`, {
        status: lesson.status === "completed" ? "planned" : "completed"
      });
      load();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to update lesson status."));
    }
  };

  const remove = async (id) => {
    try {
      await apiClient.delete(`/faculty/lessons/${id}`);
      load();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to delete lesson."));
    }
  };

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// LESSON PLANNER</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1rem", textTransform: "none" }}>Teaching Schedule & Lesson Plans</h3>

      <form onSubmit={handleCreate} className="glass-card" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "0.75rem", marginBottom: "1.5rem", alignItems: "end" }}>
        <input className="brutal-input" placeholder="Subject *" value={subjectName} onChange={(e) => setSubjectName(e.target.value)} required />
        <input className="brutal-input" placeholder="Lesson Title *" value={title} onChange={(e) => setTitle(e.target.value)} required />
        <input className="brutal-input" placeholder="Unit (e.g. Unit 2)" value={unit} onChange={(e) => setUnit(e.target.value)} />
        <input className="brutal-input" type="date" value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} required />
        <input className="brutal-input" placeholder="Learning Objective" value={objectives} onChange={(e) => setObjectives(e.target.value)} />
        <button type="submit" className="brutal-btn brutal-btn-dark">+ Add Lesson</button>
      </form>

      {loading ? <p>Loading lesson plans...</p> : lessons.length === 0 ? (
        <div className="glass-card text-center" style={{ padding: "2rem" }}><p style={{ fontWeight: 700 }}>No lesson plans scheduled yet.</p></div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {lessons.map((l) => (
            <div key={l._id} className="glass-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
              <div>
                <span className="badge badge-primary">{l.subjectName}</span>{" "}
                {l.unit && <span className="badge badge-secondary">{l.unit}</span>}
                <h4 style={{ margin: "0.35rem 0 0.2rem", textTransform: "none" }}>{l.title}</h4>
                <p style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                  {new Date(l.scheduledDate).toLocaleDateString()} · Objectives: {(l.objectives || []).join("; ") || "—"}
                </p>
              </div>
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <button className="brutal-btn" onClick={() => toggleComplete(l)} style={{ padding: "0.35rem 0.75rem", fontSize: "0.75rem", background: l.status === "completed" ? "var(--color-green)" : "var(--color-yellow)" }}>
                  {l.status === "completed" ? "✓ Completed" : "Mark Complete"}
                </button>
                <button className="brutal-btn" onClick={() => remove(l._id)} style={{ padding: "0.35rem 0.65rem", fontSize: "0.75rem", background: "var(--color-danger)", boxShadow: "none" }}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function SyllabusPanel({ showBrutalAlert }) {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [subjectName, setSubjectName] = useState("");
  const [subjectCode, setSubjectCode] = useState("");
  const [unit, setUnit] = useState("Unit 1");
  const [topicTitle, setTopicTitle] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get("/faculty/syllabus");
      setList(res.data || []);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to load syllabus."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post("/faculty/syllabus", {
        subjectName,
        subjectCode,
        topics: topicTitle.trim() ? [{ unit, title: topicTitle.trim(), hours: 2 }] : []
      });
      setSubjectName(""); setSubjectCode(""); setTopicTitle("");
      load();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to create syllabus."));
    }
  };

  const addTopic = async (id, tUnit, tTitle) => {
    if (!tTitle.trim()) return;
    try {
      await apiClient.post(`/faculty/syllabus/${id}/topics`, { unit: tUnit || "Unit 1", title: tTitle.trim() });
      load();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to add topic."));
    }
  };

  const toggleTopic = async (sylId, topicId, completed) => {
    try {
      await apiClient.put(`/faculty/syllabus/${sylId}/topics/${topicId}`, { completed: !completed });
      load();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to update topic."));
    }
  };

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// SYLLABUS MANAGEMENT</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1rem", textTransform: "none" }}>Subject-Wise Syllabus & Progress</h3>

      <form onSubmit={handleCreate} className="glass-card" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "0.75rem", marginBottom: "1.5rem", alignItems: "end" }}>
        <input className="brutal-input" placeholder="Subject Name *" value={subjectName} onChange={(e) => setSubjectName(e.target.value)} required />
        <input className="brutal-input" placeholder="Code (e.g. CS301)" value={subjectCode} onChange={(e) => setSubjectCode(e.target.value)} />
        <input className="brutal-input" placeholder="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} />
        <input className="brutal-input" placeholder="Initial Topic" value={topicTitle} onChange={(e) => setTopicTitle(e.target.value)} />
        <button type="submit" className="brutal-btn brutal-btn-dark">+ Create Syllabus</button>
      </form>

      {loading ? <p>Loading syllabus...</p> : list.length === 0 ? (
        <div className="glass-card text-center" style={{ padding: "2rem" }}><p style={{ fontWeight: 700 }}>No syllabus structures created yet.</p></div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {list.map((s) => <SyllabusCard key={s._id} syl={s} onAddTopic={addTopic} onToggle={toggleTopic} />)}
        </div>
      )}
    </div>
  );
}

function SyllabusCard({ syl, onAddTopic, onToggle }) {
  const [newUnit, setNewUnit] = useState("Unit 1");
  const [newTitle, setNewTitle] = useState("");
  return (
    <div className="glass-card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
        <div>
          <h4 style={{ margin: 0, textTransform: "none" }}>{syl.subjectName} {syl.subjectCode ? `(${syl.subjectCode})` : ""}</h4>
          <p style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>{syl.completedTopics}/{syl.totalTopics} topics completed · {syl.remainingTopics} remaining</p>
        </div>
        <span className="badge" style={{ background: syl.completionPercentage >= 80 ? "var(--color-green)" : "var(--color-yellow)", color: "#000", border: "1.5px solid #000" }}>
          {syl.completionPercentage}% Complete
        </span>
      </div>
      <div style={{ height: "10px", background: "#eee", border: "2px solid #000", borderRadius: "6px", overflow: "hidden", margin: "0.6rem 0" }}>
        <div style={{ width: `${syl.completionPercentage}%`, height: "100%", background: "var(--color-green)" }} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
        {(syl.topics || []).map((t) => (
          <label key={t._id} style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.88rem", cursor: "pointer" }}>
            <input type="checkbox" checked={Boolean(t.completed)} onChange={() => onToggle(syl._id, t._id, t.completed)} />
            <span className="badge badge-secondary" style={{ fontSize: "0.68rem" }}>{t.unit}</span>
            <span style={{ textDecoration: t.completed ? "line-through" : "none" }}>{t.title}</span>
          </label>
        ))}
      </div>
      <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.75rem" }}>
        <input className="brutal-input" value={newUnit} onChange={(e) => setNewUnit(e.target.value)} style={{ width: "100px", padding: "0.35rem" }} />
        <input className="brutal-input" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Add topic..." style={{ flex: 1, padding: "0.35rem" }} />
        <button type="button" className="brutal-btn" onClick={() => { onAddTopic(syl._id, newUnit, newTitle); setNewTitle(""); }} style={{ background: "var(--color-yellow)", padding: "0.35rem 0.75rem", fontSize: "0.8rem" }}>Add</button>
      </div>
    </div>
  );
}

export function GradebookPanel({ showBrutalAlert }) {
  const [data, setData] = useState({ students: [], records: [] });
  const [studentId, setStudentId] = useState("");
  const [subjectName, setSubjectName] = useState("");
  const [semesterNumber, setSemesterNumber] = useState(3);
  const [internalMarks, setInternalMarks] = useState(30);
  const [externalMarks, setExternalMarks] = useState(45);
  const [credits, setCredits] = useState(3);

  const load = async () => {
    try {
      const res = await apiClient.get("/faculty/gradebook");
      setData(res.data || { students: [], records: [] });
      if (!studentId && res.data?.students?.[0]?._id) setStudentId(res.data.students[0]._id);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to load gradebook."));
    }
  };

  useEffect(() => { load(); }, []);

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post("/faculty/gradebook", {
        studentId, subjectName, semesterNumber: Number(semesterNumber),
        internalMarks: Number(internalMarks), externalMarks: Number(externalMarks), credits: Number(credits)
      });
      setSubjectName("");
      showBrutalAlert?.("Grade recorded and weighted CGPA updated.");
      load();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to record grade."));
    }
  };

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// DIGITAL GRADEBOOK</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1rem", textTransform: "none" }}>Internal, External & Final Marks</h3>

      <form onSubmit={handleAdd} className="glass-card" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: "0.65rem", marginBottom: "1.5rem", alignItems: "end" }}>
        <select className="brutal-select" value={studentId} onChange={(e) => setStudentId(e.target.value)} required>
          <option value="">Select Student</option>
          {data.students.map((s) => <option key={s._id} value={s._id}>{s.name} ({s.regNo})</option>)}
        </select>
        <input className="brutal-input" placeholder="Subject *" value={subjectName} onChange={(e) => setSubjectName(e.target.value)} required />
        <input className="brutal-input" type="number" min="1" max="12" placeholder="Sem" value={semesterNumber} onChange={(e) => setSemesterNumber(e.target.value)} />
        <input className="brutal-input" type="number" min="0" max="40" placeholder="Int /40" value={internalMarks} onChange={(e) => setInternalMarks(e.target.value)} />
        <input className="brutal-input" type="number" min="0" max="60" placeholder="Ext /60" value={externalMarks} onChange={(e) => setExternalMarks(e.target.value)} />
        <input className="brutal-input" type="number" step="0.5" min="0.5" max="10" placeholder="Credits" value={credits} onChange={(e) => setCredits(e.target.value)} />
        <button type="submit" className="brutal-btn brutal-btn-dark">Save Grade</button>
      </form>

      {data.records.length === 0 ? (
        <div className="glass-card text-center" style={{ padding: "2rem" }}><p style={{ fontWeight: 700 }}>No gradebook records entered yet.</p></div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="data-table" style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
            <thead>
              <tr style={{ borderBottom: "3px solid #000", fontFamily: "var(--font-brutal-mono)", fontSize: "0.75rem" }}>
                <th style={{ padding: "0.6rem" }}>STUDENT</th>
                <th style={{ padding: "0.6rem" }}>SEM</th>
                <th style={{ padding: "0.6rem" }}>SUBJECT</th>
                <th style={{ padding: "0.6rem" }}>INT</th>
                <th style={{ padding: "0.6rem" }}>EXT</th>
                <th style={{ padding: "0.6rem" }}>TOTAL</th>
                <th style={{ padding: "0.6rem" }}>GRADE</th>
              </tr>
            </thead>
            <tbody>
              {data.records.map((r) => (
                <tr key={r._id}>
                  <td><b>{r.student?.name || "—"}</b> ({r.student?.regNo})</td>
                  <td>{r.semesterNumber}</td>
                  <td>{r.subjectName}</td>
                  <td>{r.internalMarks}</td>
                  <td>{r.externalMarks}</td>
                  <td>{r.totalMarks}/{r.maxTotalMarks}</td>
                  <td><span className="badge badge-primary">{r.grade}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function TimetablePanel({ showBrutalAlert }) {
  const [entries, setEntries] = useState([]);
  const [conflicts, setConflicts] = useState([]);
  const [dayOfWeek, setDayOfWeek] = useState("Monday");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [subjectName, setSubjectName] = useState("");
  const [room, setRoom] = useState("");

  const load = async () => {
    try {
      const res = await apiClient.get("/faculty/timetable");
      setEntries(res.data?.entries || []);
      setConflicts(res.data?.conflicts || []);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to load timetable."));
    }
  };

  useEffect(() => { load(); }, []);

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post("/faculty/timetable", { dayOfWeek, startTime, endTime, subjectName, room });
      setSubjectName(""); setRoom("");
      load();
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Could not add timetable slot."));
    }
  };

  const remove = async (id) => {
    await apiClient.delete(`/faculty/timetable/${id}`);
    load();
  };

  return (
    <div className="dashboard-panel">
      <span className="mono-tag">// FACULTY TIMETABLE</span>
      <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: "1rem", textTransform: "none" }}>Weekly Schedule & Conflict Detection</h3>

      {conflicts.length > 0 && (
        <div className="glass-card" style={{ background: "var(--color-pink)", marginBottom: "1rem" }}>
          <b>⚠️ {conflicts.length} timetable conflict(s) detected!</b>
        </div>
      )}

      <form onSubmit={handleAdd} className="glass-card" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: "0.65rem", marginBottom: "1.5rem", alignItems: "end" }}>
        <select className="brutal-select" value={dayOfWeek} onChange={(e) => setDayOfWeek(e.target.value)}>
          {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d) => <option key={d}>{d}</option>)}
        </select>
        <input className="brutal-input" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
        <input className="brutal-input" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required />
        <input className="brutal-input" placeholder="Subject *" value={subjectName} onChange={(e) => setSubjectName(e.target.value)} required />
        <input className="brutal-input" placeholder="Room" value={room} onChange={(e) => setRoom(e.target.value)} />
        <button type="submit" className="brutal-btn brutal-btn-dark">+ Add Slot</button>
      </form>

      {entries.length === 0 ? (
        <div className="glass-card text-center" style={{ padding: "2rem" }}><p style={{ fontWeight: 700 }}>No classes scheduled yet.</p></div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: "0.75rem" }}>
          {entries.map((en) => (
            <div key={en._id} className="glass-card">
              <span className="badge badge-primary">{en.dayOfWeek}</span>
              <h4 style={{ margin: "0.4rem 0 0.2rem", textTransform: "none" }}>{en.subjectName}</h4>
              <p style={{ fontSize: "0.82rem", fontFamily: "var(--font-brutal-mono)" }}>{en.startTime} – {en.endTime} · {en.room || "TBD"}</p>
              <button className="brutal-btn" onClick={() => remove(en._id)} style={{ marginTop: "0.5rem", padding: "0.25rem 0.6rem", fontSize: "0.72rem", background: "var(--color-danger)", boxShadow: "none" }}>Remove</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
