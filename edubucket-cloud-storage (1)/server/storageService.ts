import fs from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';
import type {
  AllowedFileFormat,
  BreadcrumbItem,
  BrowseResponse,
  BucketSummary,
  BucketsResponse,
  FileEntry,
  FolderEntry,
  OfficePreviewResponse,
  SearchResponse,
  XlsxSheetPreview,
} from '../src/types/storage.ts';
import { INITIAL_BUCKETS } from './seedData.ts';

export const STORAGE_ROOT = path.resolve(
  process.env.STORAGE_DIR ||
    (process.env.VERCEL ? '/tmp/edubucket-storage' : path.join(process.cwd(), 'storage'))
);
export const BUCKETS_ROOT = path.join(STORAGE_ROOT, 'buckets');
const METADATA_FILE = path.join(STORAGE_ROOT, 'metadata.json');
const SEED_MARKER_FILE = path.join(STORAGE_ROOT, '.seeded');

interface BucketMetadataRecord {
  description: string;
  createdAt: string;
}

interface StorageMetadata {
  buckets: Record<string, BucketMetadataRecord>;
}

const ALLOWED_EXTENSION_MAP: Record<string, { format: AllowedFileFormat; mimeType: string }> = {
  '.pdf': { format: 'PDF', mimeType: 'application/pdf' },
  '.docx': {
    format: 'DOCX',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  '.xlsx': {
    format: 'XLSX',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  },
  '.jpg': { format: 'JPG', mimeType: 'image/jpeg' },
  '.jpeg': { format: 'JPG', mimeType: 'image/jpeg' },
};

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/jpeg',
  'image/pjpeg',
  'application/octet-stream',
]);

export class StorageError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function validateBucketName(rawName: string): string {
  const name = rawName.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-_]{1,61}[a-z0-9]$/.test(name)) {
    throw new StorageError(
      'Nama bucket harus 3–63 karakter, huruf kecil, angka, tanda hubung (-), atau garis bawah (_), serta diawali/diakhiri huruf atau angka.',
      400
    );
  }
  return name;
}

export function validateFolderName(rawName: string): string {
  const name = rawName.trim();
  if (!name || name.length > 80) {
    throw new StorageError('Nama folder harus 1–80 karakter.', 400);
  }
  if (
    name === '.' ||
    name === '..' ||
    name.includes('/') ||
    name.includes('\\') ||
    name.includes('\0') ||
    !/^[a-zA-Z0-9 _.-]+$/.test(name)
  ) {
    throw new StorageError(
      'Nama folder hanya boleh berisi huruf, angka, spasi, titik, tanda hubung (-), atau garis bawah (_).',
      400
    );
  }
  return name;
}

export function normalizeRelativePath(rawPath: string | undefined): string {
  if (!rawPath) return '';
  const cleaned = rawPath
    .replace(/\\/g, '/')
    .split('/')
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);

  for (const segment of cleaned) {
    if (segment === '.' || segment === '..' || segment.includes('\0')) {
      throw new StorageError('Path folder tidak valid.', 400);
    }
  }
  return cleaned.join('/');
}

export function resolveSafeBucketPath(bucketName: string, relativePath = ''): string {
  const safeBucket = validateBucketName(bucketName);
  const bucketRoot = path.resolve(BUCKETS_ROOT, safeBucket);
  if (!bucketRoot.startsWith(BUCKETS_ROOT + path.sep)) {
    throw new StorageError('Akses bucket tidak valid.', 400);
  }

  const normalizedRel = normalizeRelativePath(relativePath);
  if (!normalizedRel) {
    return bucketRoot;
  }

  const resolvedTarget = path.resolve(bucketRoot, normalizedRel);
  if (!resolvedTarget.startsWith(bucketRoot + path.sep)) {
    throw new StorageError('Path tidak berada di dalam bucket yang diizinkan.', 400);
  }
  return resolvedTarget;
}

