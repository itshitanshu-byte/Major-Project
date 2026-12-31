import mongoose from "mongoose";

const submissionSchema = new mongoose.Schema(
  {
    assignment: { type: mongoose.Schema.Types.ObjectId, ref: "Assignment", required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    content: { type: String, default: "", trim: true, maxlength: 10000 },
    file: { type: mongoose.Schema.Types.ObjectId, ref: "UploadedFile", default: null },
    submittedAt: { type: Date, default: Date.now },
    marks: { type: Number, default: null, min: 0 },
    feedback: { type: String, default: "", trim: true, maxlength: 2000 },
    evaluationStatus: { type: String, enum: ["submitted", "evaluated", "late", "resubmission_requested"], default: "submitted" },
    evaluatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", default: null },
    evaluatedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

submissionSchema.index({ assignment: 1, student: 1 }, { unique: true });
submissionSchema.index({ student: 1, submittedAt: -1 });

export default mongoose.model("Submission", submissionSchema);
