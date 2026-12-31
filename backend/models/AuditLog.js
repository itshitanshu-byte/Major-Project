import mongoose from "mongoose";

const auditLogSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    actorEmail: { type: String, default: "", trim: true, maxlength: 254 },
    actorRole: { type: String, default: "", trim: true, maxlength: 40 },
    action: { type: String, required: true, trim: true, maxlength: 120 },
    resource: { type: String, required: true, trim: true, maxlength: 80 },
    resourceId: { type: String, default: "", trim: true, maxlength: 120 },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    ipAddress: { type: String, default: "", trim: true, maxlength: 80 }
  },
  { timestamps: true }
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ user: 1, createdAt: -1 });
auditLogSchema.index({ resource: 1, action: 1 });

export default mongoose.model("AuditLog", auditLogSchema);