export function getFileFormatInfo(
  filename: string,
  mimeType?: string
): { format: AllowedFileFormat; mimeType: string } {
  const ext = path.extname(filename).toLowerCase();
  const mapped = ALLOWED_EXTENSION_MAP[ext];
  if (!mapped) {
    throw new StorageError(
      `Format file "${ext || 'tanpa ekstensi'}" tidak didukung. Gunakan format PDF, DOCX, XLSX, atau JPG.`,
      400
    );
  }
  if (mimeType && !ALLOWED_MIME_TYPES.has(mimeType.toLowerCase())) {
    throw new StorageError(
      `Tipe MIME "${mimeType}" tidak diizinkan. Gunakan dokumen PDF, DOCX, XLSX, atau JPG.`,
      400
    );
  }
  return mapped;
}

export function sanitizeFileName(rawName: string): string {
  const base = path.basename(rawName).replace(/\0/g, '').trim();
  const ext = path.extname(base).toLowerCase();
  const stem = path
    .basename(base, path.extname(base))
    .replace(/[^a-zA-Z0-9._ -]/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 120);
  const safeStem = stem || `dokumen_${Date.now()}`;
  return `${safeStem}${ext}`;
}

async function readMetadata(): Promise<StorageMetadata> {
  try {
    const raw = await fs.readFile(METADATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as StorageMetadata;
    if (parsed && typeof parsed.buckets === 'object') {
      return parsed;
    }
  } catch {
    // Fallback to empty metadata when not yet created
  }
  return { buckets: {} };
}

async function writeMetadata(metadata: StorageMetadata): Promise<void> {
  await fs.mkdir(STORAGE_ROOT, { recursive: true });
  await fs.writeFile(METADATA_FILE, JSON.stringify(metadata, null, 2), 'utf8');
}

async function ensureSeedInternal(forceReset = false): Promise<void> {
  await fs.mkdir(BUCKETS_ROOT, { recursive: true });

  if (!forceReset) {
    try {
      await fs.access(SEED_MARKER_FILE);
      return;
    } catch {
      // Not seeded yet
    }
  } else {
    await fs.rm(BUCKETS_ROOT, { recursive: true, force: true });
    await fs.mkdir(BUCKETS_ROOT, { recursive: true });
  }

  const metadata: StorageMetadata = forceReset ? { buckets: {} } : await readMetadata();
  const nowIso = new Date().toISOString();

  for (const bucket of INITIAL_BUCKETS) {
    const bucketDir = resolveSafeBucketPath(bucket.name);
    await fs.mkdir(bucketDir, { recursive: true });

    if (!metadata.buckets[bucket.name]) {
      metadata.buckets[bucket.name] = {
        description: bucket.description,
        createdAt: nowIso,
      };
    }

    for (const folder of bucket.folders) {
      const folderDir = resolveSafeBucketPath(bucket.name, folder);
      await fs.mkdir(folderDir, { recursive: true });
    }

    for (const fileDef of bucket.files) {
      const targetDir = resolveSafeBucketPath(bucket.name, fileDef.folderPath);
      await fs.mkdir(targetDir, { recursive: true });
      const targetFile = path.join(targetDir, fileDef.fileName);
      try {
        await fs.access(targetFile);
      } catch {
        await fs.writeFile(targetFile, fileDef.buffer());
      }
    }
  }

  await writeMetadata(metadata);
  await fs.writeFile(SEED_MARKER_FILE, nowIso, 'utf8');
}

export async function initializeStorage(): Promise<void> {
  await ensureSeedInternal(false);
}

export async function resetDemoStorage(): Promise<BucketsResponse> {
  await ensureSeedInternal(true);
  return listBuckets();
}

async function computeDirectoryStats(
  dirPath: string
): Promise<{ fileCount: number; folderCount: number; totalSizeBytes: number }> {
  let fileCount = 0;
  let folderCount = 0;
  let totalSizeBytes = 0;

  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      folderCount += 1;
      const sub = await computeDirectoryStats(fullPath);
      fileCount += sub.fileCount;
      folderCount += sub.folderCount;
      totalSizeBytes += sub.totalSizeBytes;
    } else if (entry.isFile()) {
      const stat = await fs.stat(fullPath);
      fileCount += 1;
      totalSizeBytes += stat.size;
    }
  }

  return { fileCount, folderCount, totalSizeBytes };
}

