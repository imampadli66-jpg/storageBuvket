import { buildDefaultSeed } from '../data/seedData';
import { Bucket, FolderNode, StorageSnapshot, StoredFile } from '../types/storage';
import { detectFileFormat, generateChecksum, getMimeTypeForFormat } from '../utils/formatters';

const DB_NAME = 'EduBucketStorageDB';
const DB_VERSION = 1;
const STORE_BUCKETS = 'buckets';
const STORE_FOLDERS = 'folders';
const STORE_FILES = 'files';
const STORE_BLOBS = 'blobs';
const SEEDED_FLAG_KEY = 'edubucket_seeded_v1';

const memoryFallbackBlobs = new Map<string, Blob>();

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_BUCKETS)) {
        db.createObjectStore(STORE_BUCKETS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_FOLDERS)) {
        db.createObjectStore(STORE_FOLDERS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_FILES)) {
        db.createObjectStore(STORE_FILES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

function getAllFromStore<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

function getBlobFromStore(db: IDBDatabase, key: string): Promise<Blob | null> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readonly');
    const store = tx.objectStore(STORE_BLOBS);
    const req = store.get(key);
    req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

function runWriteTx(
  db: IDBDatabase,
  storeNames: string[],
  executor: (stores: Record<string, IDBObjectStore>) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, 'readwrite');
    const stores: Record<string, IDBObjectStore> = {};
    for (const name of storeNames) {
      stores[name] = tx.objectStore(name);
    }
    executor(stores);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction error'));
  });
}

function saveSnapshotToLocalStorage(snapshot: StorageSnapshot): void {
  try {
    localStorage.setItem('edubucket_snapshot_v1', JSON.stringify(snapshot));
  } catch {
    // Ignore quota errors in fallback mirror
  }
}

function loadSnapshotFromLocalStorage(): StorageSnapshot | null {
  try {
    const raw = localStorage.getItem('edubucket_snapshot_v1');
    if (!raw) return null;
    return JSON.parse(raw) as StorageSnapshot;
  } catch {
    return null;
  }
}

