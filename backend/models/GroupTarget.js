import mongoose from "mongoose";

const groupTargetSchema = new mongoose.Schema(
  {
    groupKey: { type: String, required: true, unique: true, trim: true, maxlength: 220 },
    target: { type: Number, required: true, min: 1, max: 500 },
    updatedBy: { type: String, default: "", trim: true }
  },
  {
    timestamps: true
  }
);

export default mongoose.model("GroupTarget", groupTargetSchema);
