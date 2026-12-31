import mongoose from "mongoose";

const questionSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    type: { type: String, enum: ["mcq", "descriptive", "true_false"], default: "mcq" },
    options: { type: [String], default: [] },
    correctAnswer: { type: String, required: true, trim: true, maxlength: 2000, select: false },
    explanation: { type: String, default: "", trim: true, maxlength: 1500 },
    marks: { type: Number, required: true, min: 0.5, max: 100, default: 1 },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", default: null },
    subjectName: { type: String, default: "", trim: true, maxlength: 140 },
    difficulty: { type: String, enum: ["easy", "medium", "hard"], default: "medium" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
  },
  { timestamps: true }
);

questionSchema.index({ subject: 1, difficulty: 1, type: 1 });

export default mongoose.model("Question", questionSchema);
