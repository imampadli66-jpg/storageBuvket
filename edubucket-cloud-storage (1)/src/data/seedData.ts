import { AllowedFileFormat, Bucket, FolderNode, StoredFile } from '../types/storage';
import { generateChecksum, getMimeTypeForFormat } from '../utils/formatters';

export interface SeedBundle {
  buckets: Bucket[];
  folders: FolderNode[];
  files: StoredFile[];
  blobs: Map<string, Blob>;
}

/**
 * Generates a valid minimal PDF binary payload so seeded PDF files can be downloaded and viewed.
 */
function createSamplePdfBlob(title: string, lines: string[]): Blob {
  const safeTitle = title.replace(/[()\\]/g, '');
  const textCommands = [safeTitle, ...lines.slice(0, 6)]
    .map((line, index) => `BT /F1 ${index === 0 ? 14 : 10} Tf 50 ${750 - index * 24} Td (${line.replace(/[()\\]/g, '')}) Tj ET`)
    .join('\n');

  const streamContent = `${textCommands}\n`;
  const pdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length ${streamContent.length} >> stream
${streamContent}endstream endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000241 00000 n 
0000000520 00000 n 
trailer << /Size 6 /Root 1 0 R >>
startxref
590
%%EOF`;
  return new Blob([pdf], { type: 'application/pdf' });
}

/**
 * Generates a clean JPEG Blob rendered via an offscreen canvas so seeded JPG documents
 * render as sharp visual academic previews and download cleanly as image/jpeg.
 */
async function createSampleJpgBlob(title: string, subtitle: string, accentHex: string): Promise<Blob> {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(0, 0, 960, 600);

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(48, 48, 864, 504);
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 2;
      ctx.strokeRect(48, 48, 864, 504);

      ctx.fillStyle = accentHex;
      ctx.fillRect(48, 48, 864, 12);

      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(title, 88, 125);

      ctx.fillStyle = '#475569';
      ctx.font = '18px sans-serif';
      ctx.fillText(subtitle, 88, 162);

      ctx.strokeStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.moveTo(88, 192);
      ctx.lineTo(872, 192);
      ctx.stroke();

      // Diagram / tabular document layout lines
      for (let i = 0; i < 4; i++) {
        const y = 232 + i * 68;
        ctx.fillStyle = i % 2 === 0 ? '#F1F5F9' : '#FFFFFF';
        ctx.fillRect(88, y, 784, 52);
        ctx.strokeStyle = '#E2E8F0';
        ctx.strokeRect(88, y, 784, 52);

        ctx.fillStyle = accentHex;
        ctx.fillRect(108, y + 18, 16, 16);

        ctx.fillStyle = '#334155';
        ctx.font = '16px monospace';
        ctx.fillText(`Record #0${i + 1}  |  Terverifikasi Arsip Akademik  |  2025/2026`, 144, y + 31);
      }

      ctx.fillStyle = '#64748B';
      ctx.font = '14px sans-serif';
      ctx.fillText('EduBucket Cloud Storage · Pratinjau Dokumen JPG Terarsip', 88, 522);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92),
      );
      if (blob) return blob;
    }
  }
  return new Blob([`${title}\n${subtitle}`], { type: 'image/jpeg' });
}

function createSampleOfficeBlob(format: 'DOCX' | 'XLSX', content: string): Blob {
  return new Blob([content], { type: getMimeTypeForFormat(format) });
}

