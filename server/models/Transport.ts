import mongoose, { Schema } from 'mongoose';

const TransportVehicleSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    vehicleNumber: { type: String, required: true, unique: true, index: true, uppercase: true },
    vehicleType: { type: String, default: 'BUS' },
    capacity: { type: Number, required: true },
    driverName: { type: String, required: true },
    driverPhone: { type: String, required: true },
    driverLicense: { type: String },
    helperName: { type: String },
    helperPhone: { type: String },
    insuranceExpiry: { type: String },
    pollutionExpiry: { type: String },
    fitnessExpiry: { type: String },
    status: { type: String, enum: ['ACTIVE', 'MAINTENANCE', 'INACTIVE'], default: 'ACTIVE', index: true },
    gpsDeviceId: { type: String },
  },
  {
    timestamps: true,
    collection: 'transport_vehicles',
  }
);

const RouteStopSchema = new Schema(
  {
    id: { type: String, required: true },
    stopName: { type: String, required: true },
    pickupTime: { type: String, required: true },
    dropTime: { type: String, required: true },
    slabId: { type: String, ref: 'TransportSlab' },
    fare: { type: Number, default: 0 },
    distanceKm: { type: Number, default: 0 },
  },
  { _id: false }
);

const TransportRouteSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    routeName: { type: String, required: true, trim: true, index: true },
    routeNumber: { type: String },
    vehicleId: { type: String, ref: 'TransportVehicle' },
    vehicleNumber: { type: String },
    driverName: { type: String },
    driverPhone: { type: String },
    stops: [RouteStopSchema],
    startPoint: { type: String },
    endPoint: { type: String },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', index: true },
  },
  {
    timestamps: true,
    collection: 'transport_routes',
  }
);

const TransportSlabSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    minDistanceKm: { type: Number, default: 0 },
    maxDistanceKm: { type: Number, required: true },
    monthlyFee: { type: Number, required: true },
    academicSession: { type: String, index: true },
  },
  {
    timestamps: true,
    collection: 'transport_slabs',
  }
);

export const TransportVehicleModel: mongoose.Model<any> =
  mongoose.models.TransportVehicle || mongoose.model('TransportVehicle', TransportVehicleSchema);
export const TransportRouteModel: mongoose.Model<any> =
  mongoose.models.TransportRoute || mongoose.model('TransportRoute', TransportRouteSchema);
export const TransportSlabModel: mongoose.Model<any> =
  mongoose.models.TransportSlab || mongoose.model('TransportSlab', TransportSlabSchema);
