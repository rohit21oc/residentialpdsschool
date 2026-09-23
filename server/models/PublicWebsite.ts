import mongoose, { Schema } from 'mongoose';

// Facilities
const FacilitySchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    icon: { type: String },
    image: { type: String },
    imageFileKey: { type: String },
    features: [{ type: String }],
    displayOrder: { type: Number, default: 0 },
    status: { type: String, default: 'ACTIVE' },
  },
  { timestamps: true, collection: 'facilities' }
);

// Gallery Items
const GalleryItemSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true },
    category: { type: String, required: true, index: true },
    imageUrl: { type: String, required: true },
    fileKey: { type: String },
    caption: { type: String },
    eventDate: { type: String },
    displayOrder: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'gallery' }
);

// Hero Slides
const HeroSlideSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true },
    subtitle: { type: String },
    imageUrl: { type: String, required: true },
    fileKey: { type: String },
    ctaText: { type: String },
    ctaLink: { type: String },
    displayOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'hero_slides' }
);

// Leadership Profiles
const LeadershipProfileSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    role: { type: String, required: true },
    qualification: { type: String },
    message: { type: String },
    imageUrl: { type: String },
    fileKey: { type: String },
    displayOrder: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'leadership' }
);

// Events
const WebsiteEventSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true },
    description: { type: String },
    date: { type: String, required: true },
    time: { type: String },
    location: { type: String },
    category: { type: String, default: 'GENERAL' },
    imageUrl: { type: String },
    fileKey: { type: String },
    displayOrder: { type: Number, default: 0 },
    isUpcoming: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'events' }
);

// Admission Enquiries
const AdmissionEnquirySchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    parentName: { type: String, required: true },
    studentName: { type: String, required: true },
    phone: { type: String, required: true },
    email: { type: String },
    classSeeking: { type: String, required: true },
    message: { type: String },
    status: {
      type: String,
      enum: ['NEW', 'CONTACTED', 'APPROVED', 'REJECTED'],
      default: 'NEW',
      index: true,
    },
    notes: { type: String },
    submittedAt: { type: String, required: true },
  },
  { timestamps: true, collection: 'admission_enquiries' }
);

// Website Content
const WebsiteContentSchema = new Schema(
  {
    singleRecord: { type: Boolean, default: true, unique: true },
    aboutSchool: { type: String },
    vision: { type: String },
    mission: { type: String },
    principalDeskMessage: { type: String },
    chairmanMessage: { type: String },
    admissionGuidelines: { type: String },
    contactEmail: { type: String },
    contactPhone: { type: String },
    address: { type: String },
  },
  { timestamps: true, collection: 'website_content' }
);

export const FacilityModel: mongoose.Model<any> =
  mongoose.models.Facility || mongoose.model('Facility', FacilitySchema);
export const GalleryItemModel: mongoose.Model<any> =
  mongoose.models.GalleryItem || mongoose.model('GalleryItem', GalleryItemSchema);
export const HeroSlideModel: mongoose.Model<any> =
  mongoose.models.HeroSlide || mongoose.model('HeroSlide', HeroSlideSchema);
export const LeadershipProfileModel: mongoose.Model<any> =
  mongoose.models.LeadershipProfile || mongoose.model('LeadershipProfile', LeadershipProfileSchema);
export const WebsiteEventModel: mongoose.Model<any> =
  mongoose.models.WebsiteEvent || mongoose.model('WebsiteEvent', WebsiteEventSchema);
export const AdmissionEnquiryModel: mongoose.Model<any> =
  mongoose.models.AdmissionEnquiry || mongoose.model('AdmissionEnquiry', AdmissionEnquirySchema);
export const WebsiteContentModel: mongoose.Model<any> =
  mongoose.models.WebsiteContent || mongoose.model('WebsiteContent', WebsiteContentSchema);
