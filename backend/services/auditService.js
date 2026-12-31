import AuditLog from "../models/AuditLog.js";

export async function logAudit({ req, user = null, action, resource, resourceId = "", metadata = {} }) {
  try {
    await AuditLog.create({
      user: user?.userId || user?.id || req?.user?.userId || null,
      actorEmail: user?.email || req?.user?.email || "",
      actorRole: user?.role || req?.user?.role || "",
      action,
      resource,
      resourceId: resourceId ? String(resourceId) : "",
      metadata,
      ipAddress: req?.ip || req?.socket?.remoteAddress || ""
    });
  } catch (err) {
    console.warn("[AUDIT LOG ERROR]", err.message);
  }
}
