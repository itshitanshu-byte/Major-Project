import mongoose from "mongoose";

const forumReplySchema = new mongoose.Schema(
  {
    authorName: { type: String, required: true, trim: true, maxlength: 120 },
    authorRole: { type: String, required: true, trim: true, maxlength: 40 },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: true }
);

const forumPostSchema = new mongoose.Schema(
  {
    subjectName: { type: String, required: true, trim: true, maxlength: 140 },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    body: { type: String, required: true, trim: true, maxlength: 3000 },
    authorName: { type: String, required: true, trim: true, maxlength: 120 },
    authorRole: { type: String, required: true, trim: true, maxlength: 40 },
    branch: { type: String, default: "", trim: true, maxlength: 40 },
    group: { type: String, default: "", trim: true, maxlength: 20 },
    pinned: { type: Boolean, default: false },
    locked: { type: Boolean, default: false },
    replies: { type: [forumReplySchema], default: [] }
  },
  { timestamps: true }
);

forumPostSchema.index({ branch: 1, group: 1, pinned: -1, createdAt: -1 });

export default mongoose.model("ForumPost", forumPostSchema);