export async function buildDefaultSeed(): Promise<SeedBundle> {
  const now = new Date('2026-12-10T08:30:00.000Z').getTime();
  const ts = (offsetMinutes: number) => new Date(now + offsetMinutes * 60_000).toISOString();

  const buckets: Bucket[] = [
    {
      id: 'bkt-akademik',
      name: 'bucket-akademik',
      description: 'Penyimpanan data mahasiswa, KRS, transkrip, dan rekap nilai semester',
      region: 'ap-southeast-1',
      quotaBytes: 50 * 1024 * 1024,
      createdAt: ts(0),
    },
    {
      id: 'bkt-dosen',
      name: 'bucket-dosen',
      description: 'Penyimpanan data profil dosen, RPS mata kuliah, dan perangkat ajar',
      region: 'ap-southeast-1',
      quotaBytes: 50 * 1024 * 1024,
      createdAt: ts(5),
    },
    {
      id: 'bkt-materi',
      name: 'bucket-materi',
      description: 'Penyimpanan modul perkuliahan, slide presentasi, dan panduan praktikum',
      region: 'ap-southeast-1',
      quotaBytes: 50 * 1024 * 1024,
      createdAt: ts(10),
    },
    {
      id: 'bkt-administrasi',
      name: 'bucket-administrasi',
      description: 'Dokumen administrasi fakultas, SK rektor, kalender akademik, dan anggaran',
      region: 'ap-southeast-1',
      quotaBytes: 50 * 1024 * 1024,
      createdAt: ts(15),
    },
    {
      id: 'bkt-arsip',
      name: 'bucket-arsip',
      description: 'Penyimpanan arsip akademik tahunan dan dokumen akreditasi program studi',
      region: 'ap-southeast-1',
      quotaBytes: 50 * 1024 * 1024,
      createdAt: ts(20),
    },
  ];

  const folders: FolderNode[] = [
    // bucket-akademik
    { id: 'fld-ak-1', bucketId: 'bkt-akademik', parentId: null, name: 'Data_Mahasiswa', createdAt: ts(21) },
    { id: 'fld-ak-2', bucketId: 'bkt-akademik', parentId: null, name: 'Data Nilai', createdAt: ts(22) },
    { id: 'fld-ak-3', bucketId: 'bkt-akademik', parentId: null, name: 'Kartu_Rencana_Studi', createdAt: ts(23) },
    { id: 'fld-ak-4', bucketId: 'bkt-akademik', parentId: null, name: 'Transkrip_Nilai', createdAt: ts(24) },

    // bucket-dosen
    { id: 'fld-ds-1', bucketId: 'bkt-dosen', parentId: null, name: 'Data Dosen', createdAt: ts(25) },
    { id: 'fld-ds-2', bucketId: 'bkt-dosen', parentId: null, name: 'RPS', createdAt: ts(26) },
    { id: 'fld-ds-3', bucketId: 'bkt-dosen', parentId: null, name: 'Materi_Pengajaran', createdAt: ts(27) },

    // bucket-materi
    { id: 'fld-mt-1', bucketId: 'bkt-materi', parentId: null, name: 'Algoritma_Pemrograman', createdAt: ts(28) },
    { id: 'fld-mt-2', bucketId: 'bkt-materi', parentId: null, name: 'Basis_Data', createdAt: ts(29) },
    { id: 'fld-mt-3', bucketId: 'bkt-materi', parentId: null, name: 'Komputasi_Awan', createdAt: ts(30) },
    { id: 'fld-mt-4', bucketId: 'bkt-materi', parentId: null, name: 'Rekayasa_Perangkat_Lunak', createdAt: ts(31) },

    // bucket-administrasi
    { id: 'fld-ad-1', bucketId: 'bkt-administrasi', parentId: null, name: 'Surat_Keputusan', createdAt: ts(32) },
    { id: 'fld-ad-2', bucketId: 'bkt-administrasi', parentId: null, name: 'Kalender_Akademik', createdAt: ts(33) },
    { id: 'fld-ad-3', bucketId: 'bkt-administrasi', parentId: null, name: 'Anggaran_Operasional', createdAt: ts(34) },

    // bucket-arsip
    { id: 'fld-ar-1', bucketId: 'bkt-arsip', parentId: null, name: 'Arsip_2023_2024', createdAt: ts(35) },
    { id: 'fld-ar-2', bucketId: 'bkt-arsip', parentId: null, name: 'Arsip_2024_2025', createdAt: ts(36) },
    { id: 'fld-ar-3', bucketId: 'bkt-arsip', parentId: null, name: 'Akreditasi_Prodi', createdAt: ts(37) },
  ];

  interface SeedFileDef {
    id: string;
    bucketId: string;
    folderId: string;
    name: string;
    format: AllowedFileFormat;
    displaySizeBytes: number;
    offsetMin: number;
    summary: string;
  }

  const fileDefs: SeedFileDef[] = [
    // bucket-akademik (4 files)
    {
      id: 'file-ak-1',
      bucketId: 'bkt-akademik',
      folderId: 'fld-ak-1',
      name: 'Data_Mahasiswa_Aktif_2025.xlsx',
      format: 'XLSX',
      displaySizeBytes: 428_500,
      offsetMin: 40,
      summary: 'Rekapitulasi 1.240 mahasiswa aktif Program Studi Informatika & Sistem Informasi TA 2025/2026.',
    },
    {
      id: 'file-ak-2',
      bucketId: 'bkt-akademik',
      folderId: 'fld-ak-2',
      name: 'Rekap_Nilai_UAS_Ganjil_2025.xlsx',
      format: 'XLSX',
      displaySizeBytes: 312_840,
      offsetMin: 42,
      summary: 'Daftar nilai akhir mata kuliah wajib semester ganjil lengkap dengan distribusi bobot A-E.',
    },
    {
      id: 'file-ak-3',
      bucketId: 'bkt-akademik',
      folderId: 'fld-ak-3',
      name: 'Panduan_Pengisian_KRS_2025.pdf',
      format: 'PDF',
      displaySizeBytes: 865_200,
      offsetMin: 44,
      summary: 'Dokumen pedoman resmi batas SKS, jadwal perwalian akademik, dan validasi KRS online.',
    },
    {
      id: 'file-ak-4',
      bucketId: 'bkt-akademik',
      folderId: 'fld-ak-4',
      name: 'Contoh_Transkrip_Akademik_Resmi.jpg',
      format: 'JPG',
      displaySizeBytes: 540_120,
      offsetMin: 46,
      summary: 'Pindaian format resmi transkrip nilai akademik beserta stempel pengesahan dekanat.',
    },

    // bucket-dosen (3+ files -> 4 files)
    {
      id: 'file-ds-1',
      bucketId: 'bkt-dosen',
      folderId: 'fld-ds-1',
      name: 'Direktori_Dosen_Tetap_NIDN.xlsx',
      format: 'XLSX',
      displaySizeBytes: 274_900,
      offsetMin: 48,
      summary: 'Basis data dosen tetap meliputi NIDN, jabatan fungsional, dan bidang keahlian.',
    },
    {
      id: 'file-ds-2',
      bucketId: 'bkt-dosen',
      folderId: 'fld-ds-2',
      name: 'RPS_Komputasi_Awan_Semester_5.docx',
      format: 'DOCX',
      displaySizeBytes: 618_400,
      offsetMin: 50,
      summary: 'Rencana Pembelajaran Semester (RPS) 16 pertemuan untuk mata kuliah Komputasi Awan.',
    },
    {
      id: 'file-ds-3',
      bucketId: 'bkt-dosen',
      folderId: 'fld-ds-3',
      name: 'Silabus_Praktikum_Cloud_Storage.pdf',
      format: 'PDF',
      displaySizeBytes: 742_100,
      offsetMin: 52,
      summary: 'Silabus dan rubrik penilaian praktikum arsitektur bucket storage serta deployment Vercel.',
    },
    {
      id: 'file-ds-4',
      bucketId: 'bkt-dosen',
      folderId: 'fld-ds-1',
      name: 'Bagan_Koordinator_Bidang_Minat.jpg',
      format: 'JPG',
      displaySizeBytes: 492_300,
      offsetMin: 54,
      summary: 'Visualisasi struktur koordinasi dosen pengampu per kelompok keahlian prodi.',
    },

    // bucket-materi (4 files)
    {
      id: 'file-mt-1',
      bucketId: 'bkt-materi',
      folderId: 'fld-mt-3',
      name: 'Modul_01_Pengantar_Cloud_Bucket.pdf',
      format: 'PDF',
      displaySizeBytes: 1_450_200,
      offsetMin: 56,
      summary: 'Modul kuliah membahas konsep object storage, bucket policy, dan replikasi multi-zona.',
    },
    {
      id: 'file-mt-2',
      bucketId: 'bkt-materi',
      folderId: 'fld-mt-2',
      name: 'Latihan_Normalisasi_Basis_Data.docx',
      format: 'DOCX',
      displaySizeBytes: 389_600,
      offsetMin: 58,
      summary: 'Lembar kerja studi kasus perancangan skema relasional 1NF hingga BCNF.',
    },
    {
      id: 'file-mt-3',
      bucketId: 'bkt-materi',
      folderId: 'fld-mt-1',
      name: 'Diagram_Struktur_Data_Tree_Graph.jpg',
      format: 'JPG',
      displaySizeBytes: 678_900,
      offsetMin: 60,
      summary: 'Ilustrasi traversal BFS/DFS dan kompleksitas waktu algoritma graf untuk kelas teori.',
    },
    {
      id: 'file-mt-4',
      bucketId: 'bkt-materi',
      folderId: 'fld-mt-4',
      name: 'Checklist_Pengujian_RPL_Agile.xlsx',
      format: 'XLSX',
      displaySizeBytes: 215_400,
      offsetMin: 62,
      summary: 'Matriks verifikasi test case integrasi dan penerimaan pengguna (UAT) proyek mahasiswa.',
    },

    // bucket-administrasi (3+ files -> 4 files)
    {
      id: 'file-ad-1',
      bucketId: 'bkt-administrasi',
      folderId: 'fld-ad-1',
      name: 'SK_Penetapan_Kurikulum_OBE_2025.pdf',
      format: 'PDF',
      displaySizeBytes: 1_120_800,
      offsetMin: 64,
      summary: 'Surat Keputusan Rektor tentang pemberlakuan kurikulum Outcome-Based Education.',
    },
    {
      id: 'file-ad-2',
      bucketId: 'bkt-administrasi',
      folderId: 'fld-ad-2',
      name: 'Kalender_Akademik_Resmi_2025_2026.jpg',
      format: 'JPG',
      displaySizeBytes: 834_500,
      offsetMin: 66,
      summary: 'Jadwal lengkap registrasi ulang, UTS, UAS, dan wisuda tahun akademik 2025/2026.',
    },
    {
      id: 'file-ad-3',
      bucketId: 'bkt-administrasi',
      folderId: 'fld-ad-3',
      name: 'Rencana_Anggaran_Lab_Komputasi.xlsx',
      format: 'XLSX',
      displaySizeBytes: 456_700,
      offsetMin: 68,
      summary: 'Rincian alokasi anggaran pemeliharaan server, lisensi software, dan perangkat lab.',
    },
    {
      id: 'file-ad-4',
      bucketId: 'bkt-administrasi',
      folderId: 'fld-ad-1',
      name: 'Template_Berita_Acara_Ujian.docx',
      format: 'DOCX',
      displaySizeBytes: 198_200,
      offsetMin: 70,
      summary: 'Templat dokumen resmi berita acara pelaksanaan ujian tengah dan akhir semester.',
    },

    // bucket-arsip (4 files)
    {
      id: 'file-ar-1',
      bucketId: 'bkt-arsip',
      folderId: 'fld-ar-1',
      name: 'Arsip_Yudisium_Sarjana_2024.pdf',
      format: 'PDF',
      displaySizeBytes: 2_140_000,
      offsetMin: 72,
      summary: 'Dokumen pengesahan kelulusan wisudawan periode 2023/2024 beserta indeks prestasi.',
    },
    {
      id: 'file-ar-2',
      bucketId: 'bkt-arsip',
      folderId: 'fld-ar-2',
      name: 'Rekap_Penelitian_Dosen_2025.xlsx',
      format: 'XLSX',
      displaySizeBytes: 512_300,
      offsetMin: 74,
      summary: 'Daftar publikasi jurnal terindeks dan hibah penelitian institusi tahun 2024/2025.',
    },
    {
      id: 'file-ar-3',
      bucketId: 'bkt-arsip',
      folderId: 'fld-ar-3',
      name: 'Borang_Akreditasi_LAM_INFOKOM.docx',
      format: 'DOCX',
      displaySizeBytes: 1_680_400,
      offsetMin: 76,
      summary: 'Draf final Laporan Evaluasi Diri (LED) untuk asesmen lapangan akreditasi prodi.',
    },
    {
      id: 'file-ar-4',
      bucketId: 'bkt-arsip',
      folderId: 'fld-ar-3',
      name: 'Sertifikat_Akreditasi_Institusi.jpg',
      format: 'JPG',
      displaySizeBytes: 724_900,
      offsetMin: 78,
      summary: 'Salinan digital sertifikat akreditasi institusi pendidikan tinggi berlaku hingga 2029.',
    },
  ];

  const blobs = new Map<string, Blob>();
  const files: StoredFile[] = [];

  for (const def of fileDefs) {
    let blob: Blob;
    if (def.format === 'PDF') {
      blob = createSamplePdfBlob(def.name, [
        `Bucket: ${def.bucketId}`,
        def.summary,
        'Dokumen sampel terarsip pada EduBucket Cloud Storage.',
      ]);
    } else if (def.format === 'JPG') {
      blob = await createSampleJpgBlob(def.name, def.summary, '#1D4ED8');
    } else {
      blob = createSampleOfficeBlob(
        def.format,
        `Dokumen: ${def.name}\nFormat: ${def.format}\nRingkasan: ${def.summary}\n`,
      );
    }

    blobs.set(def.id, blob);
    files.push({
      id: def.id,
      bucketId: def.bucketId,
      folderId: def.folderId,
      name: def.name,
      format: def.format,
      mimeType: getMimeTypeForFormat(def.format),
      sizeBytes: def.displaySizeBytes,
      uploadedAt: ts(def.offsetMin),
      checksum: generateChecksum(`${def.id}:${def.name}:${def.displaySizeBytes}`),
      previewSummary: def.summary,
    });
  }

  return { buckets, folders, files, blobs };
}
