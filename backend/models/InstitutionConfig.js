import mongoose from "mongoose";
import { DEFAULT_GRADING_RULES } from "../services/academicCalcService.js";

const institutionConfigSchema = new mongoose.Schema(
  {
    key: { type: String, unique: true, default: "default" },
    institutionName: { type: String, default: "C. V. Raman Global University", trim: true },
    academicYear: { type: String, default: "2025-26", trim: true },
    minAttendancePercentage: { type: Number, default: 75, min: 0, max: 100 },
    passingPercentage: { type: Number, default: 40, min: 0, max: 100 },
    gradingRules: { type: [mongoose.Schema.Types.Mixed], default: DEFAULT_GRADING_RULES },
    updatedBy: { type: String, default: "", trim: true }
  },
  { timestamps: true }
);

export default mongoose.model("InstitutionConfig", institutionConfigSchema);
