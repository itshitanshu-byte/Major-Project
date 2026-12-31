import mongoose from "mongoose";

const gradeRuleSchema = new mongoose.Schema(
  {
    grade: { type: String, required: true, trim: true },
    minPercentage: { type: Number, required: true, min: 0, max: 100 },
    gradePoints: { type: Number, required: true, min: 0, max: 10 }
  },
  { _id: false }
);

const subjectSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 140 },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 30 },
    credits: { type: Number, required: true, min: 0.5, max: 20, default: 3 },
    semester: { type: Number, required: true, min: 1, max: 12 },
    department: { type: mongoose.Schema.Types.ObjectId, ref: "Department", default: null },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", default: null },
    maxInternalMarks: { type: Number, default: 40, min: 0, max: 100 },
    maxExternalMarks: { type: Number, default: 60, min: 0, max: 200 },
    passingPercentage: { type: Number, default: 40, min: 0, max: 100 },
    gradingRules: { type: [gradeRuleSchema], default: [] },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

subjectSchema.index({ department: 1, semester: 1 });
subjectSchema.index({ teacher: 1 });
subjectSchema.index({ name: "text", code: "text" });

export default mongoose.model("Subject", subjectSchema);
