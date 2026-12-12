import React, { useRef } from 'react';
import { Database, Download, HardDrive, LogOut, Plus, RotateCcw, Upload, X } from 'lucide-react';
import { Bucket, StoredFile } from '../types/storage';
import { formatBytes } from '../utils/formatters';

interface SidebarProps {
  buckets: Bucket[];
  files: StoredFile[];
  activeBucketId: string | null;
  isSearchMode: boolean;
  userEmail?: string | null;
  onSelectBucket: (bucketId: string) => void;
  onOpenCreateBucket: () => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onResetSeed: () => void;
  onSignOut: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  buckets,
  files,
  activeBucketId,
  isSearchMode,
  userEmail,
  onSelectBucket,
  onOpenCreateBucket,
  onExportBackup,
  onImportBackup,
  onResetSeed,
  onSignOut,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const importInputRef = useRef<HTMLInputElement>(null);
  const totalUsedBytes = files.reduce((acc, f) => acc + f.sizeBytes, 0);
  const totalQuotaBytes = Math.max(
    buckets.reduce((acc, b) => acc + b.quotaBytes, 0),
    100 * 1024 * 1024,
  );
  const usagePercent = Math.min(100, Math.round((totalUsedBytes / totalQuotaBytes) * 100));

  const bucketStats = new Map<string, { count: number; bytes: number }>();
  for (const file of files) {
    const prev = bucketStats.get(file.bucketId) ?? { count: 0, bytes: 0 };
    bucketStats.set(file.bucketId, {
      count: prev.count + 1,
      bytes: prev.bytes + file.sizeBytes,
    });
  }

  const content = (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
        <div className="flex items-center gap-2.5 min-w-0">
          <HardDrive className="h-5 w-5 shrink-0 text-blue-700" aria-hidden="true" />
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            EduBucket
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
          aria-label="Tutup menu samping"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="border-b border-slate-200 px-5 py-4">
        <div className="flex items-baseline justify-between text-xs text-slate-500">
          <span>Kapasitas Terpakai</span>
          <span className="font-mono tabular-nums text-slate-700">{usagePercent}%</span>
        </div>
        <div className="mt-1.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
          {formatBytes(totalUsedBytes)}{' '}
          <span className="font-normal text-slate-500">/ {formatBytes(totalQuotaBytes)}</span>
        </div>
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full bg-blue-700 transition-all duration-200"
            style={{ width: `${Math.max(usagePercent, totalUsedBytes > 0 ? 3 : 0)}%` }}
          />
        </div>
        <div className="mt-2.5 flex items-center gap-2 text-xs text-slate-500 tabular-nums">
          <span>{buckets.length} bucket</span>
          <span aria-hidden="true">·</span>
          <span>{files.length} dokumen</span>
        </div>
      </div>

      <div className="flex items-center justify-between px-5 pt-4 pb-2">
        <span className="text-xs font-semibold text-slate-500">Daftar Bucket</span>
        <button
          type="button"
          onClick={onOpenCreateBucket}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          Bucket Baru
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label="Daftar Bucket Storage">
        {buckets.length === 0 ? (
          <div className="px-2 py-6 text-center text-xs text-slate-500">
            Belum ada bucket aktif.
            <button
              type="button"
              onClick={onOpenCreateBucket}
              className="mt-2 block w-full rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Buat Bucket Pertama
            </button>
          </div>
        ) : (
          <ul className="space-y-0.5">
            {buckets.map((bucket) => {
              const stats = bucketStats.get(bucket.id) ?? { count: 0, bytes: 0 };
              const isSelected = !isSearchMode && activeBucketId === bucket.id;
              return (
                <li key={bucket.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectBucket(bucket.id);
                      onCloseMobile();
                    }}
                    className={`group flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-blue-50 text-blue-900'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Database
                        className={`h-4 w-4 shrink-0 ${
                          isSelected ? 'text-blue-700' : 'text-slate-400 group-hover:text-slate-600'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="truncate font-mono text-xs font-medium">
                          {bucket.name}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
                          <span>{stats.count} file</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatBytes(stats.bytes)}</span>
                        </div>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </nav>

      <div className="space-y-2 border-t border-slate-200 p-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onExportBackup}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Ekspor
          </button>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            Impor
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportBackup(file);
              e.target.value = '';
            }}
            className="hidden"
          />
        </div>
        <button
          type="button"
          onClick={onResetSeed}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Data Awal (5 Bucket)
        </button>
        {userEmail && (
          <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
            <span className="truncate font-mono" title={userEmail}>
              {userEmail}
            </span>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-1 font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              title="Keluar akun"
            >
              <LogOut className="h-3 w-3" />
              Keluar
            </button>
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block lg:h-full">{content}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-50 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