export async function listBuckets(): Promise<BucketsResponse> {
  await initializeStorage();
  const metadata = await readMetadata();
  const entries = await fs.readdir(BUCKETS_ROOT, { withFileTypes: true });

  const buckets: BucketSummary[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const bucketDir = path.join(BUCKETS_ROOT, entry.name);
    const stats = await computeDirectoryStats(bucketDir);
    const dirStat = await fs.stat(bucketDir);
    const meta = metadata.buckets[entry.name];

    buckets.push({
      name: entry.name,
      description: meta?.description || 'Penyimpanan dokumen akademik',
      createdAt: meta?.createdAt || dirStat.birthtime.toISOString(),
      fileCount: stats.fileCount,
      folderCount: stats.folderCount,
      totalSizeBytes: stats.totalSizeBytes,
    });
  }

  buckets.sort((a, b) => a.name.localeCompare(b.name));

  const summary = buckets.reduce(
    (acc, bucket) => {
      acc.totalBuckets += 1;
      acc.totalFiles += bucket.fileCount;
      acc.totalUsedBytes += bucket.totalSizeBytes;
      return acc;
    },
    { totalBuckets: 0, totalFiles: 0, totalUsedBytes: 0 }
  );

  return { buckets, summary };
}

export async function createBucket(nameInput: string, descriptionInput?: string): Promise<BucketSummary> {
  await initializeStorage();
  const name = validateBucketName(nameInput);
  const bucketDir = resolveSafeBucketPath(name);

  try {
    await fs.access(bucketDir);
    throw new StorageError(`Bucket "${name}" sudah ada.`, 409);
  } catch (err) {
    if (err instanceof StorageError) throw err;
  }

  await fs.mkdir(bucketDir, { recursive: true });
  const metadata = await readMetadata();
  const createdAt = new Date().toISOString();
  const description = (descriptionInput || '').trim() || 'Penyimpanan dokumen akademik';
  metadata.buckets[name] = { description, createdAt };
  await writeMetadata(metadata);

  return {
    name,
    description,
    createdAt,
    fileCount: 0,
    folderCount: 0,
    totalSizeBytes: 0,
  };
}

export async function deleteBucket(bucketName: string): Promise<void> {
  await initializeStorage();
  const safeName = validateBucketName(bucketName);
  const bucketDir = resolveSafeBucketPath(safeName);

  try {
    await fs.access(bucketDir);
  } catch {
    throw new StorageError(`Bucket "${safeName}" tidak ditemukan.`, 404);
  }

  await fs.rm(bucketDir, { recursive: true, force: true });
  const metadata = await readMetadata();
  delete metadata.buckets[safeName];
  await writeMetadata(metadata);
}

