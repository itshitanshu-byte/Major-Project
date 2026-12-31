import mongoose from "mongoose";

const semesterSchema = new mongoose.Schema(
  {
    number: { type: Number, required: true, min: 1, max: 12 },
    academicYear: { type: String, required: true, trim: true, maxlength: 20 },
    startDate: { type: Date, default: null },
    endDate: { type: Date, default: null },
    department: { type: mongoose.Schema.Types.ObjectId, ref: "Department", default: null },
    status: { type: String, enum: ["upcoming", "active", "completed", "archived"], default: "active" }
  },
  { timestamps: true }
);

semesterSchema.index({ number: 1, academicYear: 1, department: 1 }, { unique: true });
semesterSchema.index({ status: 1 });

export default mongoose.model("Semester", semesterSchema);
