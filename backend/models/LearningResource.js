import mongoose from "mongoose";

const learningResourceSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, default: "", trim: true, maxlength: 1000 },
    type: { type: String, enum: ["notes", "pdf", "video", "link", "slides"], default: "notes" },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", default: null },
    subjectName: { type: String, default: "", trim: true, maxlength: 140 },
    url: { type: String, default: "", trim: true, maxlength: 500 },
    file: { type: mongoose.Schema.Types.ObjectId, ref: "UploadedFile", default: null },
    branch: { type: String, default: "", trim: true, maxlength: 40 },
    semester: { type: Number, default: null, min: 1, max: 12 },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
  },
  { timestamps: true }
);

learningResourceSchema.index({ subjectName: 1, type: 1, createdAt: -1 });

export default mongoose.model("LearningResource", learningResourceSchema);
