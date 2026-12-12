import { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Image as ImageIcon, Trash2, X } from 'lucide-react';
import { cloudStorageService } from '../services/cloudStorageService';
import { Bucket, FolderNode, StoredFile } from '../types/storage';
import { formatBytes, formatDateTime, getFolderPathString } from '../utils/formatters';

interface FileInspectorDrawerProps {
  file: StoredFile | null;
  buckets: Bucket[];
  folders: FolderNode[];
  onClose: () => void;
  onDownload: (file: StoredFile) => void;
  onRequestDelete: (file: StoredFile) => void;
}

export function FileInspectorDrawer({
  file,
  buckets,
  folders,
  onClose,
  onDownload,
  onRequestDelete,
}: FileInspectorDrawerProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [textPreview, setTextPreview] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setPreviewUrl(null);
    setTextPreview(null);

    if (!file) return;

    cloudStorageService.fetchFileBlob(file).then(async (blob) => {
      if (!active || !blob) return;
      if (file.format === 'JPG' || file.format === 'PDF') {
        objectUrl = URL.createObjectURL(blob);
        setPreviewUrl(objectUrl);
      } else {
        try {
          const text = await blob.text();
          if (active && text.length > 0 && !text.includes('\u0000')) {
            setTextPreview(text.slice(0, 1000));
          }
        } catch {
          // binary office file
        }
      }
    });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  if (!file) return null;

  const bucket = buckets.find((b) => b.id === file.bucketId);
  const bucketFolders = folders.filter((f) => f.bucketId === file.bucketId);
  const folderPath = getFolderPathString(bucketFolders, file.folderId);
  const fullObjectKey = `${bucket?.name ?? file.bucketId}${folderPath === '/' ? '' : folderPath}/${file.name}`;

  const renderFormatIcon = () => {
    switch (file.format) {
      case 'JPG':
        return <ImageIcon className="h-5 w-5 text-blue-700" />;
      case 'XLSX':
        return <FileSpreadsheet className="h-5 w-5 text-emerald-700" />;
      default:
        return <FileText className="h-5 w-5 text-slate-700" />;
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/30">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-50 flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            {renderFormatIcon()}
            <h2 className="truncate font-display text-sm font-semibold text-slate-900">
              Detail Objek File
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Tutup panel detail"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <div>
            <h3 className="break-all font-display text-base font-semibold text-slate-900">
              {file.name}
            </h3>
            <p className="mt-1 flex items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-medium text-slate-700">{file.format}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatBytes(file.sizeBytes)}</span>
              <span aria-hidden="true">·</span>
              <span>{formatDateTime(file.uploadedAt)}</span>
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
            {file.format === 'JPG' && previewUrl ? (
              <img
                src={previewUrl}
                alt={`Pratinjau ${file.name}`}
                referrerPolicy="no-referrer"
                className="max-h-64 w-full object-contain bg-white"
              />
            ) : file.format === 'PDF' && previewUrl ? (
              <iframe
                src={previewUrl}
                title={`Pratinjau ${file.name}`}
                className="h-64 w-full bg-white"
              />
            ) : (
              <div className="p-4 text-xs leading-relaxed text-slate-600">
                <div className="font-medium text-slate-800">Ringkasan Dokumen</div>
                <p className="mt-1.5">
                  {textPreview || file.previewSummary || 'Dokumen tersimpan utuh di IndexedDB lokal.'}
                </p>
              </div>
            )}
          </div>

          <dl className="divide-y divide-slate-100 border-y border-slate-200 text-xs">
            <div className="flex items-start justify-between gap-4 py-3">
              <dt className="text-slate-500 shrink-0">Bucket</dt>
              <dd className="text-right font-mono font-medium text-slate-900">
                {bucket?.name ?? file.bucketId}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4 py-3">
              <dt className="text-slate-500 shrink-0">Lokasi Folder</dt>
              <dd className="text-right font-mono text-slate-800 break-all">{folderPath}</dd>
            </div>
            <div className="flex items-start justify-between gap-4 py-3">
              <dt className="text-slate-500 shrink-0">Object Key</dt>
              <dd className="text-right font-mono text-slate-700 break-all">{fullObjectKey}</dd>
            </div>
            <div className="flex items-start justify-between gap-4 py-3">
              <dt className="text-slate-500 shrink-0">Ukuran File</dt>
              <dd className="text-right font-mono tabular-nums text-slate-800">
                {formatBytes(file.sizeBytes)} ({file.sizeBytes.toLocaleString('id-ID')} B)
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4 py-3">
              <dt className="text-slate-500 shrink-0">Checksum / ETag</dt>
              <dd className="text-right font-mono text-slate-700">{file.checksum}</dd>
            </div>
          </dl>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-6 py-4">
          <button
            type="button"
            onClick={() => onRequestDelete(file)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Hapus File
          </button>
          <button
            type="button"
            onClick={() => onDownload(file)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Unduh File
          </button>
        </div>
      </aside>
    </div>
  );
}
