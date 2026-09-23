import mongoose, { Schema } from 'mongoose';

const NoticeSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true, trim: true, index: true },
    content: { type: String, required: true },
    date: { type: String, required: true, index: true },
    publishedDate: { type: String },
    author: { type: String, required: true },
    authorId: { type: String },
    authorRole: { type: String },
    targetAudience: {
      type: String,
      enum: ['ALL', 'STUDENTS', 'TEACHERS', 'PARENTS', 'STAFF', 'PUBLIC', 'All', 'Students', 'Teachers', 'Parents', 'Staff'],
      default: 'ALL',
      index: true,
    },
    category: {
      type: String,
      enum: ['ACADEMIC', 'EXAM', 'EVENT', 'HOLIDAY', 'URGENT', 'GENERAL', 'CIRCULAR'],
      default: 'GENERAL',
      index: true,
    },
    isImportant: { type: Boolean, default: false },
    isPinned: { type: Boolean, default: false },
    isPublic: { type: Boolean, default: false, index: true },
    attachmentUrl: { type: String },
    attachmentFileKey: { type: String },
    attachmentName: { type: String },
    academicSession: { type: String, index: true },
  },
  {
    timestamps: true,
    collection: 'notices',
  }
);

export const NoticeModel: mongoose.Model<any> =
  mongoose.models.Notice || mongoose.model('Notice', NoticeSchema);