export async function browseBucket(bucketName: string, rawPath = ''): Promise<BrowseResponse> {
  await initializeStorage();
  const safeBucket = validateBucketName(bucketName);
  const currentPath = normalizeRelativePath(rawPath);
  const bucketDir = resolveSafeBucketPath(safeBucket);
  const targetDir = resolveSafeBucketPath(safeBucket, currentPath);

  try {
    const stat = await fs.stat(bucketDir);
    if (!stat.isDirectory()) {
      throw new StorageError(`Bucket "${safeBucket}" tidak ditemukan.`, 404);
    }
  } catch (err) {
    if (err instanceof StorageError) throw err;
    throw new StorageError(`Bucket "${safeBucket}" tidak ditemukan.`, 404);
  }

  try {
    const stat = await fs.stat(targetDir);
    if (!stat.isDirectory()) {
      throw new StorageError(`Folder "${currentPath}" tidak ditemukan.`, 404);
    }
  } catch (err) {
    if (err instanceof StorageError) throw err;
    throw new StorageError(`Folder "${currentPath}" tidak ditemukan.`, 404);
  }

  const metadata = await readMetadata();
  const bucketStats = await computeDirectoryStats(bucketDir);
  const bucketStat = await fs.stat(bucketDir);
  const bucketSummary: BucketSummary = {
    name: safeBucket,
    description: metadata.buckets[safeBucket]?.description || 'Penyimpanan dokumen akademik',
    createdAt: metadata.buckets[safeBucket]?.createdAt || bucketStat.birthtime.toISOString(),
    fileCount: bucketStats.fileCount,
    folderCount: bucketStats.folderCount,
    totalSizeBytes: bucketStats.totalSizeBytes,
  };

  const breadcrumbs: BreadcrumbItem[] = [{ label: safeBucket, path: '' }];
  if (currentPath) {
    const segments = currentPath.split('/');
    let accPath = '';
    for (const seg of segments) {
      accPath = accPath ? `${accPath}/${seg}` : seg;
      breadcrumbs.push({ label: seg, path: accPath });
    }
  }

  const entries = await fs.readdir(targetDir, { withFileTypes: true });
  const folders: FolderEntry[] = [];
  const files: FileEntry[] = [];

  for (const entry of entries) {
    const fullPath = path.join(targetDir, entry.name);
    const relPath = currentPath ? `${currentPath}/${entry.name}` : entry.name;

    if (entry.isDirectory()) {
      const subStats = await computeDirectoryStats(fullPath);
      const stat = await fs.stat(fullPath);
      folders.push({
        name: entry.name,
        path: relPath,
        itemCount: subStats.fileCount + subStats.folderCount,
        totalSizeBytes: subStats.totalSizeBytes,
        updatedAt: stat.mtime.toISOString(),
      });
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      const formatInfo = ALLOWED_EXTENSION_MAP[ext];
      if (!formatInfo) continue;
      const stat = await fs.stat(fullPath);
      files.push({
        name: entry.name,
        path: relPath,
        folderPath: currentPath,
        bucketName: safeBucket,
        format: formatInfo.format,
        mimeType: formatInfo.mimeType,
        sizeBytes: stat.size,
        updatedAt: stat.mtime.toISOString(),
      });
    }
  }

  folders.sort((a, b) => a.name.localeCompare(b.name));
  files.sort((a, b) => a.name.localeCompare(b.name));

  return {
    bucket: bucketSummary,
    currentPath,
    breadcrumbs,
    folders,
    files,
  };
}

export async function createFolder(
  bucketName: string,
  folderNameInput: string,
  parentPathInput = ''
): Promise<FolderEntry> {
  await initializeStorage();
  const safeBucket = validateBucketName(bucketName);
  const safeFolder = validateFolderName(folderNameInput);
  const parentPath = normalizeRelativePath(parentPathInput);

  const parentDir = resolveSafeBucketPath(safeBucket, parentPath);
  try {
    const stat = await fs.stat(parentDir);
    if (!stat.isDirectory()) {
      throw new StorageError('Folder induk tidak ditemukan.', 404);
    }
  } catch (err) {
    if (err instanceof StorageError) throw err;
    throw new StorageError('Bucket atau folder induk tidak ditemukan.', 404);
  }

  const relPath = parentPath ? `${parentPath}/${safeFolder}` : safeFolder;
  const targetDir = resolveSafeBucketPath(safeBucket, relPath);

  try {
    await fs.access(targetDir);
    throw new StorageError(`Folder "${safeFolder}" sudah ada di lokasi ini.`, 409);
  } catch (err) {
    if (err instanceof StorageError) throw err;
  }

  await fs.mkdir(targetDir, { recursive: true });
  const stat = await fs.stat(targetDir);

  return {
    name: safeFolder,
    path: relPath,
    itemCount: 0,
    totalSizeBytes: 0,
    updatedAt: stat.mtime.toISOString(),
  };
}

