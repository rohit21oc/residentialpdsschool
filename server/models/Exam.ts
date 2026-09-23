import mongoose, { Schema } from 'mongoose';

const ExamScheduleItemSchema = new Schema(
  {
    subjectId: { type: String, ref: 'Subject', required: true },
    subjectName: { type: String, required: true },
    date: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    maxMarks: { type: Number, required: true },
    passMarks: { type: Number, required: true },
    roomNumber: { type: String },
  },
  { _id: false }
);

const ExamSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true, index: true },
    term: { type: String, required: true },
    academicSession: { type: String, required: true, index: true },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    classIds: [{ type: String, ref: 'Class' }],
    status: {
      type: String,
      enum: ['UPCOMING', 'ONGOING', 'COMPLETED', 'PUBLISHED'],
      default: 'UPCOMING',
      index: true,
    },
    schedule: [ExamScheduleItemSchema],
    description: { type: String },
  },
  {
    timestamps: true,
    collection: 'exams',
  }
);

const ExamMarkSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    examId: { type: String, ref: 'Exam', required: true, index: true },
    studentId: { type: String, ref: 'Student', required: true, index: true },
    studentName: { type: String, required: true },
    rollNumber: { type: String, required: true },
    classId: { type: String, ref: 'Class', required: true, index: true },
    section: { type: String, required: true },
    subjectId: { type: String, ref: 'Subject', required: true, index: true },
    subjectName: { type: String, required: true },
    marksObtained: { type: Number, required: true },
    maxMarks: { type: Number, required: true },
    passMarks: { type: Number, required: true },
    grade: { type: String },
    remarks: { type: String },
    academicSession: { type: String, index: true },
  },
  {
    timestamps: true,
    collection: 'exam_marks',
  }
);

ExamMarkSchema.index({ examId: 1, studentId: 1, subjectId: 1 }, { unique: true });

export const ExamModel: mongoose.Model<any> =
  mongoose.models.Exam || mongoose.model('Exam', ExamSchema);
export const ExamMarkModel: mongoose.Model<any> =
  mongoose.models.ExamMark || mongoose.model('ExamMark', ExamMarkSchema);
