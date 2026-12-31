import mongoose from "mongoose";

const counsellingRecordSchema = new mongoose.Schema(
  {
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    recordType: { type: String, enum: ["counselling", "parent_communication"], default: "counselling" },
    summary: { type: String, required: true, trim: true, maxlength: 2000 },
    actionTaken: { type: String, default: "", trim: true, maxlength: 1500 },
    outcome: { type: String, default: "", trim: true, maxlength: 1000 },
    followUpDate: { type: Date, default: null },
    channel: { type: String, enum: ["in_person", "email", "phone", "online", "report"], default: "in_person" },
    status: { type: String, enum: ["open", "in_progress", "resolved", "shared"], default: "open" }
  },
  { timestamps: true }
);

counsellingRecordSchema.index({ teacher: 1, recordType: 1, createdAt: -1 });
counsellingRecordSchema.index({ student: 1, createdAt: -1 });

export default mongoose.model("CounsellingRecord", counsellingRecordSchema);
