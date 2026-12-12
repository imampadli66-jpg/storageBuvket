import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  AlertCircle,
  ArrowUpLeft,
  CheckCircle2,
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  Menu,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  UploadCloud,
  X,
} from 'lucide-react';
import { FileInspectorDrawer } from './components/FileInspectorDrawer';
import {
  ConfirmDeleteModal,
  CreateBucketModal,
  CreateFolderModal,
  UploadModal,
} from './components/Modals';
import { Sidebar } from './components/Sidebar';
import { cloudStorageService } from './services/cloudStorageService';
import { auth, googleProvider } from './services/firebaseClient';
import { storageDb } from './services/storageDb';
import {
  AllowedFileFormat,
  Bucket,
  FolderNode,
  StoredFile,
  UploadRejection,
} from './types/storage';
import {
  detectFileFormat,
  formatBytes,
  formatDateTime,
  getFolderPathString,
  getFolderTrail,
} from './utils/formatters';

type DeleteTarget =
  | { kind: 'bucket'; bucket: Bucket; folderCount: number; fileCount: number }
  | { kind: 'folder'; folder: FolderNode; nestedFolderCount: number; nestedFileCount: number }
  | { kind: 'file'; file: StoredFile };

interface ToastNotice {
  id: number;
  type: 'success' | 'error';
  message: string;
}

