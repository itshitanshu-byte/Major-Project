import mongoose from "mongoose";

const examinationSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, default: "", trim: true, maxlength: 2000 },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", default: null },
    subjectName: { type: String, default: "", trim: true, maxlength: 140 },
    semester: { type: mongoose.Schema.Types.ObjectId, ref: "Semester", default: null },
    semesterNumber: { type: Number, default: null, min: 1, max: 12 },
    durationMinutes: { type: Number, required: true, min: 1, max: 360, default: 60 },
    totalMarks: { type: Number, required: true, min: 1, max: 1000, default: 100 },
    passingMarks: { type: Number, default: 40, min: 0, max: 1000 },
    questions: [{ type: mongoose.Schema.Types.ObjectId, ref: "Question" }],
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    branch: { type: String, default: "", trim: true, maxlength: 40 },
    group: { type: String, default: "", trim: true, maxlength: 20 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    status: { type: String, enum: ["draft", "scheduled", "active", "completed", "cancelled"], default: "scheduled" }
  },
  { timestamps: true }
);

examinationSchema.index({ subject: 1, status: 1 });
examinationSchema.index({ startDate: 1, endDate: 1 });

export default mongoose.model("Examination", examinationSchema);
