import mongoose from "mongoose";

const lessonPlanSchema = new mongoose.Schema(
  {
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", required: true },
    subjectName: { type: String, required: true, trim: true, maxlength: 140 },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    unit: { type: String, default: "", trim: true, maxlength: 120 },
    objectives: { type: [String], default: [] },
    scheduledDate: { type: Date, required: true },
    durationMinutes: { type: Number, default: 60, min: 10, max: 300 },
    notes: { type: String, default: "", trim: true, maxlength: 2000 },
    branch: { type: String, default: "", trim: true },
    group: { type: String, default: "", trim: true },
    status: { type: String, enum: ["planned", "in_progress", "completed", "cancelled"], default: "planned" },
    completedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

lessonPlanSchema.index({ teacher: 1, scheduledDate: 1 });
lessonPlanSchema.index({ teacher: 1, subjectName: 1 });

export default mongoose.model("LessonPlan", lessonPlanSchema);
