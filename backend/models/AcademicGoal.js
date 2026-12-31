import mongoose from "mongoose";

const progressEntrySchema = new mongoose.Schema(
  {
    value: { type: Number, required: true, min: 0 },
    note: { type: String, default: "", trim: true, maxlength: 200 },
    recordedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const academicGoalSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, default: "", trim: true, maxlength: 1000 },
    category: {
      type: String,
      enum: ["cgpa", "subject", "course", "attendance", "certification", "exam", "other"],
      default: "other"
    },
    targetValue: { type: Number, required: true, min: 1 },
    currentValue: { type: Number, default: 0, min: 0 },
    unit: { type: String, default: "%", trim: true, maxlength: 20 },
    deadline: { type: Date, default: null },
    status: { type: String, enum: ["active", "completed", "paused"], default: "active" },
    progressHistory: { type: [progressEntrySchema], default: [] }
  },
  { timestamps: true }
);

academicGoalSchema.index({ student: 1, status: 1, deadline: 1 });

export default mongoose.model("AcademicGoal", academicGoalSchema);
