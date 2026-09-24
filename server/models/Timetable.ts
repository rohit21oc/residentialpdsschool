import mongoose, { Schema } from 'mongoose';

const TimetableSlotSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    classId: { type: String, ref: 'Class', required: true, index: true },
    section: { type: String, required: true, index: true },
    day: {
      type: String,
      required: true,
      enum: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      index: true,
    },
    period: { type: Number, required: true },
    periodId: { type: String },
    periodNumber: { type: Number },
    subjectId: { type: String, ref: 'Subject', required: true },
    subjectName: { type: String, required: true },
    teacherId: { type: String, ref: 'Staff', required: true, index: true },
    teacherName: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    roomNumber: { type: String },
    academicSession: { type: String, index: true },
  },
  {
    timestamps: true,
    collection: 'timetable_slots',
  }
);

TimetableSlotSchema.index({ classId: 1, section: 1, day: 1, period: 1 });

const TimetablePeriodSchema = new Schema(
  {
    periodNumber: { type: Number, required: true, unique: true, index: true },
    name: { type: String },
    label: { type: String },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    isBreak: { type: Boolean, default: false },
    breakType: { type: String },
    breakLabel: { type: String },
  },
  {
    timestamps: true,
    collection: 'timetable_periods',
  }
);

export const TimetableSlotModel: mongoose.Model<any> =
  mongoose.models.TimetableSlot || mongoose.model('TimetableSlot', TimetableSlotSchema);
export const TimetablePeriodModel: mongoose.Model<any> =
  mongoose.models.TimetablePeriod || mongoose.model('TimetablePeriod', TimetablePeriodSchema);
