import React, { useState } from 'react';
import {
  HardDrive,
  UploadCloud,
  Search,
  Filter,
  Copy,
  Check,
  Trash2,
  ExternalLink,
  Loader2,
  FileImage,
  Folder,
  Tag,
  Maximize2,
} from 'lucide-react';
import { PublicMediaItem } from '../../../types';
import { fileUploadService } from '../../../services/fileUploadService';

interface MediaLibraryTabProps {
  mediaItems: PublicMediaItem[];
  totalStorageBytes: number;
  onRefresh: () => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
}

export const MediaLibraryTab: React.FC<MediaLibraryTabProps> = ({
  mediaItems = [],
  totalStorageBytes = 0,
  onRefresh,
  onDeleteItem,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedFolder, setSelectedFolder] = useState('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const formatSize = (bytes: number) => {
    if (!bytes || bytes === 0) return '0 KB';
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB`;
    const mb = kb / 1024;
    return `${mb.toFixed(2)} MB`;
  };

  const safeMediaItems = Array.isArray(mediaItems) ? mediaItems : [];
  const filteredMedia = safeMediaItems.filter((m) => {
    const matchesSearch =
      m.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.url.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (m.folder && m.folder.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesFolder =
      selectedFolder === 'ALL' ||
      m.folder?.toLowerCase().includes(selectedFolder.toLowerCase());
    return matchesSearch && matchesFolder;
  });

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleDirectUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsUploading(true);
      setUploadProgress(15);
      await fileUploadService.uploadDirectToR2(
        file,
        'public-website/general',
        (progress) => {
          setUploadProgress(Math.min(95, Math.max(15, progress)));
        }
      );
      setUploadProgress(100);
      await onRefresh();
      alert('Media asset successfully stored to Cloudflare R2 bucket!');
    } catch (err: any) {
      alert(`Upload failed: ${err.message}`);
    } finally {
      setIsUploading(false);
      setUploadProgress(null);
    }
  };

  const folders = [
    'ALL',
    'hero',
    'gallery',
    'leadership',
    'events',
    'facilities',
    'notices',
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-cyan-600" />
            <span>Cloudflare R2 Central Media Library</span>
          </h3>
          <p className="text-xs text-slate-500">
            Unified object browser for all high-resolution banners, gallery photos, and PDF circulars.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs sm:text-sm shadow-xs transition cursor-pointer">
            <UploadCloud className="w-4 h-4 text-amber-400" />
            <span>Upload New Media</span>
            <input type="file" accept="image/*,.pdf" className="hidden" onChange={handleDirectUpload} />
          </label>
        </div>
      </div>

      {/* Storage Summary Bar */}
      <div className="p-4 rounded-2xl bg-cyan-50/50 border border-cyan-200/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
        <div className="space-y-0.5">
          <div className="font-black text-cyan-950 flex items-center gap-1.5">
            <span>Connected R2 Storage:</span>
            <span className="font-mono text-cyan-800 bg-cyan-100 px-2 py-0.5 rounded">
              pds-school-storage
            </span>
          </div>
          <p className="text-cyan-800 text-[11px]">
            Total Objects: <strong>{mediaItems.length} files</strong> | Consumed:{' '}
            <strong>{formatSize(totalStorageBytes)}</strong>
          </p>
        </div>
        <span className="text-[11px] font-bold text-cyan-900 bg-white px-3 py-1 rounded-full border border-cyan-200">
          Endpoint: <code>/api/files/content</code>
        </span>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search files by name..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-cyan-500"
          />
        </div>

        {/* Folders */}
        <div className="flex items-center gap-2 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
          {folders.map((f) => (
            <button
              key={f}
              onClick={() => setSelectedFolder(f)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold uppercase transition whitespace-nowrap cursor-pointer ${
                selectedFolder === f
                  ? 'bg-cyan-700 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* Grid of Media Assets */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
        {(filteredMedia || []).map((item) => {
          const isImage =
            item.mimeType?.startsWith('image/') ||
            item.url.match(/\.(jpeg|jpg|png|webp|gif)$/i);
          return (
            <div
              key={item.id}
              className="group bg-white rounded-2xl border border-slate-200 hover:border-cyan-400 shadow-xs hover:shadow-md transition overflow-hidden flex flex-col justify-between"
            >
              {/* Thumbnail Container */}
              <div className="aspect-square bg-slate-100 relative overflow-hidden flex items-center justify-center">
                {isImage && item.url && item.url.trim() ? (
                  <img
                    src={item.url}
                    alt={item.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                ) : (
                  <FileImage className="w-10 h-10 text-slate-300" />
                )}

                {/* Folder pill */}
                {item.folder && (
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded text-[9px] font-black uppercase bg-slate-900/70 text-white backdrop-blur-xs">
                    {item.folder.replace('public-website/', '')}
                  </span>
                )}

                {/* Maximize preview */}
                {isImage && (
                  <button
                    onClick={() => setPreviewUrl(item.url)}
                    className="absolute top-2 right-2 p-1.5 rounded-lg bg-slate-900/70 text-white opacity-0 group-hover:opacity-100 transition hover:bg-slate-900 cursor-pointer"
                    title="View full image"
                  >
                    <Maximize2 className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Info & Copy */}
              <div className="p-3 space-y-2 text-xs flex-1 flex flex-col justify-between">
                <div>
                  <h4 className="font-bold text-slate-900 text-xs truncate" title={item.name}>
                    {item.name}
                  </h4>
                  <div className="flex items-center justify-between text-[10px] text-slate-400 pt-0.5">
                    <span>{formatSize(item.sizeBytes)}</span>
                    <span>{item.uploadedAt ? item.uploadedAt.substring(0, 10) : ''}</span>
                  </div>

                  {/* Usage Tag */}
                  {item.usedIn && item.usedIn.length > 0 && (
                    <div className="pt-1 flex flex-wrap gap-1">
                      {item.usedIn.map((use, i) => (
                        <span
                          key={i}
                          className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-50 text-amber-900 border border-amber-200"
                        >
                          {use}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <button
                    onClick={() => handleCopy(item.id, item.url)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-700 hover:text-cyan-800 transition cursor-pointer"
                    title="Copy full CDN image URL"
                  >
                    {copiedId === item.id ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span className="text-emerald-600">Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy URL</span>
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => setDeleteTargetId(item.id)}
                    className="p-1 rounded text-slate-400 hover:text-rose-600 transition cursor-pointer"
                    title="Remove asset"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {filteredMedia.length === 0 && (
          <div className="col-span-full p-12 text-center rounded-2xl bg-white border border-dashed border-slate-300 space-y-3">
            <HardDrive className="w-10 h-10 text-slate-300 mx-auto" />
            <h4 className="text-sm font-bold text-slate-800">No media assets found</h4>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Upload photos or circulars via the individual tabs, or upload directly above.
            </p>
          </div>
        )}
      </div>

      {/* Lightbox */}
      {previewUrl && previewUrl.trim() && (
        <div
          onClick={() => setPreviewUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md cursor-pointer animate-in fade-in"
        >
          <div className="max-w-4xl max-h-[85vh] rounded-2xl overflow-hidden shadow-2xl relative">
            <img
              src={previewUrl}
              alt="Enlarged"
              className="w-full h-full object-contain"
              referrerPolicy="no-referrer"
            />
            <button
              onClick={() => setPreviewUrl(null)}
              className="absolute top-3 right-3 p-2 rounded-full bg-slate-900/80 text-white font-bold hover:bg-slate-800 text-xs"
            >
              ✕ Close
            </button>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full border border-slate-200 shadow-xl space-y-4">
            <h4 className="text-base font-bold text-slate-900">Delete Object from Storage?</h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              This file will be deleted from the Cloudflare R2 bucket. If it is actively referenced in a hero banner or gallery item, it will no longer display.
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
                  await onDeleteItem(deleteTargetId);
                  setDeleteTargetId(null);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-xs cursor-pointer"
              >
                Delete File
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
