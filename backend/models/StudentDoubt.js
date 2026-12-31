import mongoose from "mongoose";

const studentDoubtSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", default: null },
    studentName: { type: String, required: true, trim: true, maxlength: 120 },
    studentRegNo: { type: String, default: "", trim: true, maxlength: 40 },
    subjectName: { type: String, required: true, trim: true, maxlength: 140 },
    topic: { type: String, default: "", trim: true, maxlength: 160 },
    question: { type: String, required: true, trim: true, maxlength: 2000 },
    branch: { type: String, default: "", trim: true, maxlength: 40 },
    group: { type: String, default: "", trim: true, maxlength: 20 },
    answer: { type: String, default: "", trim: true, maxlength: 3000 },
    answeredBy: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", default: null },
    answeredAt: { type: Date, default: null },
    status: { type: String, enum: ["open", "resolved"], default: "open" }
  },
  { timestamps: true }
);

studentDoubtSchema.index({ branch: 1, group: 1, status: 1, createdAt: -1 });

export default mongoose.model("StudentDoubt", studentDoubtSchema);
