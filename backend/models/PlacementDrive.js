import mongoose from "mongoose";

const applicationSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    status: { type: String, enum: ["applied", "shortlisted", "interviewed", "selected", "rejected"], default: "applied" },
    notes: { type: String, default: "", trim: true, maxlength: 500 },
    appliedAt: { type: Date, default: Date.now }
  },
  { _id: true }
);

const placementDriveSchema = new mongoose.Schema(
  {
    companyName: { type: String, required: true, trim: true, maxlength: 140 },
    roleTitle: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, default: "", trim: true, maxlength: 2000 },
    packageCtc: { type: String, default: "", trim: true, maxlength: 80 },
    minCgpa: { type: Number, default: 6.0, min: 0, max: 10 },
    eligibleBranches: { type: [String], default: [] },
    deadline: { type: Date, required: true },
    status: { type: String, enum: ["open", "closed", "completed"], default: "open" },
    applications: { type: [applicationSchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
  },
  { timestamps: true }
);

placementDriveSchema.index({ status: 1, deadline: 1 });

export default mongoose.model("PlacementDrive", placementDriveSchema);
