import React, { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Folder, Trash2, UploadCloud, X } from 'lucide-react';
import { Bucket, FolderNode, UploadRejection } from '../types/storage';
import {
  detectFileFormat,
  formatBytes,
  getFolderPathString,
  validateBucketName,
  validateFolderName,
} from '../utils/formatters';

interface CreateBucketModalProps {
  existingNames: string[];
  onClose: () => void;
  onCreate: (name: string, description: string) => void;
}

export function CreateBucketModal({
  existingNames,
  onClose,
  onCreate,
}: CreateBucketModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  const validation = validateBucketName(name);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validation.valid) {
      setError(validation.error ?? 'Nama bucket tidak valid.');
      return;
    }
    if (existingNames.includes(validation.normalized)) {
      setError(`Bucket "${validation.normalized}" sudah terdaftar.`);
      return;
    }
    onCreate(
      validation.normalized,
      description.trim() || 'Penyimpanan dokumen akademik institusi',
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Buat Bucket Baru
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Tutup modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div>
            <label htmlFor="bucket-name" className="block text-xs font-medium text-slate-700">
              Nama Bucket
            </label>
            <input
              id="bucket-name"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              placeholder="contoh: bucket-penelitian"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
            {name.trim() && (
              <p className="mt-1.5 text-xs text-slate-500">
                Identifier: <span className="font-mono text-slate-800">{validation.normalized}</span>
              </p>
            )}
          </div>

          <div>
            <label htmlFor="bucket-desc" className="block text-xs font-medium text-slate-700">
              Fungsi / Deskripsi Bucket
            </label>
            <textarea
              id="bucket-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="contoh: Penyimpanan proposal penelitian dan pengabdian dosen"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
            >
              Simpan Bucket
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface CreateFolderModalProps {
  bucketName: string;
  parentPath: string;
  existingFolderNames: string[];
  onClose: () => void;
  onCreate: (name: string) => void;
}

export function CreateFolderModal({
  bucketName,
  parentPath,
  existingFolderNames,
  onClose,
  onCreate,
}: CreateFolderModalProps) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateFolderName(name);
    if (!res.valid) {
      setError(res.error ?? 'Nama folder tidak valid.');
      return;
    }
    if (
      existingFolderNames.some(
        (existing) => existing.toLowerCase() === res.normalized.toLowerCase(),
      )
    ) {
      setError(`Folder "${res.normalized}" sudah ada pada lokasi ini.`);
      return;
    }
    onCreate(res.normalized);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Buat Folder Baru
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Tutup modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            Lokasi target:{' '}
            <span className="font-mono font-medium text-slate-900">
              {bucketName}
              {parentPath === '/' ? '' : parentPath}
            </span>
          </div>

          <div>
            <label htmlFor="folder-name" className="block text-xs font-medium text-slate-700">
              Nama Folder
            </label>
            <input
              id="folder-name"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              placeholder="contoh: Transkrip_Nilai atau Semester_Genap"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
            >
              Buat Folder
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface UploadModalProps {
  buckets: Bucket[];
  folders: FolderNode[];
  initialBucketId: string;
  initialFolderId: string | null;
  onClose: () => void;
  onUpload: (bucketId: string, folderId: string | null, files: File[]) => Promise<{
    uploadedCount: number;
    rejections: UploadRejection[];
  }>;
}

export function UploadModal({
  buckets,
  folders,
  initialBucketId,
  initialFolderId,
  onClose,
  onUpload,
}: UploadModalProps) {
  const [selectedBucketId, setSelectedBucketId] = useState(initialBucketId);
  const [selectedFolderId, setSelectedFolderId] = useState<string>(initialFolderId ?? '');
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [rejections, setRejections] = useState<UploadRejection[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const bucketFolders = folders.filter((f) => f.bucketId === selectedBucketId);

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList) return;
    const valid: File[] = [];
    const rejected: UploadRejection[] = [];

    Array.from(fileList).forEach((file) => {
      const format = detectFileFormat(file);
      if (!format) {
        rejected.push({
          fileName: file.name,
          reason: 'Format tidak didukung. Hanya menerima PDF, DOCX, XLSX, atau JPG.',
        });
      } else {
        valid.push(file);
      }
    });

    setQueuedFiles((prev) => [...prev, ...valid]);
    setRejections((prev) => [...prev, ...rejected]);
  };

  const handleUploadSubmit = async () => {
    if (queuedFiles.length === 0) return;
    setSubmitting(true);
    const result = await onUpload(
      selectedBucketId,
      selectedFolderId || null,
      queuedFiles,
    );
    setSubmitting(false);
    if (result.rejections.length === 0) {
      onClose();
    } else {
      setRejections(result.rejections);
      setQueuedFiles([]);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Unggah Dokumen ke Bucket
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Tutup modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="upload-bucket" className="block text-xs font-medium text-slate-700">
                Bucket Tujuan
              </label>
              <select
                id="upload-bucket"
                value={selectedBucketId}
                onChange={(e) => {
                  setSelectedBucketId(e.target.value);
                  setSelectedFolderId('');
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                {buckets.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="upload-folder" className="block text-xs font-medium text-slate-700">
                Folder Tujuan
              </label>
              <select
                id="upload-folder"
                value={selectedFolderId}
                onChange={(e) => setSelectedFolderId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                <option value="">/ (Root Bucket)</option>
                {bucketFolders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {getFolderPathString(bucketFolders, f.id)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFilesSelected(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
              isDragging
                ? 'border-blue-700 bg-blue-50/70'
                : 'border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50'
            }`}
          >
            <UploadCloud className="h-8 w-8 text-blue-700" />
            <p className="mt-2.5 text-sm font-medium text-slate-800">
              Seret dan lepaskan file di sini, atau klik untuk memilih
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Format didukung: PDF, DOCX, XLSX, JPG
            </p>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.xlsx,.jpg,.jpeg,application/pdf,image/jpeg,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => {
                handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
          </div>

          {queuedFiles.length > 0 && (
            <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
              {queuedFiles.map((file, idx) => (
                <div
                  key={`${file.name}-${idx}`}
                  className="flex items-center justify-between px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                    <span className="truncate font-medium text-slate-800">{file.name}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono tabular-nums text-slate-500">
                      {detectFileFormat(file)} · {formatBytes(file.size)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setQueuedFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-slate-400 hover:text-red-700"
                      aria-label={`Hapus ${file.name} dari antrean`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {rejections.length > 0 && (
            <div className="space-y-1.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {rejections.map((rej, idx) => (
                <div key={`${rej.fileName}-${idx}`} className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    <strong>{rej.fileName}</strong>: {rej.reason}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={queuedFiles.length === 0 || submitting}
              onClick={handleUploadSubmit}
              className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
            >
              {submitting ? 'Mengunggah...' : `Unggah ${queuedFiles.length || ''} File`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ConfirmDeleteModalProps {
  title: string;
  description: string;
  confirmLabel: string;
  onClose: () => void;
  onConfirm: () => void;
}

export function ConfirmDeleteModal({
  title,
  description,
  confirmLabel,
  onClose,
  onConfirm,
}: ConfirmDeleteModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-red-50 p-2 text-red-700">
            <Trash2 className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-base font-semibold text-slate-900">{title}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{description}</p>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-lg bg-red-700 px-4 py-2 text-xs font-medium text-white hover:bg-red-800 whitespace-nowrap"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
