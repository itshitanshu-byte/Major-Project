import mongoose from "mongoose";

const taskSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    subjectName: { type: String, default: "", trim: true, maxlength: 140 },
    day: { type: String, default: "", trim: true, maxlength: 30 },
    durationMinutes: { type: Number, default: 60, min: 5, max: 600 },
    completed: { type: Boolean, default: false }
  },
  { _id: true }
);

const studyPlanSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    subjects: { type: [String], default: [] },
    dailyTasks: { type: [taskSchema], default: [] },
    weeklyGoals: { type: [String], default: [] },
    status: { type: String, enum: ["active", "completed", "archived"], default: "active" },
    startDate: { type: Date, default: Date.now },
    endDate: { type: Date, default: null }
  },
  { timestamps: true }
);

studyPlanSchema.index({ student: 1, status: 1 });

export default mongoose.model("StudyPlan", studyPlanSchema);
