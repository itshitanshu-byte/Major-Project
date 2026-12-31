import mongoose from "mongoose";

const answerEvaluationSchema = new mongoose.Schema(
  {
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", default: null },
    studentRegNo: { type: String, default: "", trim: true, maxlength: 40 },
    subjectName: { type: String, required: true, trim: true, maxlength: 140 },
    questionText: { type: String, required: true, trim: true, maxlength: 2000 },
    referenceAnswer: { type: String, required: true, trim: true, maxlength: 4000 },
    rubric: { type: String, default: "", trim: true, maxlength: 2000 },
    studentAnswer: { type: String, required: true, trim: true, maxlength: 5000 },
    maxMarks: { type: Number, required: true, min: 1, max: 100, default: 10 },
    aiSuggestedMarks: { type: Number, default: null, min: 0 },
    aiFeedback: { type: String, default: "", trim: true, maxlength: 3000 },
    missingConcepts: { type: [String], default: [] },
    aiProvider: { type: String, default: "none", trim: true },
    finalMarks: { type: Number, default: null, min: 0 },
    teacherFeedback: { type: String, default: "", trim: true, maxlength: 3000 },
    status: { type: String, enum: ["pending_approval", "approved"], default: "pending_approval" },
    approvedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

answerEvaluationSchema.index({ teacher: 1, status: 1, createdAt: -1 });

export default mongoose.model("AnswerEvaluation", answerEvaluationSchema);
