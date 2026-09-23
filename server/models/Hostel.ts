import mongoose, { Schema } from 'mongoose';

const HostelSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true, index: true },
    type: { type: String, enum: ['BOYS', 'GIRLS', 'CO_ED'], required: true },
    wardenName: { type: String, required: true },
    wardenPhone: { type: String, required: true },
    address: { type: String },
    totalRooms: { type: Number, default: 0 },
    capacity: { type: Number, required: true },
    monthlyFee: { type: Number, default: 0 },
    messFee: { type: Number, default: 0 },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', index: true },
  },
  {
    timestamps: true,
    collection: 'hostels',
  }
);

const HostelRoomSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    hostelId: { type: String, ref: 'Hostel', required: true, index: true },
    roomNumber: { type: String, required: true, index: true },
    floor: { type: String, default: 'Ground' },
    capacity: { type: Number, required: true },
    occupiedBeds: { type: Number, default: 0 },
    monthlyFee: { type: Number, default: 0 },
    amenities: [{ type: String }],
    status: { type: String, enum: ['AVAILABLE', 'FULL', 'MAINTENANCE'], default: 'AVAILABLE', index: true },
  },
  {
    timestamps: true,
    collection: 'hostel_rooms',
  }
);

HostelRoomSchema.index({ hostelId: 1, roomNumber: 1 }, { unique: true });

export const HostelModel: mongoose.Model<any> =
  mongoose.models.Hostel || mongoose.model('Hostel', HostelSchema);
export const HostelRoomModel: mongoose.Model<any> =
  mongoose.models.HostelRoom || mongoose.model('HostelRoom', HostelRoomSchema);