const FORMAT_FILTERS: Array<'ALL' | AllowedFileFormat> = ['ALL', 'PDF', 'DOCX', 'XLSX', 'JPG'];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [buckets, setBuckets] = useState<Bucket[]>([]);
  const [folders, setFolders] = useState<FolderNode[]>([]);
  const [files, setFiles] = useState<StoredFile[]>([]);

  const [activeBucketId, setActiveBucketId] = useState<string | null>(null);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<'all' | 'active'>('all');
  const [formatFilter, setFormatFilter] = useState<'ALL' | AllowedFileFormat>('ALL');

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [createBucketOpen, setCreateBucketOpen] = useState(false);
  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [inspectedFile, setInspectedFile] = useState<StoredFile | null>(null);
  const [workspaceDragging, setWorkspaceDragging] = useState(false);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const notify = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ id: Date.now(), type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setBuckets([]);
        setFolders([]);
        setFiles([]);
        setActiveBucketId(null);
        setActiveFolderId(null);
        setLoading(false);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;

    let cancelled = false;
    let unsubWorkspace: (() => void) | null = null;
    setLoading(true);

    cloudStorageService
      .ensureInitialSeedForUser(user.uid)
      .then(() => {
        if (cancelled) return;
        unsubWorkspace = cloudStorageService.subscribeWorkspace(
          user.uid,
          (nextBuckets) => {
            setBuckets(nextBuckets);
            setActiveBucketId((prev) => {
              if (prev && nextBuckets.some((b) => b.id === prev)) return prev;
              return nextBuckets[0]?.id ?? null;
            });
            setLoading(false);
          },
          (nextFolders) => {
            setFolders(nextFolders);
          },
          (nextFiles) => {
            setFiles(nextFiles);
          },
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setLoading(false);
          notify('error', err instanceof Error ? err.message : 'Gagal memuat data cloud.');
        }
      });

    return () => {
      cancelled = true;
      if (unsubWorkspace) unsubWorkspace();
    };
  }, [authReady, user, notify]);

  const handleSignIn = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan Google.';
      if (msg.includes('unauthorized-domain')) {
        setAuthError(
          'Domain belum terdaftar di Firebase Authorized Domains. Tambahkan domain ini di Firebase Console → Authentication → Settings → Authorized domains.',
        );
      } else {
        setAuthError(msg);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const activeBucket = useMemo(
    () => buckets.find((b) => b.id === activeBucketId) ?? null,
    [buckets, activeBucketId],
  );

  const bucketFolders = useMemo(
    () => folders.filter((f) => f.bucketId === activeBucketId),
    [folders, activeBucketId],
  );

  const breadcrumbTrail = useMemo(
    () => getFolderTrail(bucketFolders, activeFolderId),
    [bucketFolders, activeFolderId],
  );

  const visibleFolders = useMemo(
    () =>
      bucketFolders
        .filter((f) => f.parentId === activeFolderId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [bucketFolders, activeFolderId],
  );

  const visibleFiles = useMemo(
    () =>
      files
        .filter((f) => f.bucketId === activeBucketId && f.folderId === activeFolderId)
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)),
    [files, activeBucketId, activeFolderId],
  );

  const isSearchMode = searchQuery.trim().length > 0 || formatFilter !== 'ALL';

  const searchResults = useMemo(() => {
    if (!isSearchMode) return [];
    const tokens = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return files
      .filter((file) => {
        if (searchScope === 'active' && activeBucketId && file.bucketId !== activeBucketId) {
          return false;
        }
        if (formatFilter !== 'ALL' && file.format !== formatFilter) {
          return false;
        }
        if (tokens.length === 0) return true;
        const bucketName = buckets.find((b) => b.id === file.bucketId)?.name ?? '';
        const folderPath = getFolderPathString(
          folders.filter((f) => f.bucketId === file.bucketId),
          file.folderId,
        );
        const searchable = `${file.name} ${file.format} ${bucketName} ${folderPath}`.toLowerCase();
        return tokens.every((t) => searchable.includes(t));
      })
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  }, [isSearchMode, searchQuery, searchScope, formatFilter, files, buckets, folders, activeBucketId]);

  const totalUsedBytes = useMemo(
    () => files.reduce((sum, f) => sum + f.sizeBytes, 0),
    [files],
  );

  const activeBucketFiles = useMemo(
    () => files.filter((f) => f.bucketId === activeBucketId),
    [files, activeBucketId],
  );

  const activeBucketBytes = useMemo(
    () => activeBucketFiles.reduce((sum, f) => sum + f.sizeBytes, 0),
    [activeBucketFiles],
  );

  const handleSelectBucket = (bucketId: string) => {
    setActiveBucketId(bucketId);
    setActiveFolderId(null);
    setSearchQuery('');
    setFormatFilter('ALL');
  };

  const handleResetSearch = () => {
    setSearchQuery('');
    setFormatFilter('ALL');
    setSearchScope('all');
  };

  const handleCreateBucket = async (name: string, description: string) => {
    if (!user) return;
    const newBucketId = `bkt-${Date.now().toString(36)}`;
    await cloudStorageService.createBucket(user.uid, {
      id: newBucketId,
      name,
      description,
      region: 'ap-southeast-1',
      quotaBytes: 50 * 1024 * 1024,
    });
    setActiveBucketId(newBucketId);
    setActiveFolderId(null);
    setCreateBucketOpen(false);
    notify('success', `Bucket "${name}" berhasil disimpan ke cloud.`);
  };

  const handleCreateFolder = async (name: string) => {
    if (!activeBucketId || !user) return;
    const newFolderId = `fld-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    await cloudStorageService.createFolder(user.uid, {
      id: newFolderId,
      bucketId: activeBucketId,
      parentId: activeFolderId,
      name,
    });
    setCreateFolderOpen(false);
    notify('success', `Folder "${name}" berhasil disinkronkan ke cloud.`);
  };

  const handleUploadFiles = async (
    bucketId: string,
    folderId: string | null,
    rawFiles: File[],
  ): Promise<{ uploadedCount: number; rejections: UploadRejection[] }> => {
    if (!user) return { uploadedCount: 0, rejections: [] };
    const uploaded: StoredFile[] = [];
    const rejections: UploadRejection[] = [];

    for (const rawFile of rawFiles) {
      const format = detectFileFormat(rawFile);
      if (!format) {
        rejections.push({
          fileName: rawFile.name,
          reason: 'Format tidak didukung. Hanya PDF, DOCX, XLSX, atau JPG yang diperbolehkan.',
        });
        continue;
      }
      try {
        const stored = await cloudStorageService.uploadFile(user.uid, bucketId, folderId, rawFile);
        uploaded.push(stored);
      } catch (err) {
        rejections.push({
          fileName: rawFile.name,
          reason: err instanceof Error ? err.message : 'Gagal menyimpan file ke cloud.',
        });
      }
    }

    if (uploaded.length > 0) {
      const targetBucketName = buckets.find((b) => b.id === bucketId)?.name ?? bucketId;
      notify(
        'success',
        `${uploaded.length} file berhasil diunggah ke ${targetBucketName} dan tersinkronisasi.`,
      );
    } else if (rejections.length > 0) {
      notify('error', rejections[0].reason);
    }

    return { uploadedCount: uploaded.length, rejections };
  };

  const handleWorkspaceDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setWorkspaceDragging(false);
    if (!activeBucketId || e.dataTransfer.files.length === 0) return;

    const result = await handleUploadFiles(
      activeBucketId,
      activeFolderId,
      Array.from(e.dataTransfer.files),
    );
    if (result.rejections.length > 0 && result.uploadedCount > 0) {
      notify(
        'error',
        `${result.uploadedCount} file diunggah, ${result.rejections.length} file ditolak (format wajib PDF/DOCX/XLSX/JPG).`,
      );
    }
  };

  const collectNestedFolderIds = (rootFolderId: string): string[] => {
    const collected: string[] = [rootFolderId];
    const queue = [rootFolderId];
    while (queue.length > 0) {
      const current = queue.shift()!;
      const children = folders.filter((f) => f.parentId === current);
      for (const child of children) {
        collected.push(child.id);
        queue.push(child.id);
      }
    }
    return collected;
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;

    if (deleteTarget.kind === 'bucket') {
      const { bucket } = deleteTarget;
      const folderIdsToRemove = folders
        .filter((f) => f.bucketId === bucket.id)
        .map((f) => f.id);
      const fileIdsToRemove = files
        .filter((f) => f.bucketId === bucket.id)
        .map((f) => f.id);

      await cloudStorageService.deleteBucketCascade(
        bucket.id,
        folderIdsToRemove,
        fileIdsToRemove,
      );
      if (activeBucketId === bucket.id) {
        const remaining = buckets.filter((b) => b.id !== bucket.id);
        setActiveBucketId(remaining[0]?.id ?? null);
        setActiveFolderId(null);
      }
      if (inspectedFile?.bucketId === bucket.id) setInspectedFile(null);
      notify('success', `Bucket "${bucket.name}" beserta seluruh isinya berhasil dihapus.`);
    } else if (deleteTarget.kind === 'folder') {
      const { folder } = deleteTarget;
      const folderIds = collectNestedFolderIds(folder.id);
      const folderSet = new Set(folderIds);
      const fileIds = files
        .filter((f) => f.folderId && folderSet.has(f.folderId))
        .map((f) => f.id);

      await cloudStorageService.deleteFoldersCascade(folderIds, fileIds);
      if (activeFolderId && folderSet.has(activeFolderId)) {
        setActiveFolderId(folder.parentId);
      }
      if (inspectedFile?.folderId && folderSet.has(inspectedFile.folderId)) {
        setInspectedFile(null);
      }
      notify('success', `Folder "${folder.name}" berhasil dihapus.`);
    } else {
      const { file } = deleteTarget;
      await cloudStorageService.deleteFile(file.id);
      if (inspectedFile?.id === file.id) setInspectedFile(null);
      notify('success', `File "${file.name}" berhasil dihapus.`);
    }

    setDeleteTarget(null);
  };

  const handleDownloadFile = async (file: StoredFile) => {
    const blob = await cloudStorageService.fetchFileBlob(file);
    if (!blob) {
      notify(
        'error',
        'Konten file > 650 KB hanya tersimpan di perangkat pengunggah atau belum tersedia.',
      );
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleResetSeed = async () => {
    if (!user) return;
    setLoading(true);
    await cloudStorageService.seedDefaultBuckets(user.uid, true);
    setActiveFolderId(null);
    setInspectedFile(null);
    handleResetSearch();
    setLoading(false);
    notify('success', 'Data awal 5 bucket akademik dan sampel dokumen berhasil dipulihkan ke cloud.');
  };

  const handleExportBackup = async () => {
    try {
      const blobsBase64: Record<string, { mimeType: string; data: string }> = {};
      for (const file of files) {
        const blob = await cloudStorageService.fetchFileBlob(file);
        if (!blob) continue;
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
        }
        blobsBase64[file.id] = {
          mimeType: blob.type || file.mimeType,
          data: btoa(binary),
        };
      }
      const json = JSON.stringify(
        {
          version: 1,
          exportedAt: new Date().toISOString(),
          buckets,
          folders,
          files,
          blobsBase64,
        },
        null,
        2,
      );
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `edubucket-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('success', 'Backup data bucket & file berhasil diekspor (.json).');
    } catch {
      notify('error', 'Gagal mengekspor data backup.');
    }
  };

  const handleImportBackup = async (rawFile: File) => {
    if (!user) return;
    try {
      setLoading(true);
      const text = await rawFile.text();
      const snapshot = await storageDb.importBackupBundle(text);
      await cloudStorageService.importSnapshotToCloud(
        user.uid,
        snapshot.buckets,
        snapshot.folders,
        snapshot.files,
      );
      setActiveBucketId(snapshot.buckets[0]?.id ?? null);
      setActiveFolderId(null);
      setInspectedFile(null);
      handleResetSearch();
      notify('success', `Berhasil mengimpor ${snapshot.buckets.length} bucket ke cloud.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'File backup tidak valid.');
    } finally {
      setLoading(false);
    }
  };

  const renderFormatIcon = (format: AllowedFileFormat) => {
    switch (format) {
      case 'JPG':
        return <ImageIcon className="h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />;
      case 'XLSX':
        return <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />;
      default:
        return <FileText className="h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />;
    }
  };

  const getFolderItemCount = (folderId: string) => {
    const subFolders = folders.filter((f) => f.parentId === folderId).length;
    const directFiles = files.filter((f) => f.folderId === folderId).length;
    return subFolders + directFiles;
  };

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-xs font-medium text-slate-500">Memeriksa sesi autentikasi...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8">
          <div className="flex items-center gap-2.5">
            <HardDrive className="h-6 w-6 text-blue-700" aria-hidden="true" />
            <span className="font-display text-xl font-bold tracking-tight text-slate-900">
              EduBucket
            </span>
          </div>

          <h1 className="mt-6 font-display text-lg font-semibold text-slate-900">
            Masuk untuk Sinkronisasi Cloud
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Masuk menggunakan akun Google yang sama di laptop dan HP agar seluruh bucket, folder, serta dokumen yang diunggah langsung muncul di semua perangkat.
          </p>

          {authError && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="button"
            disabled={authLoading}
            onClick={handleSignIn}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 transition-colors"
          >
            {authLoading ? 'Menghubungkan...' : 'Masuk dengan Google'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 text-slate-900">
      <Sidebar
        buckets={buckets}
        files={files}
        activeBucketId={activeBucketId}
        isSearchMode={isSearchMode}
        userEmail={user.email}
        onSelectBucket={handleSelectBucket}
        onOpenCreateBucket={() => setCreateBucketOpen(true)}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        onResetSeed={handleResetSeed}
        onSignOut={handleSignOut}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Bar Contract: Zone 1 (Breadcrumb) — Zone 2 (Search) — Zone 3 (Primary CTA) */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:gap-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Buka daftar bucket"
            >
              <Menu className="h-5 w-5" />
            </button>

            <nav
              aria-label="Breadcrumb lokasi penyimpanan"
              className="flex min-w-0 items-center gap-1.5 text-sm"
            >
              {isSearchMode ? (
                <span className="font-medium text-slate-900 whitespace-nowrap">
                  Pencarian Dokumen
                </span>
              ) : activeBucket ? (
                <>
                  <button
                    type="button"
                    onClick={() => setActiveFolderId(null)}
                    className={`truncate font-mono text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                      activeFolderId === null
                        ? 'text-slate-900'
                        : 'text-slate-500 hover:text-blue-700'
                    }`}
                  >
                    {activeBucket.name}
                  </button>
                  {breadcrumbTrail.map((crumb, index) => {
                    const isLast = index === breadcrumbTrail.length - 1;
                    return (
                      <React.Fragment key={crumb.id}>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                        <button
                          type="button"
                          onClick={() => setActiveFolderId(crumb.id)}
                          className={`truncate max-w-[140px] sm:max-w-[200px] text-xs sm:text-sm transition-colors whitespace-nowrap ${
                            isLast
                              ? 'font-semibold text-slate-900'
                              : 'text-slate-500 hover:text-blue-700'
                          }`}
                        >
                          {crumb.name}
                        </button>
                      </React.Fragment>
                    );
                  })}
                </>
              ) : (
                <span className="text-sm font-medium text-slate-500 whitespace-nowrap">
                  Pilih atau buat bucket
                </span>
              )}
            </nav>
          </div>

          <div className="relative flex-1 max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama file atau kata kunci..."
              aria-label="Cari file berdasarkan nama atau kata kunci"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-9 pl-9 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
                aria-label="Bersihkan kata kunci"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="shrink-0">
            <button
              type="button"
              disabled={buckets.length === 0}
              onClick={() => setUploadModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="h-4 w-4" />
              Unggah File
            </button>
          </div>
        </header>

        {/* Main Workspace Viewport */}
        <main
          className="relative flex-1 overflow-y-auto p-4 sm:p-6 space-y-6"
          onDragOver={(e) => {
            if (!isSearchMode && activeBucket) {
              e.preventDefault();
              setWorkspaceDragging(true);
            }
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) {
              setWorkspaceDragging(false);
            }
          }}
          onDrop={handleWorkspaceDrop}
        >
          {/* Toast notification */}
          {toast && (
            <div
              role="status"
              className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs sm:text-sm ${
                toast.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {toast.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-700" />
                )}
                <span>{toast.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="rounded p-1 hover:bg-black/5"
                aria-label="Tutup notifikasi"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Drag-and-drop overlay */}
          {workspaceDragging && activeBucket && !isSearchMode && (
            <div
              onDragLeave={() => setWorkspaceDragging(false)}
              onDrop={handleWorkspaceDrop}
              className="fixed inset-0 z-30 flex items-center justify-center bg-blue-950/20 backdrop-blur-[1px] p-6"
            >
              <div className="flex max-w-md flex-col items-center rounded-xl border-2 border-dashed border-blue-700 bg-white px-8 py-10 text-center shadow-lg">
                <UploadCloud className="h-10 w-10 text-blue-700" />
                <p className="mt-3 font-display text-base font-semibold text-slate-900">
                  Lepaskan file untuk mengunggah
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Target:{' '}
                  <span className="font-mono font-medium text-slate-900">
                    {activeBucket.name}
                    {getFolderPathString(bucketFolders, activeFolderId) === '/'
                      ? ''
                      : getFolderPathString(bucketFolders, activeFolderId)}
                  </span>
                </p>
                <p className="mt-2 text-xs text-slate-500">Format: PDF, DOCX, XLSX, JPG</p>
              </div>
            </div>
          )}

          {/* 4-column Institutional Storage Overview Strip */}
          <section
            aria-label="Ringkasan kapasitas penyimpanan"
            className="grid grid-cols-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0"
          >
            <div className="px-5 py-4">
              <div className="text-xs text-slate-500">Total Bucket</div>
              <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
                {buckets.length}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-xs text-slate-500">Total Folder</div>
              <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
                {folders.length}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-xs text-slate-500">Total Dokumen</div>
              <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
                {files.length}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-xs text-slate-500">Total Kapasitas Terpakai</div>
              <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
                {formatBytes(totalUsedBytes)}
              </div>
            </div>
          </section>

          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
              {[1, 2, 3, 4].map((row) => (
                <div key={row} className="h-10 w-full rounded bg-slate-100" />
              ))}
            </div>
          ) : isSearchMode ? (
            /* SEARCH RESULTS MODE */
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="flex flex-col gap-4 border-b border-slate-200 px-6 py-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h1 className="font-display text-base font-semibold text-slate-900">
                    Hasil Pencarian Dokumen
                  </h1>
                  <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                    Ditemukan {searchResults.length} file
                    {searchQuery.trim() ? ` untuk kata kunci "${searchQuery.trim()}"` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {/* Segmented Scope Filter */}
                  <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setSearchScope('all')}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        searchScope === 'all'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Semua Bucket
                    </button>
                    <button
                      type="button"
                      disabled={!activeBucket}
                      onClick={() => setSearchScope('active')}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
                        searchScope === 'active'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Bucket Aktif
                    </button>
                  </div>

                  {/* Segmented Format Filter */}
                  <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                    {FORMAT_FILTERS.map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setFormatFilter(fmt)}
                        className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          formatFilter === fmt
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {fmt === 'ALL' ? 'Semua' : fmt}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={handleResetSearch}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset Pencarian
                  </button>
                </div>
              </div>

              {searchResults.length === 0 ? (
                <div className="px-6 py-14 text-center">
                  <p className="text-sm font-medium text-slate-900">
                    Tidak ada dokumen yang cocok dengan pencarian Anda.
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Coba kata kunci lain atau ubah filter format / cakupan bucket.
                  </p>
                  <button
                    type="button"
                    onClick={handleResetSearch}
                    className="mt-4 rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Reset Pencarian
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                        <th className="px-6 py-3 font-medium">Nama File</th>
                        <th className="px-4 py-3 font-medium">Format</th>
                        <th className="px-4 py-3 font-medium">Bucket</th>
                        <th className="px-4 py-3 font-medium">Lokasi Folder</th>
                        <th className="px-4 py-3 text-right font-medium">Ukuran</th>
                        <th className="px-6 py-3 text-right font-medium">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {searchResults.map((file) => {
                        const bucket = buckets.find((b) => b.id === file.bucketId);
                        const folderPath = getFolderPathString(
                          folders.filter((f) => f.bucketId === file.bucketId),
                          file.folderId,
                        );
                        return (
                          <tr
                            key={file.id}
                            className="h-11 hover:bg-slate-50 transition-colors"
                          >
                            <td className="px-6 py-2.5">
                              <button
                                type="button"
                                onClick={() => setInspectedFile(file)}
                                className="flex items-center gap-2.5 text-left font-medium text-slate-900 hover:text-blue-700"
                              >
                                {renderFormatIcon(file.format)}
                                <span className="truncate max-w-[260px]">{file.name}</span>
                              </button>
                            </td>
                            <td className="px-4 py-2.5 font-mono text-slate-600">
                              {file.format}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-slate-700">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveBucketId(file.bucketId);
                                  setActiveFolderId(file.folderId);
                                  handleResetSearch();
                                }}
                                className="hover:text-blue-700 hover:underline"
                              >
                                {bucket?.name ?? file.bucketId}
                              </button>
                            </td>
                            <td className="px-4 py-2.5 font-mono text-slate-500">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveBucketId(file.bucketId);
                                  setActiveFolderId(file.folderId);
                                  handleResetSearch();
                                }}
                                className="hover:text-blue-700 hover:underline"
                              >
                                {folderPath}
                              </button>
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                              {formatBytes(file.sizeBytes)}
                            </td>
                            <td className="px-6 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setInspectedFile(file)}
                                  className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                                  title="Pratinjau dokumen"
                                  aria-label={`Pratinjau ${file.name}`}
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDownloadFile(file)}
                                  className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                                  title="Unduh file"
                                  aria-label={`Unduh ${file.name}`}
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : !activeBucket ? (
            /* NO BUCKET SELECTED / ALL DELETED EMPTY STATE */
            <section className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
              <h1 className="font-display text-lg font-semibold text-slate-900">
                Belum Ada Bucket Aktif
              </h1>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
                Buat bucket baru untuk mulai mengelompokkan dokumen akademik institusi atau pulihkan 5 bucket awal.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setCreateBucketOpen(true)}
                  className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
                >
                  Buat Bucket Baru
                </button>
                <button
                  type="button"
                  onClick={handleResetSeed}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Pulihkan 5 Bucket Awal
                </button>
              </div>
            </section>
          ) : (
            /* ACTIVE BUCKET EXPLORER MODE */
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              {/* Bucket Toolbar */}
              <div className="flex flex-col gap-4 border-b border-slate-200 px-6 py-5 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h1 className="font-mono text-lg font-semibold text-slate-900">
                      {activeBucket.name}
                    </h1>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {bucketFolders.length} folder · {activeBucketFiles.length} file ·{' '}
                      {formatBytes(activeBucketBytes)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs sm:text-sm text-slate-600">
                    {activeBucket.description}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setCreateFolderOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <FolderPlus className="h-3.5 w-3.5 text-slate-600" />
                    Folder Baru
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDeleteTarget({
                        kind: 'bucket',
                        bucket: activeBucket,
                        folderCount: bucketFolders.length,
                        fileCount: activeBucketFiles.length,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus Bucket
                  </button>
                </div>
              </div>

              {/* Inline Drag-and-Drop Strip */}
              <div className="flex flex-col gap-2 border-b border-slate-200 bg-slate-50/70 px-6 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <UploadCloud className="h-4 w-4 shrink-0 text-blue-700" />
                  <span>
                    Seret & lepaskan file ke area daftar di bawah atau klik{' '}
                    <button
                      type="button"
                      onClick={() => setUploadModalOpen(true)}
                      className="font-medium text-blue-700 hover:underline"
                    >
                      Unggah File
                    </button>{' '}
                    (Format: PDF, DOCX, XLSX, JPG)
                  </span>
                </div>
                <div className="font-mono text-[11px] text-slate-500">
                  Path: {activeBucket.name}
                  {getFolderPathString(bucketFolders, activeFolderId) === '/'
                    ? '/'
                    : `${getFolderPathString(bucketFolders, activeFolderId)}/`}
                </div>
              </div>

              {/* Explorer Table */}
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-white text-slate-500">
                      <th className="px-6 py-3 font-medium">Nama Objek</th>
                      <th className="px-4 py-3 font-medium">Tipe / Format</th>
                      <th className="px-4 py-3 font-medium">Lokasi</th>
                      <th className="px-4 py-3 text-right font-medium">Ukuran / Isi</th>
                      <th className="px-4 py-3 font-medium">Diperbarui</th>
                      <th className="px-6 py-3 text-right font-medium">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeFolderId !== null && (
                      <tr className="h-11 hover:bg-slate-50 transition-colors">
                        <td colSpan={6} className="px-6 py-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              const current = bucketFolders.find((f) => f.id === activeFolderId);
                              setActiveFolderId(current?.parentId ?? null);
                            }}
                            className="inline-flex items-center gap-2 font-medium text-slate-600 hover:text-blue-700"
                          >
                            <ArrowUpLeft className="h-4 w-4" />
                            <span>Kembali ke folder induk</span>
                          </button>
                        </td>
                      </tr>
                    )}

                    {/* Folder Rows */}
                    {visibleFolders.map((folder) => {
                      const itemCount = getFolderItemCount(folder.id);
                      return (
                        <tr
                          key={folder.id}
                          className="h-11 hover:bg-slate-50 transition-colors"
                        >
                          <td className="px-6 py-2.5">
                            <button
                              type="button"
                              onClick={() => setActiveFolderId(folder.id)}
                              className="flex items-center gap-2.5 text-left font-medium text-slate-900 hover:text-blue-700"
                            >
                              <Folder className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                              <span>{folder.name}</span>
                            </button>
                          </td>
                          <td className="px-4 py-2.5 text-slate-500">Folder</td>
                          <td className="px-4 py-2.5 font-mono text-slate-500">
                            {getFolderPathString(bucketFolders, folder.id)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                            {itemCount} item
                          </td>
                          <td className="px-4 py-2.5 tabular-nums text-slate-500">
                            {formatDateTime(folder.createdAt)}
                          </td>
                          <td className="px-6 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                const nestedIds = collectNestedFolderIds(folder.id);
                                const nestedSet = new Set(nestedIds);
                                const nestedFiles = files.filter(
                                  (f) => f.folderId && nestedSet.has(f.folderId),
                                ).length;
                                setDeleteTarget({
                                  kind: 'folder',
                                  folder,
                                  nestedFolderCount: nestedIds.length - 1,
                                  nestedFileCount: nestedFiles,
                                });
                              }}
                              className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                              title="Hapus folder"
                              aria-label={`Hapus folder ${folder.name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}

                    {/* File Rows */}
                    {visibleFiles.map((file) => {
                      const folderPath = getFolderPathString(bucketFolders, file.folderId);
                      return (
                        <tr
                          key={file.id}
                          className="h-11 hover:bg-slate-50 transition-colors"
                        >
                          <td className="px-6 py-2.5">
                            <button
                              type="button"
                              onClick={() => setInspectedFile(file)}
                              className="flex items-center gap-2.5 text-left font-medium text-slate-900 hover:text-blue-700"
                            >
                              {renderFormatIcon(file.format)}
                              <span className="truncate max-w-[280px]">{file.name}</span>
                            </button>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-600">{file.format}</td>
                          <td className="px-4 py-2.5 font-mono text-slate-500">{folderPath}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            {formatBytes(file.sizeBytes)}
                          </td>
                          <td className="px-4 py-2.5 tabular-nums text-slate-500">
                            {formatDateTime(file.uploadedAt)}
                          </td>
                          <td className="px-6 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setInspectedFile(file)}
                                className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                                title="Pratinjau dokumen"
                                aria-label={`Pratinjau ${file.name}`}
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadFile(file)}
                                className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                                title="Unduh file"
                                aria-label={`Unduh ${file.name}`}
                              >
                                <Download className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ kind: 'file', file })}
                                className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                                title="Hapus file"
                                aria-label={`Hapus ${file.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}

                    {/* Empty Folder State */}
                    {visibleFolders.length === 0 && visibleFiles.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-6 py-14 text-center">
                          <p className="text-sm font-medium text-slate-900">
                            Folder ini belum memiliki dokumen atau subfolder.
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            Seret file PDF, DOCX, XLSX, atau JPG ke area ini, atau gunakan tombol di bawah.
                          </p>
                          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => setUploadModalOpen(true)}
                              className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
                            >
                              Unggah File
                            </button>
                            <button
                              type="button"
                              onClick={() => setCreateFolderOpen(true)}
                              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Buat Subfolder
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Modals & Inspector Drawer */}
      {createBucketOpen && (
        <CreateBucketModal
          existingNames={buckets.map((b) => b.name)}
          onClose={() => setCreateBucketOpen(false)}
          onCreate={handleCreateBucket}
        />
      )}

      {createFolderOpen && activeBucket && (
        <CreateFolderModal
          bucketName={activeBucket.name}
          parentPath={getFolderPathString(bucketFolders, activeFolderId)}
          existingFolderNames={visibleFolders.map((f) => f.name)}
          onClose={() => setCreateFolderOpen(false)}
          onCreate={handleCreateFolder}
        />
      )}

      {uploadModalOpen && activeBucket && (
        <UploadModal
          buckets={buckets}
          folders={folders}
          initialBucketId={activeBucket.id}
          initialFolderId={activeFolderId}
          onClose={() => setUploadModalOpen(false)}
          onUpload={handleUploadFiles}
        />
      )}

      {deleteTarget && (
        <ConfirmDeleteModal
          title={
            deleteTarget.kind === 'bucket'
              ? `Hapus Bucket "${deleteTarget.bucket.name}"?`
              : deleteTarget.kind === 'folder'
                ? `Hapus Folder "${deleteTarget.folder.name}"?`
                : `Hapus File "${deleteTarget.file.name}"?`
          }
          description={
            deleteTarget.kind === 'bucket'
              ? `Tindakan ini akan menghapus bucket beserta ${deleteTarget.folderCount} folder dan ${deleteTarget.fileCount} file di dalamnya secara permanen.`
              : deleteTarget.kind === 'folder'
                ? `Folder ini beserta ${deleteTarget.nestedFolderCount} subfolder dan ${deleteTarget.nestedFileCount} file di dalamnya akan dihapus.`
                : 'Dokumen ini akan dihapus permanen dari bucket penyimpanan.'
          }
          confirmLabel={
            deleteTarget.kind === 'bucket'
              ? 'Ya, Hapus Bucket'
              : deleteTarget.kind === 'folder'
                ? 'Ya, Hapus Folder'
                : 'Ya, Hapus File'
          }
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      )}

      <FileInspectorDrawer
        file={inspectedFile}
        buckets={buckets}
        folders={folders}
        onClose={() => setInspectedFile(null)}
        onDownload={handleDownloadFile}
        onRequestDelete={(file) => setDeleteTarget({ kind: 'file', file })}
      />
    </div>
  );
}
