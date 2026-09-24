import React, { useState, useRef, useEffect } from 'react';
import { Camera, Upload, Trash2, CheckCircle2, AlertCircle, Loader2, User } from 'lucide-react';
import { fileUploadService } from '../../../services/fileUploadService';

interface StaffPhotoUploaderProps {
  photo?: string;
  photoFileKey?: string;
  onChange: (photoUrl: string, fileKey: string) => void;
  label?: string;
  required?: boolean;
}

export const StaffPhotoUploader: React.FC<StaffPhotoUploaderProps> = ({
  photo = '',
  photoFileKey = '',
  onChange,
  label = 'Staff Photograph',
  required = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [imgError, setImgError] = useState(false);

  // Local immediate preview state (for zero-latency visual feedback)
  const [previewSrc, setPreviewSrc] = useState<string>('');

  // Sync external photo changes into preview
  useEffect(() => {
    if (photo) {
      setImgError(false);
      // Resolve through getFileUrl if it's a fileKey or relative path
      const resolved = photo.startsWith('blob:') || photo.startsWith('data:')
        ? photo
        : fileUploadService.getFileUrl(photo);
      setPreviewSrc(resolved);
    } else {
      setPreviewSrc('');
    }
  }, [photo]);

  const handleFile = async (file: File) => {
    // Basic validation
    if (!file.type.startsWith('image/')) {
      setErrorMessage('Please choose a valid image file (JPG, PNG, or WEBP).');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setErrorMessage('Image size exceeds 5MB limit. Please upload a smaller image.');
      return;
    }

    setErrorMessage(null);
    setImgError(false);

    // 1. Instant local preview
    const objectUrl = URL.createObjectURL(file);
    setPreviewSrc(objectUrl);

    // 2. Perform background cloud upload
    setIsUploading(true);
    setUploadProgress(10);

    try {
      const result = await fileUploadService.uploadDirectToR2({
        file,
        folder: 'staff/photos',
        onProgress: (evt) => {
          setUploadProgress(Math.max(10, Math.min(95, evt.percentage)));
        },
      });

      setUploadProgress(100);
      setIsUploading(false);

      // Prefer permanent public/download URL, fallback to fileKey
      const permanentUrl = result.publicUrl || result.downloadUrl || result.fileKey;
      onChange(permanentUrl, result.fileKey);
    } catch (err: any) {
      console.error('[StaffPhotoUploader] Upload error:', err);
      setIsUploading(false);
      setErrorMessage(err.message || 'Failed to upload photo. Please try again.');
      // Keep local preview if user wants to retry, but notify parent
      onChange(objectUrl, '');
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFile(file);
    }
    // Reset input so re-selecting same file triggers onChange
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemove = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPreviewSrc('');
    setImgError(false);
    setErrorMessage(null);
    setUploadProgress(0);
    setIsUploading(false);

    if (photoFileKey) {
      fileUploadService.deleteFile(photoFileKey).catch((e) => {
        console.warn('Could not delete old staff photo:', e);
      });
    }

    onChange('', '');
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleFile(file);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="block text-xs font-bold text-slate-700">
          {label} {required && <span className="text-rose-600">*</span>}
        </label>
        {previewSrc && !isUploading && (
          <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
            <CheckCircle2 className="w-3.5 h-3.5" /> Photo Attached
          </span>
        )}
      </div>

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/jpg"
        className="hidden"
        onChange={handleInputChange}
      />

      <div className="flex flex-col sm:flex-row items-center gap-4">
        {/* Photo Avatar Preview Area */}
        <div
          onClick={() => !isUploading && fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          title={previewSrc ? 'Click to change photo' : 'Click to upload photo'}
          className={`relative group w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden cursor-pointer shrink-0 transition-all shadow-2xs ${
            isDragOver
              ? 'border-2 border-blue-600 ring-4 ring-blue-100 bg-blue-50'
              : previewSrc && !imgError
              ? 'border-2 border-blue-200 bg-slate-900'
              : 'border-2 border-dashed border-slate-300 hover:border-blue-500 bg-slate-50 hover:bg-blue-50/40'
          }`}
        >
          {previewSrc && !imgError ? (
            <>
              <img
                src={previewSrc}
                alt="Staff Photograph Preview"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />

              {/* Hover overlay to change photo */}
              {!isUploading && (
                <div className="absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center gap-1 text-white text-[11px] font-semibold transition-opacity">
                  <Camera className="w-5 h-5 text-white" />
                  <span>Change Photo</span>
                </div>
              )}
            </>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 p-2 text-center select-none group-hover:text-blue-600 transition-colors">
              <div className="w-10 h-10 rounded-full bg-slate-200/70 group-hover:bg-blue-100 flex items-center justify-center mb-1 text-slate-500 group-hover:text-blue-600 transition-colors">
                <User className="w-5 h-5" />
              </div>
              <span className="text-[10px] font-bold block leading-tight">
                {isDragOver ? 'Drop Image Here' : 'Upload Photo'}
              </span>
              <span className="text-[9px] text-slate-400 font-medium">Click to select</span>
            </div>
          )}

          {/* Uploading Spinner Overlay */}
          {isUploading && (
            <div className="absolute inset-0 bg-slate-900/80 flex flex-col items-center justify-center p-2 text-white text-center">
              <Loader2 className="w-6 h-6 animate-spin text-blue-400 mb-1" />
              <span className="text-[11px] font-bold">{uploadProgress}%</span>
              <span className="text-[9px] text-slate-300">Uploading...</span>
            </div>
          )}
        </div>

        {/* Action Controls & Guidance */}
        <div className="flex-1 w-full space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              {previewSrc ? 'Replace Photograph' : 'Select Photograph'}
            </button>

            {previewSrc && !isUploading && (
              <button
                type="button"
                onClick={handleRemove}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-xl text-rose-600 hover:bg-rose-50 border border-rose-200 transition-colors"
                title="Remove photo"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove
              </button>
            )}
          </div>

          {/* Upload Progress Bar */}
          {isUploading && (
            <div className="space-y-1 max-w-xs">
              <div className="flex items-center justify-between text-[11px] text-slate-600 font-semibold">
                <span>Saving photo to school records...</span>
                <span className="text-blue-700 font-bold">{uploadProgress}%</span>
              </div>
              <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-150 rounded-full"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* Error Message */}
          {errorMessage && (
            <div className="flex items-center gap-1.5 text-xs text-rose-600 font-medium bg-rose-50 p-2 rounded-lg border border-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
              <span>{errorMessage}</span>
            </div>
          )}

          <p className="text-[11px] text-slate-500 leading-relaxed">
            Upload recent passport-size photograph (JPG, PNG, or WEBP, max 5MB). Photo will be used on Faculty ID Cards, Staff Directory, and official attendance records.
          </p>
        </div>
      </div>
    </div>
  );
};
