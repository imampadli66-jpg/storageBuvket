export type AllowedFileFormat = 'PDF' | 'DOCX' | 'XLSX' | 'JPG';

export interface Bucket {
  id: string;
  name: string;
  description: string;
  region: string;
  quotaBytes: number;
  ownerId?: string;
  createdAt: string;
}

export interface FolderNode {
  id: string;
  bucketId: string;
  parentId: string | null;
  name: string;
  ownerId?: string;
  createdAt: string;
}

export interface StoredFile {
  id: string;
  bucketId: string;
  folderId: string | null;
  name: string;
  format: AllowedFileFormat;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  checksum: string;
  previewSummary?: string;
  hasCloudPayload?: boolean;
  ownerId?: string;
}

export interface StorageSnapshot {
  buckets: Bucket[];
  folders: FolderNode[];
  files: StoredFile[];
}

export interface UploadRejection {
  fileName: string;
  reason: string;
}
