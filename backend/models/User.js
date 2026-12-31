import mongoose from "mongoose";

export const USER_ROLES = ["student", "teacher", "department_admin", "super_admin"];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    password: { type: String, required: true, select: false },
    role: { type: String, enum: USER_ROLES, required: true, default: "student" },
    status: { type: String, enum: ["active", "pending", "suspended", "rejected"], default: "active" },
    profileImage: { type: String, default: "", trim: true },
    refreshTokenHash: { type: String, default: null, select: false },
    department: { type: mongoose.Schema.Types.ObjectId, ref: "Department", default: null },
    lastLoginAt: { type: Date, default: null }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.password;
        delete ret.refreshTokenHash;
        return ret;
      }
    },
    toObject: {
      transform(_doc, ret) {
        delete ret.password;
        delete ret.refreshTokenHash;
        return ret;
      }
    }
  }
);

userSchema.index({ role: 1, status: 1 });
userSchema.index({ department: 1 });

export default mongoose.model("User", userSchema);