export async function deleteFolder(bucketName: string, folderPathInput: string): Promise<void> {
  await initializeStorage();
  const safeBucket = validateBucketName(bucketName);
  const relPath = normalizeRelativePath(folderPathInput);
  if (!relPath) {
    throw new StorageError('Path folder wajib diisi.', 400);
  }

  const targetDir = resolveSafeBucketPath(safeBucket, relPath);
  try {
    const stat = await fs.stat(targetDir);
    if (!stat.isDirectory()) {
      throw new StorageError('Folder tidak ditemukan.', 404);
    }
  } catch (err) {
    if (err instanceof StorageError) throw err;
    throw new StorageError('Folder tidak ditemukan.', 404);
  }

  await fs.rm(targetDir, { recursive: true, force: true });
}

export async function saveUploadedFiles(
  bucketName: string,
  folderPathInput: string,
  uploadedFiles: Express.Multer.File[]
): Promise<FileEntry[]> {
  await initializeStorage();
  const safeBucket = validateBucketName(bucketName);
  const folderPath = normalizeRelativePath(folderPathInput);
  const targetDir = resolveSafeBucketPath(safeBucket, folderPath);

  try {
    const stat = await fs.stat(targetDir);
    if (!stat.isDirectory()) {
      throw new StorageError('Folder tujuan tidak ditemukan.', 404);
    }
  } catch (err) {
    if (err instanceof StorageError) throw err;
    throw new StorageError('Bucket atau folder tujuan tidak ditemukan.', 404);
  }

  if (!uploadedFiles.length) {
    throw new StorageError('Pilih minimal satu file untuk diunggah.', 400);
  }

  // Validate all files before writing any to disk
  const prepared = uploadedFiles.map((file) => {
    const formatInfo = getFileFormatInfo(file.originalname, file.mimetype);
    const cleanName = sanitizeFileName(file.originalname);
    return { file, formatInfo, cleanName };
  });

  const savedEntries: FileEntry[] = [];

  for (const item of prepared) {
    let finalName = item.cleanName;
    const ext = path.extname(finalName);
    const stem = path.basename(finalName, ext);
    let counter = 1;

    while (true) {
      const candidatePath = path.join(targetDir, finalName);
      try {
        await fs.access(candidatePath);
        finalName = `${stem}_(${counter})${ext}`;
        counter += 1;
      } catch {
        break;
      }
    }

    const relFilePath = folderPath ? `${folderPath}/${finalName}` : finalName;
    const absoluteTarget = resolveSafeBucketPath(safeBucket, relFilePath);
    await fs.writeFile(absoluteTarget, item.file.buffer);
    const stat = await fs.stat(absoluteTarget);

    savedEntries.push({
      name: finalName,
      path: relFilePath,
      folderPath,
      bucketName: safeBucket,
      format: item.formatInfo.format,
      mimeType: item.formatInfo.mimeType,
      sizeBytes: stat.size,
      updatedAt: stat.mtime.toISOString(),
    });
  }

  return savedEntries;
}

async function detectImageMimeType(filePath: string, fallbackMime: string): Promise<string> {
  try {
    const handle = await fs.open(filePath, 'r');
    try {
      const buf = Buffer.alloc(12);
      const { bytesRead } = await handle.read(buf, 0, 12, 0);
      if (bytesRead >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
        return 'image/jpeg';
      }
      if (
        bytesRead >= 8 &&
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47
      ) {
        return 'image/png';
      }
      if (
        bytesRead >= 12 &&
        buf.toString('ascii', 0, 4) === 'RIFF' &&
        buf.toString('ascii', 8, 12) === 'WEBP'
      ) {
        return 'image/webp';
      }
      if (bytesRead >= 6 && buf.toString('ascii', 0, 3) === 'GIF') {
        return 'image/gif';
      }
    } finally {
      await handle.close();
    }
  } catch {
    // Fallback below
  }
  return fallbackMime;
}

