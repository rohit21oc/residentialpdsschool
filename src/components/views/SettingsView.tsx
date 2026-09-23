import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  Building,
  CheckCircle2,
  Clock,
  Cloud,
  Database,
  Globe,
  HardDrive,
  Loader2,
  Mail,
  Phone,
  Save,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { SchoolSettings } from '../../types';
import { api } from '../../services/api';
import { FileUploadComponent } from '../common/FileUploadComponent';
import { fileUploadService, UploadResult } from '../../services/fileUploadService';
import { BackendStatusModal } from '../common/BackendStatusModal';
import { getBackendBaseUrl } from '../../services/apiConfig';

interface SettingsViewProps {
  settings: SchoolSettings;
  onUpdateSettings: (newSettings: SchoolSettings) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
}) => {
  const [formData, setFormData] = useState<SchoolSettings>({ ...settings });
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [storageStatus, setStorageStatus] = useState<any>(null);
  const [showBackendModal, setShowBackendModal] = useState(false);

  useEffect(() => {
    fileUploadService.getStorageStatus().then((status) => {
      setStorageStatus(status);
    });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const updated = await api.updateSettingsAsync(formData);
      onUpdateSettings(updated);
      setSuccessMsg('Central school profile settings updated and persisted successfully!');
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch (err: any) {
      console.error('[SettingsView] Failed to save settings:', err);
      setErrorMsg(err.message || 'Failed to update settings. Please check your admin login session.');
      setTimeout(() => setErrorMsg(null), 6000);
    } finally {
      setIsSaving(false);
    }
  };

  const handleLogoUploaded = async (res: UploadResult) => {
    const fileKey = res.fileKey || res.previewUrl;
    const updatedData = {
      ...formData,
      schoolLogo: fileKey,
      logoFileKey: res.fileKey,
    };
    setFormData(updatedData);
    await fileUploadService.confirmFileAssociation(res.fileKey, {
      type: 'SCHOOL_LOGO',
      id: 'school-main',
    });
    try {
      const updated = await api.updateSettingsAsync(updatedData);
      onUpdateSettings(updated);
      setSuccessMsg('School logo uploaded to Cloudflare R2 and saved successfully!');
      setTimeout(() => setSuccessMsg(null), 3500);
    } catch (err: any) {
      setErrorMsg(err.message || 'Logo uploaded but failed to update settings.');
    }
  };

  const handleLogoRemoved = async () => {
    if (formData.logoFileKey) {
      await fileUploadService.deleteFile(formData.logoFileKey);
    }
    const updatedData = {
      ...formData,
      schoolLogo: '',
      logoFileKey: undefined,
    };
    setFormData(updatedData);
    try {
      const updated = await api.updateSettingsAsync(updatedData);
      onUpdateSettings(updated);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to update settings after removing logo.');
    }
  };

  const handleSignatureUploaded = async (res: UploadResult) => {
    const fileKey = res.fileKey || res.previewUrl;
    const updatedData = {
      ...formData,
      principalSignature: fileKey,
      principalSignatureFileKey: res.fileKey,
    };
    setFormData(updatedData);
    await fileUploadService.confirmFileAssociation(res.fileKey, {
      type: 'PRINCIPAL_SIGNATURE',
      id: 'school-main',
    });
    try {
      const updated = await api.updateSettingsAsync(updatedData);
      onUpdateSettings(updated);
      setSuccessMsg('Principal signature uploaded and persisted! Newly generated ID cards will use this signature.');
      setTimeout(() => setSuccessMsg(null), 3500);
    } catch (err: any) {
      setErrorMsg(err.message || 'Signature uploaded but failed to update settings.');
    }
  };

  const handleSignatureRemoved = async () => {
    if (formData.principalSignatureFileKey) {
      await fileUploadService.deleteFile(formData.principalSignatureFileKey);
    }
    const updatedData = {
      ...formData,
      principalSignature: '',
      principalSignatureFileKey: undefined,
    };
    setFormData(updatedData);
    try {
      const updated = await api.updateSettingsAsync(updatedData);
      onUpdateSettings(updated);
      setSuccessMsg('Principal signature removed.');
      setTimeout(() => setSuccessMsg(null), 3000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to update settings after removing signature.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">Institutional School Configuration</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
              Single-School Deployment
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure central school metadata, CBSE affiliation, principal credentials, and operating hours.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowBackendModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-2xs transition-colors"
          >
            <Server className="w-3.5 h-3.5 text-blue-600" />
            <span>Backend Connectivity</span>
          </button>

          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-semibold shadow-xs transition-colors"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>Save Changes</span>
              </>
            )}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span className="font-medium">{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Settings Form */}
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-6 space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 pb-2 border-b border-slate-100">
            1. Institutional Profile & Board Affiliation
          </h3>

          {/* Official School Logo */}
          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
            <div>
              <label className="block font-bold text-slate-800 text-xs">
                Official School Emblem / Logo
              </label>
              <p className="text-[11px] text-slate-500">
                Rendered on public website, printed ID cards, report cards, fee receipts, and official school certificates.
              </p>
            </div>

            <FileUploadComponent
              uploadType="school-logo"
              currentValue={formData.schoolLogo}
              currentFileKey={formData.logoFileKey}
              onUploadComplete={handleLogoUploaded}
              onRemove={handleLogoRemoved}
              hint="PNG, JPG, or SVG up to 5MB."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">School Full Name</label>
              <input
                type="text"
                required
                value={formData.schoolName}
                onChange={(e) => setFormData({ ...formData, schoolName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden font-bold text-slate-900"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">School Code</label>
              <input
                type="text"
                required
                value={formData.schoolCode}
                onChange={(e) => setFormData({ ...formData, schoolCode: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden font-mono font-bold text-blue-900"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Affiliated Board</label>
              <input
                type="text"
                value={formData.affiliatedBoard}
                onChange={(e) => setFormData({ ...formData, affiliatedBoard: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden font-bold"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Affiliation Number</label>
              <input
                type="text"
                value={formData.affiliationNumber}
                onChange={(e) => setFormData({ ...formData, affiliationNumber: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Active Academic Session</label>
              <input
                type="text"
                value={formData.currentAcademicSession}
                onChange={(e) =>
                  setFormData({ ...formData, currentAcademicSession: e.target.value })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden font-bold text-emerald-700"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block font-semibold text-slate-700 mb-1">Official Address</label>
              <input
                type="text"
                value={formData.schoolAddress}
                onChange={(e) => setFormData({ ...formData, schoolAddress: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
              />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-6 space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 pb-2 border-b border-slate-100">
            2. Leadership, Contact & Operations
          </h3>

          {/* Official Principal Signature Upload */}
          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
            <div>
              <label className="block font-bold text-slate-800 text-xs">
                Official Principal / Authorized Signatory Signature
              </label>
              <p className="text-[11px] text-slate-500">
                Uploaded signature is dynamically rendered across Teacher/Staff ID cards, Student ID cards, report cards, and certificates.
              </p>
            </div>

            <FileUploadComponent
              uploadType="principal-signature"
              currentValue={formData.principalSignature}
              currentFileKey={formData.principalSignatureFileKey}
              onUploadComplete={handleSignatureUploaded}
              onRemove={handleSignatureRemoved}
              hint="PNG with transparent background (or JPG/WEBP) up to 5MB."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Principal / Head of Institution</label>
              <input
                type="text"
                value={formData.principalName}
                onChange={(e) => setFormData({ ...formData, principalName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden font-bold"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Primary Telephone</label>
              <input
                type="text"
                value={formData.contactNumber}
                onChange={(e) => setFormData({ ...formData, contactNumber: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Administrative Email</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Official Website</label>
              <input
                type="text"
                value={formData.website}
                onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">School Assembly Start</label>
              <input
                type="text"
                value={formData.schoolTiming.startTime}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    schoolTiming: { ...formData.schoolTiming, startTime: e.target.value },
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Dispersal / End Time</label>
              <input
                type="text"
                value={formData.schoolTiming.endTime}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    schoolTiming: { ...formData.schoolTiming, endTime: e.target.value },
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden font-mono"
              />
            </div>
          </div>
        </div>
      </form>

      <BackendStatusModal
        isOpen={showBackendModal}
        onClose={() => setShowBackendModal(false)}
      />
    </div>
  );
};
