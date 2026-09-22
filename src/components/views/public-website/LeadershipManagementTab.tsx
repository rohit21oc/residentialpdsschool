import React, { useState } from 'react';
import {
  Users,
  Plus,
  UploadCloud,
  Trash2,
  Edit2,
  CheckCircle2,
  XCircle,
  Quote,
  Loader2,
  Mail,
  Phone,
  GraduationCap,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { PublicLeadershipProfile } from '../../../types';
import { fileUploadService } from '../../../services/fileUploadService';

interface LeadershipManagementTabProps {
  leadership: PublicLeadershipProfile[];
  onSaveProfile: (profile: Partial<PublicLeadershipProfile>) => Promise<void>;
  onUpdateProfile: (id: string, updates: Partial<PublicLeadershipProfile>) => Promise<void>;
  onDeleteProfile: (id: string) => Promise<void>;
}

export const LeadershipManagementTab: React.FC<LeadershipManagementTabProps> = ({
  leadership,
  onSaveProfile,
  onUpdateProfile,
  onDeleteProfile,
}) => {
  const [editingProfile, setEditingProfile] = useState<PublicLeadershipProfile | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  // Form State
  const [name, setName] = useState('');
  const [designation, setDesignation] = useState('');
  const [roleCategory, setRoleCategory] = useState<
    'CHAIRMAN' | 'DIRECTOR' | 'PRINCIPAL' | 'ACADEMIC_HEAD' | 'MANAGEMENT' | 'OTHER'
  >('PRINCIPAL');
  const [photo, setPhoto] = useState('');
  const [photoFileKey, setPhotoFileKey] = useState('');
  const [quote, setQuote] = useState('');
  const [message, setMessage] = useState('');
  const [shortBio, setShortBio] = useState('');
  const [qualification, setQualification] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [isActive, setIsActive] = useState(true);

  const openAddModal = () => {
    setEditingProfile(null);
    setName('');
    setDesignation('Principal');
    setRoleCategory('PRINCIPAL');
    setPhoto('');
    setPhotoFileKey('');
    setQuote('');
    setMessage('');
    setShortBio('');
    setQualification('');
    setEmail('');
    setPhone('');
    setIsActive(true);
    setUploadProgress(null);
    setIsModalOpen(true);
  };

  const openEditModal = (prof: PublicLeadershipProfile) => {
    setEditingProfile(prof);
    setName(prof.name || '');
    setDesignation(prof.designation || '');
    setRoleCategory(prof.roleCategory || 'PRINCIPAL');
    setPhoto(prof.photo || '');
    setPhotoFileKey(prof.photoFileKey || '');
    setQuote(prof.quote || '');
    setMessage(prof.message || '');
    setShortBio(prof.shortBio || '');
    setQualification(prof.qualification || '');
    setEmail(prof.email || '');
    setPhone(prof.phone || '');
    setIsActive(prof.isActive !== false);
    setUploadProgress(null);
    setIsModalOpen(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setUploadProgress(20);
      const result = await fileUploadService.uploadDirectToR2(
        file,
        'public-website/leadership',
        (progress) => {
          setUploadProgress(Math.min(95, Math.max(20, progress)));
        }
      );
      setPhoto(result.publicUrl);
      setPhotoFileKey(result.fileKey);
      setUploadProgress(100);
      setTimeout(() => setUploadProgress(null), 1000);
    } catch (err: any) {
      alert(`Upload failed: ${err.message || 'Please check network connection'}`);
      setUploadProgress(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !designation.trim()) {
      alert('Name and designation are required');
      return;
    }
    if (!message.trim()) {
      alert('Please provide leadership message');
      return;
    }

    try {
      setIsSubmitting(true);
      const payload: Partial<PublicLeadershipProfile> = {
        name: name.trim(),
        designation: designation.trim(),
        roleCategory,
        photo: photo || undefined,
        photoFileKey: photoFileKey || undefined,
        quote: quote.trim(),
        message: message.trim(),
        shortBio: shortBio.trim(),
        qualification: qualification.trim(),
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        isActive,
      };

      if (editingProfile) {
        await onUpdateProfile(editingProfile.id, payload);
      } else {
        await onSaveProfile({
          ...payload,
          displayOrder: leadership.length + 1,
        });
      }
      setIsModalOpen(false);
    } catch (err: any) {
      alert(`Error saving profile: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-purple-600" />
            <span>Leadership Profiles & Official Desks</span>
          </h3>
          <p className="text-xs text-slate-500">
            Chairman, Director, and Principal messages featured in the About Us section of the school website.
          </p>
        </div>
        <button
          onClick={openAddModal}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs sm:text-sm shadow-xs transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Leadership Profile</span>
        </button>
      </div>

      {/* Profiles Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {leadership.map((prof, idx) => (
          <div
            key={prof.id}
            className={`p-6 rounded-2xl bg-white border transition shadow-xs flex flex-col justify-between space-y-4 ${
              prof.isActive === false ? 'opacity-60 border-slate-200' : 'border-slate-200 hover:border-purple-300'
            }`}
          >
            <div className="space-y-3">
              {/* Header Badge & Designation */}
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <span className="text-[10px] font-black uppercase tracking-wider text-purple-800 bg-purple-100 px-2.5 py-0.5 rounded">
                    {prof.designation}
                  </span>
                  <h4 className="text-base font-black text-slate-900 pt-1">{prof.name}</h4>
                  {prof.qualification && (
                    <p className="text-[11px] text-slate-500 font-medium">{prof.qualification}</p>
                  )}
                </div>

                {/* Profile Photo */}
                <div className="w-14 h-14 rounded-full overflow-hidden bg-slate-100 border-2 border-purple-200 shrink-0 relative flex items-center justify-center">
                  {prof.photo ? (
                    <img
                      src={prof.photo}
                      alt={prof.name}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="text-xs font-black text-purple-700">
                      {prof.name
                        .split(' ')
                        .map((n) => n[0])
                        .join('')
                        .substring(0, 2)
                        .toUpperCase()}
                    </span>
                  )}
                </div>
              </div>

              {/* Quote */}
              {prof.quote && (
                <div className="p-3 rounded-xl bg-purple-50/50 border border-purple-100 text-purple-950 text-xs italic flex items-start gap-2">
                  <Quote className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
                  <span>&quot;{prof.quote}&quot;</span>
                </div>
              )}

              {/* Official Message Excerpt */}
              <p className="text-xs text-slate-600 leading-relaxed italic line-clamp-4">
                &quot;{prof.message}&quot;
              </p>

              {/* Contact meta */}
              <div className="flex flex-wrap items-center gap-3 pt-2 text-[11px] text-slate-500">
                {prof.email && (
                  <span className="flex items-center gap-1">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    <span>{prof.email}</span>
                  </span>
                )}
                {prof.phone && (
                  <span className="flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    <span>{prof.phone}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Footer Controls */}
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
              <button
                onClick={() => onUpdateProfile(prof.id, { isActive: prof.isActive === false })}
                className={`text-xs font-bold px-2.5 py-1 rounded-md flex items-center gap-1.5 cursor-pointer ${
                  prof.isActive !== false
                    ? 'text-emerald-700 bg-emerald-50 border border-emerald-200'
                    : 'text-slate-500 bg-slate-100'
                }`}
              >
                {prof.isActive !== false ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Published</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Hidden</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => openEditModal(prof)}
                  className="p-2 rounded-lg border border-slate-200 hover:border-purple-300 hover:bg-purple-50 text-slate-700 transition cursor-pointer"
                  title="Edit profile"
                >
                  <Edit2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setDeleteTargetId(prof.id)}
                  className="p-2 rounded-lg border border-slate-200 hover:border-rose-300 hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition cursor-pointer"
                  title="Delete profile"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        ))}

        {leadership.length === 0 && (
          <div className="col-span-full p-12 text-center rounded-2xl bg-white border border-dashed border-slate-300 space-y-3">
            <Users className="w-10 h-10 text-slate-300 mx-auto" />
            <h4 className="text-sm font-bold text-slate-800">No Leadership Profiles Added</h4>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Add the Director, Secretary, or Principal message to be showcased on the public website.
            </p>
          </div>
        )}
      </div>

      {/* Modal: Add / Edit Profile */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-black text-slate-900">
                {editingProfile ? 'Edit Leadership Profile' : 'New Leadership Profile'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              {/* Photo Upload Area */}
              <div className="space-y-2">
                <label className="font-bold text-slate-700 block">Executive Photo (Cloudflare R2)</label>
                <div className="flex items-center gap-4 p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50">
                  <div className="w-16 h-16 rounded-full overflow-hidden bg-slate-200 border-2 border-purple-200 shrink-0 flex items-center justify-center">
                    {photo ? (
                      <img
                        src={photo}
                        alt="Preview"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <Users className="w-6 h-6 text-slate-400" />
                    )}
                  </div>
                  <div className="space-y-1 flex-1">
                    <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer shadow-xs transition">
                      <UploadCloud className="w-3.5 h-3.5 text-amber-400" />
                      <span>Upload Photo</span>
                      <input type="file" accept="image/*" className="hidden" onChange={handleFileUpload} />
                    </label>
                    <p className="text-[11px] text-slate-400">Square JPG or PNG (up to 3MB)</p>
                    {uploadProgress !== null && (
                      <span className="text-[11px] font-bold text-purple-600 block">
                        Uploading {uploadProgress}%
                      </span>
                    )}
                  </div>
                </div>

                <div className="pt-1">
                  <span className="text-[11px] text-slate-500 block mb-1">Or direct CDN Image URL:</span>
                  <input
                    type="url"
                    value={photo}
                    onChange={(e) => setPhoto(e.target.value)}
                    placeholder="https://images.unsplash.com/... or /api/files/content?key=..."
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:ring-2 focus:ring-purple-500 focus:outline-hidden"
                  />
                </div>
              </div>

              {/* Name & Designation */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Dr. S. K. Sharma"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold focus:ring-2 focus:ring-purple-500 focus:outline-hidden"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700">Designation / Role Title *</label>
                  <input
                    type="text"
                    required
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="e.g. Principal / Director Desk"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:ring-2 focus:ring-purple-500 focus:outline-hidden"
                  />
                </div>
              </div>

              {/* Role Category & Qualification */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">Role Category</label>
                  <select
                    value={roleCategory}
                    onChange={(e) => setRoleCategory(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-hidden"
                  >
                    <option value="DIRECTOR">Director / Management</option>
                    <option value="PRINCIPAL">Principal</option>
                    <option value="ACADEMIC_HEAD">Academic Head / Vice Principal</option>
                    <option value="CHAIRMAN">Chairman</option>
                    <option value="MANAGEMENT">Board of Trustees</option>
                    <option value="OTHER">Other Administrator</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700">Educational Qualification</label>
                  <input
                    type="text"
                    value={qualification}
                    onChange={(e) => setQualification(e.target.value)}
                    placeholder="e.g. M.Sc., M.Ed., Ph.D."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-hidden"
                  />
                </div>
              </div>

              {/* Headline Quote */}
              <div className="space-y-1">
                <label className="font-bold text-slate-700">Key Quote / Headline</label>
                <input
                  type="text"
                  value={quote}
                  onChange={(e) => setQuote(e.target.value)}
                  placeholder="e.g. Education is the Most Potent Weapon to Transform Sheohar"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold focus:ring-2 focus:ring-purple-500 focus:outline-hidden"
                />
              </div>

              {/* Official Address / Message */}
              <div className="space-y-1">
                <label className="font-bold text-slate-700">Official Message *</label>
                <textarea
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Full text of leadership message to prospective parents and students..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs leading-relaxed focus:ring-2 focus:ring-purple-500 focus:outline-hidden"
                />
              </div>

              {/* Email & Phone */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">Official Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="principal@pdspublicschool.com"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-hidden"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700">Direct Contact</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 95075 95491"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-hidden"
                  />
                </div>
              </div>

              {/* Publish Toggle */}
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="leadActive"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="w-4 h-4 text-purple-600 rounded border-slate-300 focus:ring-purple-500"
                />
                <label htmlFor="leadActive" className="font-bold text-slate-800 cursor-pointer">
                  Feature this leadership message on public website
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{editingProfile ? 'Save Changes' : 'Create Profile'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full border border-slate-200 shadow-xl space-y-4">
            <h4 className="text-base font-bold text-slate-900">Remove Leadership Profile?</h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              Are you sure you want to remove this profile from the public About Us section?
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setDeleteTargetId(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  await onDeleteProfile(deleteTargetId);
                  setDeleteTargetId(null);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-xs cursor-pointer"
              >
                Delete Profile
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
