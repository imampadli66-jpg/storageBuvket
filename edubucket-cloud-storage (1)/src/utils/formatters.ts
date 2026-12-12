import { AllowedFileFormat, FolderNode } from '../types/storage';

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exponent);
  return `${value >= 10 || exponent === 0 ? value.toFixed(0) : value.toFixed(2)} ${units[exponent]}`;
}

export function formatDateTime(isoString: string): string {
  try {
    const date = new Date(isoString);
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return isoString;
  }
}

export function validateBucketName(raw: string): { valid: boolean; normalized: string; error?: string } {
  const normalized = raw.trim().toLowerCase().replace(/\s+/g, '-');
  if (normalized.length < 3 || normalized.length > 48) {
    return { valid: false, normalized, error: 'Nama bucket harus terdiri dari 3 hingga 48 karakter.' };
  }
  if (!/^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Gunakan hanya huruf kecil, angka, dan tanda hubung (-) tanpa diawali atau diakhiri tanda hubung.',
    };
  }
  if (normalized.includes('--')) {
    return { valid: false, normalized, error: 'Nama bucket tidak boleh mengandung tanda hubung ganda (--).' };
  }
  return { valid: true, normalized };
}

export function validateFolderName(raw: string): { valid: boolean; normalized: string; error?: string } {
  const normalized = raw.trim();
  if (!normalized) {
    return { valid: false, normalized, error: 'Nama folder tidak boleh kosong.' };
  }
  if (normalized.length > 64) {
    return { valid: false, normalized, error: 'Nama folder maksimal 64 karakter.' };
  }
  if (/[/\\<>:"|?*]/.test(normalized) || normalized === '.' || normalized === '..') {
    return {
      valid: false,
      normalized,
      error: 'Nama folder tidak boleh mengandung karakter / \\ < > : " | ? *.',
    };
  }
  return { valid: true, normalized };
}

export function detectFileFormat(file: File): AllowedFileFormat | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const mime = file.type.toLowerCase();

  if (ext === 'pdf' || mime === 'application/pdf') return 'PDF';
  if (
    ext === 'docx' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'DOCX';
  }
  if (
    ext === 'xlsx' ||
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    return 'XLSX';
  }
  if (ext === 'jpg' || ext === 'jpeg' || mime === 'image/jpeg') return 'JPG';

  return null;
}

export function getMimeTypeForFormat(format: AllowedFileFormat): string {
  switch (format) {
    case 'PDF':
      return 'application/pdf';
    case 'DOCX':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'XLSX':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'JPG':
      return 'image/jpeg';
  }
}

export function getFolderTrail(folders: FolderNode[], folderId: string | null): FolderNode[] {
  if (!folderId) return [];
  const map = new Map(folders.map((f) => [f.id, f]));
  const trail: FolderNode[] = [];
  let current: FolderNode | undefined = map.get(folderId);
  let guard = 0;

  while (current && guard < 20) {
    trail.unshift(current);
    current = current.parentId ? map.get(current.parentId) : undefined;
    guard++;
  }
  return trail;
}

export function getFolderPathString(folders: FolderNode[], folderId: string | null): string {
  const trail = getFolderTrail(folders, folderId);
  if (trail.length === 0) return '/';
  return `/${trail.map((f) => f.name).join('/')}`;
}

export function generateChecksum(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  return `${hex}${hex.split('').reverse().join('')}`;
}