export async function getFileForDownload(
  bucketName: string,
  filePathInput: string
): Promise<{ absolutePath: string; fileName: string; format: AllowedFileFormat; mimeType: string }> {
  await initializeStorage();
  const safeBucket = validateBucketName(bucketName);
  const relPath = normalizeRelativePath(filePathInput);
  if (!relPath) {
    throw new StorageError('Path file wajib diisi.', 400);
  }

  const absolutePath = resolveSafeBucketPath(safeBucket, relPath);
  try {
    const stat = await fs.stat(absolutePath);
    if (!stat.isFile()) {
      throw new StorageError('File tidak ditemukan.', 404);
    }
  } catch (err) {
    if (err instanceof StorageError) throw err;
    throw new StorageError('File tidak ditemukan.', 404);
  }

  const fileName = path.basename(absolutePath);
  const formatInfo = getFileFormatInfo(fileName);
  const mimeType =
    formatInfo.format === 'JPG'
      ? await detectImageMimeType(absolutePath, formatInfo.mimeType)
      : formatInfo.mimeType;

  return {
    absolutePath,
    fileName,
    format: formatInfo.format,
    mimeType,
  };
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function extractXmlText(xmlFragment: string): string {
  const withBreaks = xmlFragment
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<w:br\b[^>]*\/>/g, '\n');
  const stripped = withBreaks.replace(/<[^>]+>/g, '');
  return decodeXmlEntities(stripped).trim();
}

function parseDocxXml(documentXml: string): { paragraphs: string[]; tables: string[][][] } {
  const tables: string[][][] = [];
  const tableBlocks = documentXml.match(/<w:tbl\b[\s\S]*?<\/w:tbl>/g) ?? [];
  for (const tbl of tableBlocks) {
    const rows: string[][] = [];
    const rowBlocks = tbl.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) ?? [];
    for (const rowXml of rowBlocks) {
      const cells: string[] = [];
      const cellBlocks = rowXml.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) ?? [];
      for (const cellXml of cellBlocks) {
        const cellParas = cellXml.match(/<w:p\b[\s\S]*?<\/w:p>/g) ?? [];
        const text = cellParas.map(extractXmlText).filter(Boolean).join(' ');
        cells.push(text);
      }
      if (cells.length > 0) rows.push(cells);
    }
    if (rows.length > 0) tables.push(rows);
  }

  const withoutTables = documentXml.replace(/<w:tbl\b[\s\S]*?<\/w:tbl>/g, '');
  const paraBlocks = withoutTables.match(/<w:p\b[\s\S]*?<\/w:p>/g) ?? [];
  const paragraphs = paraBlocks.map(extractXmlText).filter((p) => p.length > 0);

  return { paragraphs, tables };
}

function columnLettersToIndex(colRef: string): number {
  let col = 0;
  for (let i = 0; i < colRef.length; i++) {
    col = col * 26 + (colRef.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siMatches = xml.match(/<si\b[\s\S]*?<\/si>/g) ?? [];
  for (const si of siMatches) {
    const tMatches = si.match(/<t\b[^>]*>[\s\S]*?<\/t>/g) ?? [];
    const combined = tMatches
      .map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, '')))
      .join('');
    strings.push(combined);
  }
  return strings;
}

function parseWorksheetRows(sheetXml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = [];
  const rowMatches = sheetXml.match(/<row\b[\s\S]*?<\/row>/g) ?? [];

  for (const rowXml of rowMatches.slice(0, 200)) {
    const rowCells: string[] = [];
    const cellMatches = rowXml.match(/<c\b[\s\S]*?(?:\/>|<\/c>)/g) ?? [];

    for (const cellXml of cellMatches) {
      const refMatch = cellXml.match(/\br="([A-Z]+)\d+"/);
      const colIdx = refMatch ? columnLettersToIndex(refMatch[1]) : rowCells.length;
      const typeMatch = cellXml.match(/\bt="([^"]+)"/);
      const cellType = typeMatch ? typeMatch[1] : '';

      let value = '';
      if (cellType === 'inlineStr') {
        const tMatches = cellXml.match(/<t\b[^>]*>[\s\S]*?<\/t>/g) ?? [];
        value = tMatches.map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, ''))).join('');
      } else {
        const vMatch = cellXml.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
        const rawVal = vMatch ? decodeXmlEntities(vMatch[1].trim()) : '';
        if (cellType === 's') {
          const idx = Number(rawVal);
          value = Number.isInteger(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : rawVal;
        } else if (cellType === 'b') {
          value = rawVal === '1' ? 'TRUE' : 'FALSE';
        } else {
          value = rawVal;
        }
      }

      while (rowCells.length < colIdx) {
        rowCells.push('');
      }
      rowCells[colIdx] = value;
    }

    if (rowCells.some((c) => c !== '')) {
      rows.push(rowCells);
    }
  }

  const maxCols = rows.reduce((max, r) => Math.max(max, r.length), 0);
  return rows.map((r) => {
    const padded = [...r];
    while (padded.length < maxCols) padded.push('');
    return padded;
  });
}

