import React, { useEffect, useState } from "react";
import { apiClient, extractErrorMessage } from "../../utils/api";

export default function NotificationsTab({ showBrutalAlert }) {
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get("/notifications");
      setItems(res.data?.data || []);
      setUnreadCount(res.data?.unreadCount || 0);
    } catch (err) {
      showBrutalAlert?.(extractErrorMessage(err, "Failed to load notifications."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id) => {
    await apiClient.put(`/notifications/${id}/read`);
    load();
  };

  const markAllRead = async () => {
    await apiClient.put("/notifications/read-all");
    load();
  };

  return (
    <div className="dashboard-panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem", marginBottom: "1.25rem" }}>
        <div>
          <span className="mono-tag">// NOTIFICATIONS & REMINDERS</span>
          <h3 style={{ fontSize: "1.8rem", marginTop: "0.25rem", marginBottom: 0, textTransform: "none" }}>
            Notification Centre ({unreadCount} unread)
          </h3>
        </div>
        {unreadCount > 0 && (
          <button className="brutal-btn" onClick={markAllRead} style={{ background: "var(--color-yellow)", fontSize: "0.8rem", padding: "0.4rem 0.9rem" }}>
            Mark All Read
          </button>
        )}
      </div>

      {loading ? (
        <p style={{ color: "var(--text-muted)" }}>Loading notifications...</p>
      ) : items.length === 0 ? (
        <div className="glass-card text-center" style={{ padding: "2rem" }}>
          <p style={{ fontWeight: 700 }}>You're all caught up — no notifications yet.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {items.map((n) => (
            <div key={n._id} className="glass-card" style={{ background: n.read ? "#fff" : "#fefce8", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem" }}>
              <div>
                <p style={{ fontWeight: 800, margin: 0 }}>{n.title}</p>
                <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginTop: "0.2rem" }}>{n.message}</p>
                <p style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginTop: "0.2rem" }}>{new Date(n.createdAt).toLocaleString()}</p>
              </div>
              {!n.read && (
                <button className="brutal-btn" onClick={() => markRead(n._id)} style={{ fontSize: "0.75rem", padding: "0.3rem 0.7rem", background: "var(--color-green)" }}>
                  Mark Read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
