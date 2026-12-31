import mongoose from "mongoose";

const paperQuestionSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    type: { type: String, enum: ["mcq", "descriptive", "true_false"], default: "mcq" },
    options: { type: [String], default: [] },
    correctAnswer: { type: String, default: "", trim: true, maxlength: 2000 },
    marks: { type: Number, required: true, min: 0.5, max: 100, default: 2 },
    difficulty: { type: String, enum: ["easy", "medium", "hard"], default: "medium" }
  },
  { _id: true }
);

const questionPaperSchema = new mongoose.Schema(
  {
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", required: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    subjectName: { type: String, required: true, trim: true, maxlength: 140 },
    topic: { type: String, default: "", trim: true, maxlength: 200 },
    difficulty: { type: String, enum: ["easy", "medium", "hard", "mixed"], default: "mixed" },
    totalMarks: { type: Number, required: true, min: 1, max: 500, default: 50 },
    questions: { type: [paperQuestionSchema], default: [] },
    source: { type: String, enum: ["ai", "manual", "fallback"], default: "manual" },
    status: { type: String, enum: ["draft", "approved", "saved_to_bank"], default: "draft" },
    approvedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

questionPaperSchema.index({ teacher: 1, status: 1, createdAt: -1 });

export default mongoose.model("QuestionPaper", questionPaperSchema);
