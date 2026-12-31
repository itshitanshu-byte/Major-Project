import mongoose from "mongoose";

const announcementSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 180 },
    body: { type: String, required: true, trim: true, maxlength: 3000 },
    author: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    authorEmail: { type: String, default: "", trim: true },
    authorRole: { type: String, default: "", trim: true },
    targetRole: { type: String, enum: ["all", "student", "teacher"], default: "all" },
    branch: { type: String, default: "", trim: true },
    group: { type: String, default: "", trim: true },
    pinned: { type: Boolean, default: false }
  },
  { timestamps: true }
);

announcementSchema.index({ createdAt: -1, targetRole: 1 });

export default mongoose.model("Announcement", announcementSchema);
