import type { AllowedFileFormat } from '../types/storage.ts';

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exponent);
  return `${exponent === 0 ? value : value.toFixed(1)} ${units[exponent]}`;
}

export function formatDateTime(iso: string): string {
  try {
    const date = new Date(iso);
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return iso;
  }
}

const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.xlsx', '.jpg', '.jpeg'];

export function validateClientFiles(files: File[]): { valid: File[]; invalidNames: string[] } {
  const valid: File[] = [];
  const invalidNames: string[] = [];

  for (const file of files) {
    const lower = file.name.toLowerCase();
    const isAllowed = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (isAllowed) {
      valid.push(file);
    } else {
      invalidNames.push(file.name);
    }
  }

  return { valid, invalidNames };
}

export function getFormatStyle(format: AllowedFileFormat): {
  textColor: string;
  surfaceColor: string;
  label: string;
} {
  switch (format) {
    case 'PDF':
      return { textColor: 'text-red-700', surfaceColor: 'bg-red-50 border-red-200', label: 'PDF' };
    case 'DOCX':
      return { textColor: 'text-blue-700', surfaceColor: 'bg-blue-50 border-blue-200', label: 'DOCX' };
    case 'XLSX':
      return {
        textColor: 'text-emerald-700',
        surfaceColor: 'bg-emerald-50 border-emerald-200',
        label: 'XLSX',
      };
    case 'JPG':
      return {
        textColor: 'text-amber-700',
        surfaceColor: 'bg-amber-50 border-amber-200',
        label: 'JPG',
      };
  }
}
