import mongoose from "mongoose";

const assignmentSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, default: "", trim: true, maxlength: 3000 },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", default: null },
    subjectName: { type: String, default: "", trim: true, maxlength: 140 },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", required: true },
    branch: { type: String, default: "", trim: true, maxlength: 40 },
    group: { type: String, default: "", trim: true, maxlength: 20 },
    assignedStudents: [{ type: mongoose.Schema.Types.ObjectId, ref: "Student" }],
    deadline: { type: Date, required: true },
    attachments: [{ type: mongoose.Schema.Types.ObjectId, ref: "UploadedFile" }],
    maxMarks: { type: Number, required: true, min: 1, max: 1000, default: 100 },
    status: { type: String, enum: ["draft", "published", "closed", "archived"], default: "published" }
  },
  { timestamps: true }
);

assignmentSchema.index({ teacher: 1, deadline: -1 });
assignmentSchema.index({ subject: 1, status: 1 });
assignmentSchema.index({ branch: 1, group: 1 });

export default mongoose.model("Assignment", assignmentSchema);
