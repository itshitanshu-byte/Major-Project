import mongoose from "mongoose";

const aiReportSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    reportType: {
      type: String,
      enum: ["advisor", "weakness", "study_plan", "quiz", "doubt", "notes", "exam_prep", "career", "interview", "performance"],
      required: true,
      default: "performance"
    },
    inputDataRef: { type: String, default: "", trim: true, maxlength: 300 },
    analysis: { type: String, default: "", maxlength: 20000 },
    recommendations: { type: [String], default: [] },
    provider: { type: String, default: "local-engine", trim: true, maxlength: 80 },
    model: { type: String, default: "", trim: true, maxlength: 120 },
    status: { type: String, enum: ["completed", "fallback", "failed"], default: "completed" },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
  },
  { timestamps: true }
);

aiReportSchema.index({ student: 1, reportType: 1, createdAt: -1 });

export default mongoose.model("AIReport", aiReportSchema);