export async function getOfficePreview(
  bucketName: string,
  filePathInput: string
): Promise<OfficePreviewResponse> {
  const fileInfo = await getFileForDownload(bucketName, filePathInput);
  if (fileInfo.format !== 'DOCX' && fileInfo.format !== 'XLSX') {
    throw new StorageError('Pratinjau terstruktur hanya untuk format DOCX dan XLSX.', 400);
  }

  const buffer = await fs.readFile(fileInfo.absolutePath);
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new StorageError(
      `File ${fileInfo.fileName} tidak dapat dibaca sebagai arsip ${fileInfo.format} yang valid.`,
      422
    );
  }

  if (fileInfo.format === 'DOCX') {
    const docEntry = zip.file('word/document.xml');
    if (!docEntry) {
      throw new StorageError('Struktur word/document.xml tidak ditemukan pada file DOCX.', 422);
    }
    const xml = await docEntry.async('text');
    const parsed = parseDocxXml(xml);
    return {
      kind: 'DOCX',
      paragraphs: parsed.paragraphs,
      tables: parsed.tables,
    };
  }

  const sharedStringsEntry = zip.file('xl/sharedStrings.xml');
  const sharedStrings = sharedStringsEntry
    ? parseSharedStrings(await sharedStringsEntry.async('text'))
    : [];

  const workbookEntry = zip.file('xl/workbook.xml');
  const relsEntry = zip.file('xl/_rels/workbook.xml.rels');
  const relMap = new Map<string, string>();

  if (relsEntry) {
    const relsXml = await relsEntry.async('text');
    const relMatches = relsXml.match(/<Relationship\b[^>]*>/g) ?? [];
    for (const relTag of relMatches) {
      const id = relTag.match(/\bId="([^"]+)"/)?.[1];
      const target = relTag.match(/\bTarget="([^"]+)"/)?.[1];
      if (id && target) {
        const normalizedTarget = target.startsWith('/')
          ? target.slice(1)
          : target.startsWith('xl/')
            ? target
            : `xl/${target}`;
        relMap.set(id, normalizedTarget);
      }
    }
  }

  const sheets: XlsxSheetPreview[] = [];

  if (workbookEntry) {
    const wbXml = await workbookEntry.async('text');
    const sheetTags = wbXml.match(/<sheet\b[^>]*>/g) ?? [];
    for (let i = 0; i < sheetTags.length; i++) {
      const tag = sheetTags[i];
      const name = decodeXmlEntities(tag.match(/\bname="([^"]+)"/)?.[1] || `Sheet ${i + 1}`);
      const rId = tag.match(/\br:id="([^"]+)"/)?.[1];
      const targetPath = (rId && relMap.get(rId)) || `xl/worksheets/sheet${i + 1}.xml`;
      const sheetEntry = zip.file(targetPath);
      if (!sheetEntry) continue;
      const sheetXml = await sheetEntry.async('text');
      sheets.push({
        name,
        rows: parseWorksheetRows(sheetXml, sharedStrings),
      });
    }
  }

  if (sheets.length === 0) {
    const fallbackPaths = Object.keys(zip.files)
      .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p))
      .sort();
    for (let i = 0; i < fallbackPaths.length; i++) {
      const sheetEntry = zip.file(fallbackPaths[i]);
      if (!sheetEntry) continue;
      sheets.push({
        name: `Sheet ${i + 1}`,
        rows: parseWorksheetRows(await sheetEntry.async('text'), sharedStrings),
      });
    }
  }

  return {
    kind: 'XLSX',
    sheets,
  };
}

