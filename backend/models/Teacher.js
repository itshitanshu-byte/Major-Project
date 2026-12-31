import mongoose from "mongoose";

const assignedClassSchema = new mongoose.Schema(
  {
    branch: { type: String, required: true, trim: true },
    group: { type: String, required: true, trim: true },
    semester: { type: Number, default: null, min: 1, max: 12 }
  },
  { _id: false }
);

const teacherSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    employeeId: { type: String, default: undefined, unique: true, sparse: true, trim: true, maxlength: 40 },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    password: { type: String, required: true, select: false },
    college: { type: String, required: true, trim: true, maxlength: 150 },
    department: { type: mongoose.Schema.Types.ObjectId, ref: "Department", default: null },
    designation: { type: String, default: "Assistant Professor", trim: true, maxlength: 100 },
    branch: { type: String, required: true, trim: true, maxlength: 40 },
    group: { type: String, required: true, trim: true, maxlength: 20 },
    subjectsHandled: [{ type: mongoose.Schema.Types.ObjectId, ref: "Subject" }],
    assignedClasses: { type: [assignedClassSchema], default: [] },
    qualifications: { type: String, default: "", trim: true, maxlength: 300 },
    experienceYears: { type: Number, default: 0, min: 0, max: 60 },
    certifications: { type: [String], default: [] },
    researchInterests: { type: [String], default: [] },
    publications: {
      type: [
        {
          title: { type: String, required: true, trim: true, maxlength: 240 },
          venue: { type: String, default: "", trim: true, maxlength: 160 },
          year: { type: Number, default: null },
          link: { type: String, default: "", trim: true, maxlength: 300 }
        }
      ],
      default: []
    },
    researchProjects: {
      type: [
        {
          title: { type: String, required: true, trim: true, maxlength: 200 },
          status: { type: String, default: "ongoing", trim: true, maxlength: 40 },
          description: { type: String, default: "", trim: true, maxlength: 800 }
        }
      ],
      default: []
    },
    conferences: { type: [String], default: [] },
    achievements: { type: [String], default: [] },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.password;
        return ret;
      }
    },
    toObject: {
      transform(_doc, ret) {
        delete ret.password;
        return ret;
      }
    }
  }
);

teacherSchema.index({ status: 1 });
teacherSchema.index({ college: 1, branch: 1, group: 1 });
teacherSchema.index({ department: 1 });
teacherSchema.index({ user: 1 });
teacherSchema.index({ name: "text", email: "text" });

export default mongoose.model("Teacher", teacherSchema);
