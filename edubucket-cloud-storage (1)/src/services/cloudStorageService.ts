import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { buildDefaultSeed } from '../data/seedData';
import { Bucket, FolderNode, StoredFile } from '../types/storage';
import { detectFileFormat, generateChecksum, getMimeTypeForFormat } from '../utils/formatters';
import { OperationType, db, handleFirestoreError } from './firebaseClient';
import { storageDb } from './storageDb';

const MAX_CLOUD_PAYLOAD_BYTES = 650 * 1024; // ~867 KB base64, safely below Firestore 1MB doc limit

function toIsoDate(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

async function commitDeletesInChunks(
  refs: Array<ReturnType<typeof doc>>,
  pathForError: string,
): Promise<void> {
  const chunkSize = 400;
  for (let i = 0; i < refs.length; i += chunkSize) {
    const batch = writeBatch(db);
    for (const ref of refs.slice(i, i + chunkSize)) {
      batch.delete(ref);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, pathForError);
    }
  }
}

export const cloudStorageService = {
  async ensureInitialSeedForUser(uid: string): Promise<void> {
    const sentinelKey = `edubucket_cloud_seeded_${uid}`;
    const existingQuery = query(
      collection(db, 'buckets'),
      where('ownerId', '==', uid),
      limit(1),
    );

    let existingSnap;
    try {
      existingSnap = await getDocs(existingQuery);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'buckets');
    }

    if (!existingSnap.empty) {
      localStorage.setItem(sentinelKey, 'true');
      return;
    }

    if (localStorage.getItem(sentinelKey) === 'true') {
      return;
    }

    await this.seedDefaultBuckets(uid, false);
    localStorage.setItem(sentinelKey, 'true');
  },

  async seedDefaultBuckets(uid: string, clearExisting: boolean): Promise<void> {
    if (clearExisting) {
      const collectionsToClear = ['filePayloads', 'files', 'folders', 'buckets'] as const;
      for (const colName of collectionsToClear) {
        try {
          const snap = await getDocs(
            query(collection(db, colName), where('ownerId', '==', uid), limit(500)),
          );
          if (!snap.empty) {
            await commitDeletesInChunks(
              snap.docs.map((d) => d.ref),
              colName,
            );
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, colName);
        }
      }
    }

    const seed = await buildDefaultSeed();
    const batch = writeBatch(db);

    for (const bucket of seed.buckets) {
      const ref = doc(db, 'buckets', bucket.id);
      batch.set(ref, {
        id: bucket.id,
        name: bucket.name,
        description: bucket.description,
        region: bucket.region,
        quotaBytes: bucket.quotaBytes,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }

    for (const folder of seed.folders) {
      const ref = doc(db, 'folders', folder.id);
      batch.set(ref, {
        id: folder.id,
        bucketId: folder.bucketId,
        parentId: folder.parentId ?? null,
        name: folder.name,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }

    for (const file of seed.files) {
      const ref = doc(db, 'files', file.id);
      batch.set(ref, {
        id: file.id,
        bucketId: file.bucketId,
        folderId: file.folderId ?? null,
        name: file.name,
        format: file.format,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes,
        checksum: file.checksum,
        previewSummary: (file.previewSummary ?? '').slice(0, 500),
        hasCloudPayload: false,
        ownerId: uid,
        uploadedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'buckets/seed');
    }

    for (const [id, blob] of seed.blobs.entries()) {
      await storageDb.putLocalBlob(id, blob);
    }
    localStorage.setItem(`edubucket_cloud_seeded_${uid}`, 'true');
  },

  subscribeWorkspace(
    uid: string,
    onBuckets: (buckets: Bucket[]) => void,
    onFolders: (folders: FolderNode[]) => void,
    onFiles: (files: StoredFile[]) => void,
  ): () => void {
    const bucketsQuery = query(
      collection(db, 'buckets'),
      where('ownerId', '==', uid),
      limit(100),
    );
    const foldersQuery = query(
      collection(db, 'folders'),
      where('ownerId', '==', uid),
      limit(300),
    );
    const filesQuery = query(
      collection(db, 'files'),
      where('ownerId', '==', uid),
      limit(500),
    );

    const unsubBuckets = onSnapshot(
      bucketsQuery,
      (snapshot) => {
        const items: Bucket[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: String(data.id ?? d.id),
            name: String(data.name ?? ''),
            description: String(data.description ?? ''),
            region: String(data.region ?? 'ap-southeast-1'),
            quotaBytes: Number(data.quotaBytes ?? 50 * 1024 * 1024),
            ownerId: String(data.ownerId ?? uid),
            createdAt: toIsoDate(data.createdAt),
          };
        });
        items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        onBuckets(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'buckets');
      },
    );

    const unsubFolders = onSnapshot(
      foldersQuery,
      (snapshot) => {
        const items: FolderNode[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: String(data.id ?? d.id),
            bucketId: String(data.bucketId ?? ''),
            parentId: data.parentId ? String(data.parentId) : null,
            name: String(data.name ?? ''),
            ownerId: String(data.ownerId ?? uid),
            createdAt: toIsoDate(data.createdAt),
          };
        });
        onFolders(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'folders');
      },
    );

    const unsubFiles = onSnapshot(
      filesQuery,
      (snapshot) => {
        const items: StoredFile[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: String(data.id ?? d.id),
            bucketId: String(data.bucketId ?? ''),
            folderId: data.folderId ? String(data.folderId) : null,
            name: String(data.name ?? ''),
            format: data.format as StoredFile['format'],
            mimeType: String(data.mimeType ?? 'application/octet-stream'),
            sizeBytes: Number(data.sizeBytes ?? 0),
            checksum: String(data.checksum ?? ''),
            previewSummary: data.previewSummary ? String(data.previewSummary) : undefined,
            hasCloudPayload: Boolean(data.hasCloudPayload),
            ownerId: String(data.ownerId ?? uid),
            uploadedAt: toIsoDate(data.uploadedAt),
          };
        });
        onFiles(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'files');
      },
    );

    return () => {
      unsubBuckets();
      unsubFolders();
      unsubFiles();
    };
  },

  async createBucket(uid: string, bucket: Omit<Bucket, 'createdAt' | 'ownerId'>): Promise<void> {
    try {
      await setDoc(doc(db, 'buckets', bucket.id), {
        id: bucket.id,
        name: bucket.name.slice(0, 48),
        description: bucket.description.slice(0, 300),
        region: bucket.region.slice(0, 40),
        quotaBytes: bucket.quotaBytes,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `buckets/${bucket.id}`);
    }
  },

  async deleteBucketCascade(
    bucketId: string,
    folderIds: string[],
    fileIds: string[],
  ): Promise<void> {
    const refs: Array<ReturnType<typeof doc>> = [
      ...fileIds.map((id) => doc(db, 'filePayloads', id)),
      ...fileIds.map((id) => doc(db, 'files', id)),
      ...folderIds.map((id) => doc(db, 'folders', id)),
      doc(db, 'buckets', bucketId),
    ];
    await commitDeletesInChunks(refs, `buckets/${bucketId}`);
  },

  async createFolder(uid: string, folder: Omit<FolderNode, 'createdAt' | 'ownerId'>): Promise<void> {
    try {
      await setDoc(doc(db, 'folders', folder.id), {
        id: folder.id,
        bucketId: folder.bucketId,
        parentId: folder.parentId ?? null,
        name: folder.name.slice(0, 64),
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `folders/${folder.id}`);
    }
  },

  async deleteFoldersCascade(folderIds: string[], fileIds: string[]): Promise<void> {
    const refs: Array<ReturnType<typeof doc>> = [
      ...fileIds.map((id) => doc(db, 'filePayloads', id)),
      ...fileIds.map((id) => doc(db, 'files', id)),
      ...folderIds.map((id) => doc(db, 'folders', id)),
    ];
    await commitDeletesInChunks(refs, 'folders');
  },

  async uploadFile(
    uid: string,
    bucketId: string,
    folderId: string | null,
    rawFile: File,
  ): Promise<StoredFile> {
    const format = detectFileFormat(rawFile);
    if (!format) {
      throw new Error(
        `Format file "${rawFile.name}" tidak didukung. Gunakan PDF, DOCX, XLSX, atau JPG.`,
      );
    }

    const id = `file-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const mimeType = (rawFile.type || getMimeTypeForFormat(format)).slice(0, 128);
    const name = rawFile.name.slice(0, 200);
    const buffer = await rawFile.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const blob = new Blob([bytes], { type: mimeType });
    const canSyncPayload = rawFile.size > 0 && rawFile.size <= MAX_CLOUD_PAYLOAD_BYTES;

    const checksum = generateChecksum(`${id}:${name}:${rawFile.size}`).slice(0, 128);
    const previewSummary = canSyncPayload
      ? `File ${format} tersinkronisasi penuh ke cloud dan dapat dipratinjau dari perangkat lain.`
      : `Metadata file ${format} tersinkronisasi ke cloud (ukuran > 650 KB, konten biner disimpan lokal).`;

    const batch = writeBatch(db);
    batch.set(doc(db, 'files', id), {
      id,
      bucketId,
      folderId: folderId ?? null,
      name,
      format,
      mimeType,
      sizeBytes: rawFile.size,
      checksum,
      previewSummary: previewSummary.slice(0, 500),
      hasCloudPayload: canSyncPayload,
      ownerId: uid,
      uploadedAt: serverTimestamp(),
    });

    if (canSyncPayload) {
      const base64Data = uint8ToBase64(bytes);
      if (base64Data.length <= 920000) {
        batch.set(doc(db, 'filePayloads', id), {
          id,
          bucketId,
          mimeType,
          base64Data,
          ownerId: uid,
          createdAt: serverTimestamp(),
        });
      }
    }

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `files/${id}`);
    }

    await storageDb.putLocalBlob(id, blob);

    return {
      id,
      bucketId,
      folderId,
      name,
      format,
      mimeType,
      sizeBytes: rawFile.size,
      uploadedAt: new Date().toISOString(),
      checksum,
      previewSummary,
      hasCloudPayload: canSyncPayload,
      ownerId: uid,
    };
  },

  async deleteFile(fileId: string): Promise<void> {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'filePayloads', fileId));
    batch.delete(doc(db, 'files', fileId));
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `files/${fileId}`);
    }
    await storageDb.deleteFile(fileId);
  },

  async fetchFileBlob(file: StoredFile): Promise<Blob | null> {
    const local = await storageDb.getFileBlob(file.id);
    if (local) return local;

    if (file.hasCloudPayload) {
      try {
        const snap = await getDoc(doc(db, 'filePayloads', file.id));
        if (snap.exists()) {
          const data = snap.data();
          if (typeof data.base64Data === 'string') {
            const blob = base64ToBlob(
              data.base64Data,
              String(data.mimeType ?? file.mimeType),
            );
            await storageDb.putLocalBlob(file.id, blob);
            return blob;
          }
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `filePayloads/${file.id}`);
      }
    }

    // Regenerate deterministic sample payload on secondary devices for initial seed files
    if (file.id.startsWith('file-') && file.id.length <= 12) {
      const seed = await buildDefaultSeed();
      const seededBlob = seed.blobs.get(file.id) ?? null;
      if (seededBlob) {
        await storageDb.putLocalBlob(file.id, seededBlob);
        return seededBlob;
      }
    }

    return null;
  },

  async importSnapshotToCloud(
    uid: string,
    buckets: Bucket[],
    folders: FolderNode[],
    files: StoredFile[],
  ): Promise<void> {
    const batch = writeBatch(db);
    for (const bucket of buckets) {
      batch.set(doc(db, 'buckets', bucket.id), {
        id: bucket.id,
        name: bucket.name.slice(0, 48),
        description: bucket.description.slice(0, 300),
        region: bucket.region.slice(0, 40),
        quotaBytes: bucket.quotaBytes,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }
    for (const folder of folders) {
      batch.set(doc(db, 'folders', folder.id), {
        id: folder.id,
        bucketId: folder.bucketId,
        parentId: folder.parentId ?? null,
        name: folder.name.slice(0, 64),
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }
    for (const file of files) {
      batch.set(doc(db, 'files', file.id), {
        id: file.id,
        bucketId: file.bucketId,
        folderId: file.folderId ?? null,
        name: file.name.slice(0, 200),
        format: file.format,
        mimeType: file.mimeType.slice(0, 128),
        sizeBytes: file.sizeBytes,
        checksum: file.checksum.slice(0, 128),
        previewSummary: (file.previewSummary ?? '').slice(0, 500),
        hasCloudPayload: Boolean(file.hasCloudPayload),
        ownerId: uid,
        uploadedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'import');
    }
  },
};
