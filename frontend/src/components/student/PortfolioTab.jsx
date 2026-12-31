import React, { useEffect, useState } from "react";
import { apiClient, extractErrorMessage } from "../../utils/api";

export default function PortfolioTab({ student, showBrutalAlert }) {
  const [profile, setProfile] = useState(student);
  const [editing, setEditing] = useState(false);
  const [headline, setHeadline] = useState("");
  const [bio, setBio] = useState("");
  const [skillsText, setSkillsText] = useState("");
  const [langsText, setLangsText] = useState("");
  const [githubUrl, setGithubUrl] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [achievementsText, setAchievementsText] = useState("");

  const syncForm = (p) => {
    setProfile(p);
    setHeadline(p?.headline || "");
    setBio(p?.bio || "");
    setSkillsText((p?.skills || []).join(", "));
    setLangsText((p?.programmingLanguages || []).join(", "));
    setGithubUrl(p?.githubUrl || "");
    setLinkedinUrl(p?.linkedinUrl || "");
    setAchievementsText((p?.achievements || []).join("\n"));
  };

  useEffect(() => {
    apiClient
      .get("/students/profile")
      .then((res) => syncForm(res.data))
      .catch(() => syncForm(student));
  }, [student]);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.patch("/students/portfolio", {
        headline,
        bio,
        githubUrl,
        linkedinUrl,
        skills: skillsText.split(",").map((s) => s.trim()).filter(Boolean),
        programmingLanguages: langsText.split(",").map((s) => s.trim()).filter(Boolean),
        achievements: achievementsText.split("\n").map((s) => s.trim()).filter(Boolean)
      });
      syncForm(res.data);
      setEditing(false);
      showBrutalAlert?.("Portfolio saved to database.");
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to update portfolio."));
    }
  };

  return (
    <div className="dashboard-panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem", marginBottom: "1.25rem" }}>
        <div>
          <span className="mono-tag">// DIGITAL PORTFOLIO & RESUME</span>
          <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: 0, textTransform: "none" }}>
            Student Digital Portfolio
          </h3>
        </div>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button className="brutal-btn" onClick={() => setEditing(!editing)} style={{ background: "var(--color-yellow)", fontSize: "0.8rem", padding: "0.45rem 0.9rem" }}>
            {editing ? "Preview" : "Edit Portfolio"}
          </button>
          <button className="brutal-btn brutal-btn-dark" onClick={() => window.print()} style={{ fontSize: "0.8rem", padding: "0.45rem 0.9rem" }}>
            Export PDF / Print
          </button>
        </div>
      </div>

      {editing ? (
        <form onSubmit={handleSave} className="glass-card" style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
          <div>
            <label className="brutal-label">Headline</label>
            <input className="brutal-input" value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="Aspiring Full Stack Engineer | B.Tech CSE" />
          </div>
          <div>
            <label className="brutal-label">Bio / Introduction</label>
            <textarea className="brutal-input" rows={3} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Tell recruiters about your interests and strengths..." />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
            <div>
              <label className="brutal-label">Technical Skills (comma-separated)</label>
              <input className="brutal-input" value={skillsText} onChange={(e) => setSkillsText(e.target.value)} placeholder="React, Node.js, SQL, Git" />
            </div>
            <div>
              <label className="brutal-label">Programming Languages (comma-separated)</label>
              <input className="brutal-input" value={langsText} onChange={(e) => setLangsText(e.target.value)} placeholder="JavaScript, Python, Java" />
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
            <div>
              <label className="brutal-label">GitHub URL</label>
              <input className="brutal-input" value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} placeholder="https://github.com/username" />
            </div>
            <div>
              <label className="brutal-label">LinkedIn URL</label>
              <input className="brutal-input" value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} placeholder="https://linkedin.com/in/username" />
            </div>
          </div>
          <div>
            <label className="brutal-label">Achievements (one per line)</label>
            <textarea className="brutal-input" rows={3} value={achievementsText} onChange={(e) => setAchievementsText(e.target.value)} />
          </div>
          <button type="submit" className="brutal-btn brutal-btn-dark" style={{ alignSelf: "flex-start" }}>Save Portfolio</button>
        </form>
      ) : (
        <div className="glass-card" style={{ background: "#fff" }}>
          <h2 style={{ margin: 0, textTransform: "none" }}>{profile?.name}</h2>
          <p style={{ fontWeight: 700, color: "var(--text-secondary)", marginTop: "0.25rem" }}>
            {profile?.headline || `${profile?.branch} Student · ${profile?.college}`}
          </p>
          <p style={{ fontSize: "0.85rem", fontFamily: "var(--font-brutal-mono)", color: "var(--text-muted)", marginTop: "0.25rem" }}>
            Reg No: {profile?.regNo} · CGPA: {Number(profile?.cgpa || 0).toFixed(2)}
          </p>
          {profile?.bio && <p style={{ marginTop: "0.9rem", lineHeight: 1.5 }}>{profile.bio}</p>}

          {(profile?.githubUrl || profile?.linkedinUrl) && (
            <div style={{ display: "flex", gap: "0.75rem", marginTop: "0.9rem" }}>
              {profile.githubUrl && <a href={profile.githubUrl} target="_blank" rel="noopener noreferrer" className="badge badge-primary">GitHub ↗</a>}
              {profile.linkedinUrl && <a href={profile.linkedinUrl} target="_blank" rel="noopener noreferrer" className="badge badge-secondary">LinkedIn ↗</a>}
            </div>
          )}

          <div style={{ marginTop: "1.25rem" }}>
            <h4 style={{ textTransform: "none", marginBottom: "0.5rem" }}>Technical Skills & Languages</h4>
            {[...(profile?.skills || []), ...(profile?.programmingLanguages || [])].length === 0 ? (
              <p style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>No skills declared yet. Click Edit Portfolio to add yours.</p>
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                {[...(profile?.skills || []), ...(profile?.programmingLanguages || [])].map((s, i) => (
                  <span key={i} className="badge" style={{ background: "var(--color-yellow)", color: "#000", border: "1.5px solid #000" }}>{s}</span>
                ))}
              </div>
            )}
          </div>

          {(profile?.achievements || []).length > 0 && (
            <div style={{ marginTop: "1.25rem" }}>
              <h4 style={{ textTransform: "none", marginBottom: "0.5rem" }}>Achievements</h4>
              <ul style={{ paddingLeft: "1.2rem" }}>
                {profile.achievements.map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
