import mongoose from "mongoose";

const answerSchema = new mongoose.Schema(
  {
    question: { type: mongoose.Schema.Types.ObjectId, ref: "Question", required: true },
    answer: { type: String, default: "", trim: true, maxlength: 5000 },
    isCorrect: { type: Boolean, default: null },
    marksAwarded: { type: Number, default: 0, min: 0 }
  },
  { _id: false }
);

const quizAttemptSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    examination: { type: mongoose.Schema.Types.ObjectId, ref: "Examination", required: true },
    answers: { type: [answerSchema], default: [] },
    score: { type: Number, default: 0, min: 0 },
    totalMarks: { type: Number, default: 0, min: 0 },
    percentage: { type: Number, default: 0, min: 0, max: 100 },
    startedAt: { type: Date, default: Date.now },
    submittedAt: { type: Date, default: null },
    evaluationStatus: { type: String, enum: ["in_progress", "pending_review", "evaluated"], default: "in_progress" }
  },
  { timestamps: true }
);

quizAttemptSchema.index({ student: 1, examination: 1 });
quizAttemptSchema.index({ examination: 1, score: -1 });

export default mongoose.model("QuizAttempt", quizAttemptSchema);
