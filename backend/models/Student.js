import mongoose from "mongoose";

const subjectScoreSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    score: { type: Number, required: true, min: 0, max: 100 },
    credits: { type: Number, default: 3, min: 0.5, max: 20 }
  },
  { _id: false }
);

const semesterBlockSchema = new mongoose.Schema(
  {
    sem: { type: Number, required: true, min: 1, max: 12 },
    subjects: { type: [subjectScoreSchema], default: [] }
  },
  { _id: false }
);

const weakSubjectSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    score: { type: Number, required: true, min: 0, max: 100 },
    reason: { type: String, required: true, trim: true, maxlength: 200 }
  },
  { _id: false }
);

const projectSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, default: "", trim: true, maxlength: 1000 },
    techStack: { type: [String], default: [] },
    repoUrl: { type: String, default: "", trim: true },
    demoUrl: { type: String, default: "", trim: true },
    documentFileId: { type: String, default: "" }
  },
  { _id: true }
);

const certificationSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 140 },
    issuer: { type: String, default: "", trim: true, maxlength: 120 },
    issuedDate: { type: Date, default: null },
    credentialUrl: { type: String, default: "", trim: true },
    fileId: { type: String, default: "" }
  },
  { _id: true }
);

const internshipSchema = new mongoose.Schema(
  {
    company: { type: String, required: true, trim: true, maxlength: 140 },
    role: { type: String, required: true, trim: true, maxlength: 120 },
    duration: { type: String, default: "", trim: true, maxlength: 80 },
    description: { type: String, default: "", trim: true, maxlength: 1000 }
  },
  { _id: true }
);

const studentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    regNo: { type: String, required: true, unique: true, trim: true, maxlength: 40 },
    college: { type: String, required: true, trim: true, maxlength: 150 },
    department: { type: mongoose.Schema.Types.ObjectId, ref: "Department", default: null },
    branch: { type: String, required: true, trim: true, maxlength: 40 },
    group: { type: String, required: true, trim: true, maxlength: 20 },
    currentSemester: { type: Number, default: 1, min: 1, max: 12 },
    admissionYear: { type: Number, default: null, min: 1990, max: 2100 },
    phone: { type: String, default: "", trim: true, maxlength: 25 },
    academicStatus: { type: String, enum: ["active", "graduated", "probation", "inactive"], default: "active" },
    skills: { type: [String], default: [] },
    programmingLanguages: { type: [String], default: [] },
    softSkills: { type: [String], default: [] },
    internships: { type: [internshipSchema], default: [] },
    achievements: { type: [String], default: [] },
    bio: { type: String, default: "", trim: true, maxlength: 1200 },
    headline: { type: String, default: "", trim: true, maxlength: 160 },
    githubUrl: { type: String, default: "", trim: true, maxlength: 300 },
    linkedinUrl: { type: String, default: "", trim: true, maxlength: 300 },
    careerGoal: { type: String, default: "", trim: true, maxlength: 100 },
    projects: { type: [projectSchema], default: [] },
    certifications: { type: [certificationSchema], default: [] },
    timeline: {
      tenth: { type: Boolean, default: true },
      twelfth: { type: Boolean, default: false },
      diploma: { type: Boolean, default: false },
      btech: { type: Boolean, default: true }
    },
    marks: {
      tenth: {
        board: { type: String, default: "", trim: true, maxlength: 80 },
        score: { type: Number, default: null, min: 0, max: 100 }
      },
      twelfth: {
        board: { type: String, default: "", trim: true, maxlength: 80 },
        score: { type: Number, default: null, min: 0, max: 100 }
      },
      diploma: {
        stream: { type: String, default: "", trim: true, maxlength: 100 },
        score: { type: Number, default: null, min: 0, max: 100 },
        weak: { type: String, default: "", trim: true, maxlength: 300 }
      },
      btech: { type: [semesterBlockSchema], default: [] }
    },
    cgpa: { type: Number, default: 0, min: 0, max: 10 },
    weakSubjects: { type: [weakSubjectSchema], default: [] }
  },
  { timestamps: true }
);

studentSchema.index({ college: 1, branch: 1, group: 1 });
studentSchema.index({ department: 1, branch: 1 });
studentSchema.index({ user: 1 });
studentSchema.index({ cgpa: -1 });
studentSchema.index({ name: "text", regNo: "text" });

export default mongoose.model("Student", studentSchema);
