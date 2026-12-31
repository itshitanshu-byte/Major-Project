import mongoose from "mongoose";

const syllabusTopicSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    unit: { type: String, required: true, trim: true, maxlength: 120 },
    hours: { type: Number, default: 2, min: 0.5, max: 50 },
    completed: { type: Boolean, default: false },
    completedAt: { type: Date, default: null }
  },
  { _id: true }
);

const syllabusSchema = new mongoose.Schema(
  {
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", required: true },
    subjectName: { type: String, required: true, trim: true, maxlength: 140 },
    subjectCode: { type: String, default: "", trim: true, maxlength: 30 },
    semester: { type: Number, default: null, min: 1, max: 12 },
    branch: { type: String, default: "", trim: true, maxlength: 40 },
    topics: { type: [syllabusTopicSchema], default: [] }
  },
  { timestamps: true }
);

syllabusSchema.index({ teacher: 1, subjectName: 1 });

export default mongoose.model("Syllabus", syllabusSchema);
