import mongoose from "mongoose";

const academicRecordSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    semester: { type: mongoose.Schema.Types.ObjectId, ref: "Semester", default: null },
    semesterNumber: { type: Number, required: true, min: 1, max: 12 },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", default: null },
    subjectName: { type: String, required: true, trim: true, maxlength: 140 },
    subjectCode: { type: String, default: "", trim: true, maxlength: 30 },
    academicYear: { type: String, required: true, trim: true, maxlength: 20 },
    internalMarks: { type: Number, default: 0, min: 0 },
    externalMarks: { type: Number, default: 0, min: 0 },
    maxInternalMarks: { type: Number, default: 40, min: 0 },
    maxExternalMarks: { type: Number, default: 60, min: 0 },
    totalMarks: { type: Number, required: true, min: 0 },
    maxTotalMarks: { type: Number, required: true, min: 1, default: 100 },
    percentage: { type: Number, required: true, min: 0, max: 100 },
    grade: { type: String, required: true, trim: true, maxlength: 5 },
    gradePoints: { type: Number, required: true, min: 0, max: 10 },
    credits: { type: Number, required: true, min: 0.5, max: 20, default: 3 },
    sgpa: { type: Number, default: null, min: 0, max: 10 },
    resultStatus: { type: String, enum: ["pass", "fail", "absent", "incomplete"], default: "pass" },
    remarks: { type: String, default: "", trim: true, maxlength: 300 },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
  },
  { timestamps: true }
);

academicRecordSchema.index({ student: 1, semesterNumber: 1, academicYear: 1 });
academicRecordSchema.index({ student: 1, subjectCode: 1, semesterNumber: 1, academicYear: 1 });
academicRecordSchema.index({ subject: 1 });

export default mongoose.model("AcademicRecord", academicRecordSchema);