export async function deleteFile(bucketName: string, filePathInput: string): Promise<void> {
  await initializeStorage();
  const safeBucket = validateBucketName(bucketName);
  const relPath = normalizeRelativePath(filePathInput);
  if (!relPath) {
    throw new StorageError('Path file wajib diisi.', 400);
  }

  const absolutePath = resolveSafeBucketPath(safeBucket, relPath);
  try {
    const stat = await fs.stat(absolutePath);
    if (!stat.isFile()) {
      throw new StorageError('File tidak ditemukan.', 404);
    }
  } catch (err) {
    if (err instanceof StorageError) throw err;
    throw new StorageError('File tidak ditemukan.', 404);
  }

  await fs.rm(absolutePath, { force: true });
}

async function collectFilesRecursively(
  bucketName: string,
  dirPath: string,
  currentFolderRel: string,
  results: FileEntry[]
): Promise<void> {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const nextFolder = currentFolderRel ? `${currentFolderRel}/${entry.name}` : entry.name;
      await collectFilesRecursively(bucketName, fullPath, nextFolder, results);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      const formatInfo = ALLOWED_EXTENSION_MAP[ext];
      if (!formatInfo) continue;
      const stat = await fs.stat(fullPath);
      const relPath = currentFolderRel ? `${currentFolderRel}/${entry.name}` : entry.name;
      results.push({
        name: entry.name,
        path: relPath,
        folderPath: currentFolderRel,
        bucketName,
        format: formatInfo.format,
        mimeType: formatInfo.mimeType,
        sizeBytes: stat.size,
        updatedAt: stat.mtime.toISOString(),
      });
    }
  }
}

export async function searchFiles(
  query: string,
  bucketFilter = '',
  formatFilter = ''
): Promise<SearchResponse> {
  await initializeStorage();
  const cleanQuery = query.trim().toLowerCase();
  const cleanFormat = formatFilter.trim().toUpperCase();
  const cleanBucket = bucketFilter.trim() ? validateBucketName(bucketFilter) : '';

  const allFiles: FileEntry[] = [];

  if (cleanBucket) {
    const bucketDir = resolveSafeBucketPath(cleanBucket);
    try {
      const stat = await fs.stat(bucketDir);
      if (stat.isDirectory()) {
        await collectFilesRecursively(cleanBucket, bucketDir, '', allFiles);
      }
    } catch {
      throw new StorageError(`Bucket "${cleanBucket}" tidak ditemukan.`, 404);
    }
  } else {
    const bucketDirs = await fs.readdir(BUCKETS_ROOT, { withFileTypes: true });
    for (const entry of bucketDirs) {
      if (!entry.isDirectory()) continue;
      await collectFilesRecursively(entry.name, path.join(BUCKETS_ROOT, entry.name), '', allFiles);
    }
  }

  const filtered = allFiles.filter((file) => {
    const matchesQuery =
      !cleanQuery ||
      file.name.toLowerCase().includes(cleanQuery) ||
      file.folderPath.toLowerCase().includes(cleanQuery) ||
      file.bucketName.toLowerCase().includes(cleanQuery);
    const matchesFormat = !cleanFormat || cleanFormat === 'ALL' || file.format === cleanFormat;
    return matchesQuery && matchesFormat;
  });

  filtered.sort((a, b) => {
    const aNameMatch = cleanQuery && a.name.toLowerCase().includes(cleanQuery) ? 0 : 1;
    const bNameMatch = cleanQuery && b.name.toLowerCase().includes(cleanQuery) ? 0 : 1;
    if (aNameMatch !== bNameMatch) return aNameMatch - bNameMatch;
    return a.name.localeCompare(b.name);
  });

  return {
    query: query.trim(),
    bucketFilter: cleanBucket,
    formatFilter: cleanFormat || 'ALL',
    results: filtered,
  };
}