export const storageDb = {
  async loadOrInitialize(): Promise<StorageSnapshot> {
    try {
      const db = await openDatabase();
      const [buckets, folders, files] = await Promise.all([
        getAllFromStore<Bucket>(db, STORE_BUCKETS),
        getAllFromStore<FolderNode>(db, STORE_FOLDERS),
        getAllFromStore<StoredFile>(db, STORE_FILES),
      ]);

      const wasSeeded = localStorage.getItem(SEEDED_FLAG_KEY) === 'true';

      if (buckets.length === 0 && !wasSeeded) {
        const seeded = await this.resetToDefaultSeed();
        db.close();
        return seeded;
      }

      const snapshot: StorageSnapshot = { buckets, folders, files };
      saveSnapshotToLocalStorage(snapshot);
      db.close();
      return snapshot;
    } catch {
      const cached = loadSnapshotFromLocalStorage();
      if (cached) return cached;
      const seed = await buildDefaultSeed();
      for (const [id, blob] of seed.blobs.entries()) {
        memoryFallbackBlobs.set(id, blob);
      }
      const snapshot = { buckets: seed.buckets, folders: seed.folders, files: seed.files };
      saveSnapshotToLocalStorage(snapshot);
      return snapshot;
    }
  },

  async resetToDefaultSeed(): Promise<StorageSnapshot> {
    const seed = await buildDefaultSeed();
    const snapshot: StorageSnapshot = {
      buckets: seed.buckets,
      folders: seed.folders,
      files: seed.files,
    };

    try {
      const db = await openDatabase();
      await runWriteTx(
        db,
        [STORE_BUCKETS, STORE_FOLDERS, STORE_FILES, STORE_BLOBS],
        (stores) => {
          stores[STORE_BUCKETS].clear();
          stores[STORE_FOLDERS].clear();
          stores[STORE_FILES].clear();
          stores[STORE_BLOBS].clear();

          for (const bucket of seed.buckets) stores[STORE_BUCKETS].put(bucket);
          for (const folder of seed.folders) stores[STORE_FOLDERS].put(folder);
          for (const file of seed.files) stores[STORE_FILES].put(file);
          for (const [id, blob] of seed.blobs.entries()) stores[STORE_BLOBS].put(blob, id);
        },
      );
      db.close();
    } catch {
      for (const [id, blob] of seed.blobs.entries()) {
        memoryFallbackBlobs.set(id, blob);
      }
    }

    localStorage.setItem(SEEDED_FLAG_KEY, 'true');
    saveSnapshotToLocalStorage(snapshot);
    return snapshot;
  },

  async createBucket(bucket: Bucket): Promise<void> {
    try {
      const db = await openDatabase();
      await runWriteTx(db, [STORE_BUCKETS], (stores) => {
        stores[STORE_BUCKETS].put(bucket);
      });
      db.close();
    } catch {
      // handled by localStorage mirror
    }
    const cached = loadSnapshotFromLocalStorage();
    if (cached) {
      cached.buckets.push(bucket);
      saveSnapshotToLocalStorage(cached);
    }
  },

  async deleteBucketCascade(bucketId: string, folderIds: string[], fileIds: string[]): Promise<void> {
    try {
      const db = await openDatabase();
      await runWriteTx(
        db,
        [STORE_BUCKETS, STORE_FOLDERS, STORE_FILES, STORE_BLOBS],
        (stores) => {
          stores[STORE_BUCKETS].delete(bucketId);
          for (const fid of folderIds) stores[STORE_FOLDERS].delete(fid);
          for (const fileId of fileIds) {
            stores[STORE_FILES].delete(fileId);
            stores[STORE_BLOBS].delete(fileId);
          }
        },
      );
      db.close();
    } catch {
      for (const fileId of fileIds) memoryFallbackBlobs.delete(fileId);
    }
    const cached = loadSnapshotFromLocalStorage();
    if (cached) {
      const folderSet = new Set(folderIds);
      const fileSet = new Set(fileIds);
      saveSnapshotToLocalStorage({
        buckets: cached.buckets.filter((b) => b.id !== bucketId),
        folders: cached.folders.filter((f) => !folderSet.has(f.id)),
        files: cached.files.filter((f) => !fileSet.has(f.id)),
      });
    }
  },

  async createFolder(folder: FolderNode): Promise<void> {
    try {
      const db = await openDatabase();
      await runWriteTx(db, [STORE_FOLDERS], (stores) => {
        stores[STORE_FOLDERS].put(folder);
      });
      db.close();
    } catch {
      // handled by localStorage mirror
    }
    const cached = loadSnapshotFromLocalStorage();
    if (cached) {
      cached.folders.push(folder);
      saveSnapshotToLocalStorage(cached);
    }
  },

  async deleteFoldersCascade(folderIds: string[], fileIds: string[]): Promise<void> {
    try {
      const db = await openDatabase();
      await runWriteTx(db, [STORE_FOLDERS, STORE_FILES, STORE_BLOBS], (stores) => {
        for (const fid of folderIds) stores[STORE_FOLDERS].delete(fid);
        for (const fileId of fileIds) {
          stores[STORE_FILES].delete(fileId);
          stores[STORE_BLOBS].delete(fileId);
        }
      });
      db.close();
    } catch {
      for (const fileId of fileIds) memoryFallbackBlobs.delete(fileId);
    }
    const cached = loadSnapshotFromLocalStorage();
    if (cached) {
      const folderSet = new Set(folderIds);
      const fileSet = new Set(fileIds);
      saveSnapshotToLocalStorage({
        buckets: cached.buckets,
        folders: cached.folders.filter((f) => !folderSet.has(f.id)),
        files: cached.files.filter((f) => !fileSet.has(f.id)),
      });
    }
  },

  async uploadFile(
    bucketId: string,
    folderId: string | null,
    rawFile: File,
  ): Promise<StoredFile> {
    const format = detectFileFormat(rawFile);
    if (!format) {
      throw new Error(`Format file "${rawFile.name}" tidak didukung. Gunakan PDF, DOCX, XLSX, atau JPG.`);
    }

    const id = `file-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const uploadedAt = new Date().toISOString();
    const record: StoredFile = {
      id,
      bucketId,
      folderId,
      name: rawFile.name,
      format,
      mimeType: rawFile.type || getMimeTypeForFormat(format),
      sizeBytes: rawFile.size,
      uploadedAt,
      checksum: generateChecksum(`${id}:${rawFile.name}:${rawFile.size}:${uploadedAt}`),
      previewSummary: `File ${format} diunggah langsung oleh administrator ke ${bucketId}.`,
    };

    const blob = new Blob([await rawFile.arrayBuffer()], { type: record.mimeType });

    try {
      const db = await openDatabase();
      await runWriteTx(db, [STORE_FILES, STORE_BLOBS], (stores) => {
        stores[STORE_FILES].put(record);
        stores[STORE_BLOBS].put(blob, id);
      });
      db.close();
    } catch {
      memoryFallbackBlobs.set(id, blob);
    }

    const cached = loadSnapshotFromLocalStorage();
    if (cached) {
      cached.files.push(record);
      saveSnapshotToLocalStorage(cached);
    }

    return record;
  },

  async deleteFile(fileId: string): Promise<void> {
    try {
      const db = await openDatabase();
      await runWriteTx(db, [STORE_FILES, STORE_BLOBS], (stores) => {
        stores[STORE_FILES].delete(fileId);
        stores[STORE_BLOBS].delete(fileId);
      });
      db.close();
    } catch {
      memoryFallbackBlobs.delete(fileId);
    }
    const cached = loadSnapshotFromLocalStorage();
    if (cached) {
      saveSnapshotToLocalStorage({
        ...cached,
        files: cached.files.filter((f) => f.id !== fileId),
      });
    }
  },

  async getFileBlob(fileId: string): Promise<Blob | null> {
    try {
      const db = await openDatabase();
      const blob = await getBlobFromStore(db, fileId);
      db.close();
      if (blob) return blob;
    } catch {
      // fallback below
    }
    return memoryFallbackBlobs.get(fileId) ?? null;
  },

  async putLocalBlob(fileId: string, blob: Blob): Promise<void> {
    try {
      const db = await openDatabase();
      await runWriteTx(db, [STORE_BLOBS], (stores) => {
        stores[STORE_BLOBS].put(blob, fileId);
      });
      db.close();
    } catch {
      memoryFallbackBlobs.set(fileId, blob);
    }
  },

  async exportBackupBundle(): Promise<string> {
    const snapshot = await this.loadOrInitialize();
    const blobsBase64: Record<string, { mimeType: string; data: string }> = {};

    for (const file of snapshot.files) {
      const blob = await this.getFileBlob(file.id);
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

    return JSON.stringify(
      {
        version: 1,
        exportedAt: new Date().toISOString(),
        buckets: snapshot.buckets,
        folders: snapshot.folders,
        files: snapshot.files,
        blobsBase64,
      },
      null,
      2,
    );
  },

  async importBackupBundle(rawJson: string): Promise<StorageSnapshot> {
    const parsed = JSON.parse(rawJson) as {
      version?: number;
      buckets?: Bucket[];
      folders?: FolderNode[];
      files?: StoredFile[];
      blobsBase64?: Record<string, { mimeType: string; data: string }>;
    };

    if (
      !parsed ||
      !Array.isArray(parsed.buckets) ||
      !Array.isArray(parsed.folders) ||
      !Array.isArray(parsed.files)
    ) {
      throw new Error('Format file backup EduBucket tidak valid.');
    }

    const decodedBlobs = new Map<string, Blob>();
    if (parsed.blobsBase64) {
      for (const [id, entry] of Object.entries(parsed.blobsBase64)) {
        const binary = atob(entry.data);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        decodedBlobs.set(id, new Blob([bytes], { type: entry.mimeType }));
      }
    }

    const snapshot: StorageSnapshot = {
      buckets: parsed.buckets,
      folders: parsed.folders,
      files: parsed.files,
    };

    try {
      const db = await openDatabase();
      await runWriteTx(
        db,
        [STORE_BUCKETS, STORE_FOLDERS, STORE_FILES, STORE_BLOBS],
        (stores) => {
          stores[STORE_BUCKETS].clear();
          stores[STORE_FOLDERS].clear();
          stores[STORE_FILES].clear();
          stores[STORE_BLOBS].clear();

          for (const bucket of snapshot.buckets) stores[STORE_BUCKETS].put(bucket);
          for (const folder of snapshot.folders) stores[STORE_FOLDERS].put(folder);
          for (const file of snapshot.files) stores[STORE_FILES].put(file);
          for (const [id, blob] of decodedBlobs.entries()) stores[STORE_BLOBS].put(blob, id);
        },
      );
      db.close();
    } catch {
      memoryFallbackBlobs.clear();
      for (const [id, blob] of decodedBlobs.entries()) {
        memoryFallbackBlobs.set(id, blob);
      }
    }

    localStorage.setItem(SEEDED_FLAG_KEY, 'true');
    saveSnapshotToLocalStorage(snapshot);
    return snapshot;
  },
};
