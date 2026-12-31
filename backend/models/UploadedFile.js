import mongoose from "mongoose";

const uploadedFileSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    category: {
      type: String,
      enum: ["assignment_submission", "profile_image", "certificate", "project_document", "academic_document"],
      required: true
    },
    originalName: { type: String, required: true, trim: true, maxlength: 255 },
    storedName: { type: String, required: true, unique: true, trim: true },
    mimeType: { type: String, required: true, trim: true, maxlength: 120 },
    size: { type: Number, required: true, min: 1 },
    allowedRoles: { type: [String], default: ["student", "teacher", "department_admin", "super_admin"] }
  },
  { timestamps: true }
);

uploadedFileSchema.index({ owner: 1, category: 1 });

export default mongoose.model("UploadedFile", uploadedFileSchema);
