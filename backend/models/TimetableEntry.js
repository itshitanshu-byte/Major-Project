import mongoose from "mongoose";

const timetableEntrySchema = new mongoose.Schema(
  {
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", required: true },
    dayOfWeek: {
      type: String,
      enum: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
      required: true
    },
    startTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ }, // HH:MM (24h)
    endTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    subjectName: { type: String, required: true, trim: true, maxlength: 140 },
    branch: { type: String, default: "", trim: true, maxlength: 40 },
    group: { type: String, default: "", trim: true, maxlength: 20 },
    room: { type: String, default: "", trim: true, maxlength: 60 },
    entryType: { type: String, enum: ["lecture", "lab", "tutorial", "office_hours"], default: "lecture" }
  },
  { timestamps: true }
);

timetableEntrySchema.index({ teacher: 1, dayOfWeek: 1, startTime: 1 });

export default mongoose.model("TimetableEntry", timetableEntrySchema);
