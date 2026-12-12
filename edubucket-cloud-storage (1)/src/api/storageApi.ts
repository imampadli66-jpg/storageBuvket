import type {
  BrowseResponse,
  BucketSummary,
  BucketsResponse,
  FileEntry,
  FolderEntry,
  OfficePreviewResponse,
  SearchResponse,
} from '../types/storage.ts';

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) {
    throw new Error(data.error || `Permintaan gagal (${response.status})`);
  }
  return data;
}

export async function fetchBuckets(): Promise<BucketsResponse> {
  const res = await fetch('/api/buckets');
  return parseJsonOrThrow<BucketsResponse>(res);
}

export async function createBucketApi(
  name: string,
  description: string
): Promise<{ bucket: BucketSummary }> {
  const res = await fetch('/api/buckets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, description }),
  });
  return parseJsonOrThrow<{ bucket: BucketSummary }>(res);
}

export async function deleteBucketApi(bucketName: string): Promise<void> {
  const res = await fetch(`/api/buckets/${encodeURIComponent(bucketName)}`, {
    method: 'DELETE',
  });
  await parseJsonOrThrow(res);
}

export async function browseBucketApi(bucketName: string, folderPath = ''): Promise<BrowseResponse> {
  const params = new URLSearchParams();
  if (folderPath) params.set('path', folderPath);
  const query = params.toString();
  const res = await fetch(
    `/api/buckets/${encodeURIComponent(bucketName)}/browse${query ? `?${query}` : ''}`
  );
  return parseJsonOrThrow<BrowseResponse>(res);
}

export async function createFolderApi(
  bucketName: string,
  name: string,
  parentPath = ''
): Promise<{ folder: FolderEntry }> {
  const res = await fetch(`/api/buckets/${encodeURIComponent(bucketName)}/folders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, parentPath }),
  });
  return parseJsonOrThrow<{ folder: FolderEntry }>(res);
}

export async function deleteFolderApi(bucketName: string, folderPath: string): Promise<void> {
  const params = new URLSearchParams({ path: folderPath });
  const res = await fetch(
    `/api/buckets/${encodeURIComponent(bucketName)}/folders?${params.toString()}`,
    { method: 'DELETE' }
  );
  await parseJsonOrThrow(res);
}

export async function uploadFilesApi(
  bucketName: string,
  folderPath: string,
  files: File[]
): Promise<{ uploaded: FileEntry[] }> {
  const formData = new FormData();
  formData.append('folderPath', folderPath);
  for (const file of files) {
    formData.append('files', file);
  }
  const res = await fetch(`/api/buckets/${encodeURIComponent(bucketName)}/upload`, {
    method: 'POST',
    body: formData,
  });
  return parseJsonOrThrow<{ uploaded: FileEntry[] }>(res);
}

export async function deleteFileApi(bucketName: string, filePath: string): Promise<void> {
  const params = new URLSearchParams({ path: filePath });
  const res = await fetch(
    `/api/buckets/${encodeURIComponent(bucketName)}/files?${params.toString()}`,
    { method: 'DELETE' }
  );
  await parseJsonOrThrow(res);
}

export async function searchFilesApi(
  query: string,
  bucket = '',
  format = ''
): Promise<SearchResponse> {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  if (bucket) params.set('bucket', bucket);
  if (format && format !== 'ALL') params.set('format', format);
  const res = await fetch(`/api/search?${params.toString()}`);
  return parseJsonOrThrow<SearchResponse>(res);
}

export async function resetDemoStorageApi(): Promise<BucketsResponse> {
  const res = await fetch('/api/reset-demo', { method: 'POST' });
  return parseJsonOrThrow<BucketsResponse>(res);
}

export function getFileDownloadUrl(
  bucketName: string,
  filePath: string,
  inline = false
): string {
  const params = new URLSearchParams({ path: filePath });
  if (inline) params.set('inline', '1');
  return `/api/buckets/${encodeURIComponent(bucketName)}/files/download?${params.toString()}`;
}

export async function fetchOfficePreview(
  bucketName: string,
  filePath: string
): Promise<OfficePreviewResponse> {
  const params = new URLSearchParams({ path: filePath });
  const res = await fetch(
    `/api/buckets/${encodeURIComponent(bucketName)}/files/preview?${params.toString()}`
  );
  return parseJsonOrThrow<OfficePreviewResponse>(res);
}
