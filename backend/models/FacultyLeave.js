import mongoose from "mongoose";

const facultyLeaveSchema = new mongoose.Schema(
  {
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", required: true },
    teacherName: { type: String, required: true, trim: true },
    leaveType: { type: String, enum: ["casual", "sick", "earned", "academic", "emergency"], default: "casual" },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    reason: { type: String, required: true, trim: true, maxlength: 1000 },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    reviewedBy: { type: String, default: "", trim: true },
    reviewNote: { type: String, default: "", trim: true, maxlength: 500 },
    reviewedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

facultyLeaveSchema.index({ teacher: 1, createdAt: -1 });
facultyLeaveSchema.index({ status: 1 });

export default mongoose.model("FacultyLeave", facultyLeaveSchema);
