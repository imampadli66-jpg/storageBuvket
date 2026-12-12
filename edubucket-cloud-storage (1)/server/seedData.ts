import crypto from 'node:crypto';

export interface SeedFileDefinition {
  folderPath: string;
  fileName: string;
  buffer: () => Buffer;
}

export interface SeedBucketDefinition {
  name: string;
  description: string;
  folders: string[];
  files: SeedFileDefinition[];
}

function escapePdfText(input: string): string {
  return input.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export function createSamplePdf(title: string, lines: string[]): Buffer {
  const safeLines = [title, '', ...lines].slice(0, 28);
  const contentCommands = [
    'BT',
    '/F1 15 Tf',
    '56 760 Td',
    `(${escapePdfText(safeLines[0] ?? '')}) Tj`,
    '/F1 10 Tf',
    '0 -22 Td',
    ...safeLines.slice(1).flatMap((line) => [`(${escapePdfText(line)}) Tj`, '0 -16 Td']),
    'ET',
  ].join('\n');

  const contentBytes = Buffer.from(contentCommands, 'utf8');
  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n${contentCommands}\nendstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n';
  let body = '';
  const offsets: number[] = [0];
  let currentOffset = Buffer.byteLength(header, 'utf8');

  for (const obj of objects) {
    offsets.push(currentOffset);
    body += obj;
    currentOffset += Buffer.byteLength(obj, 'utf8');
  }

  const xrefStart = currentOffset;
  const xrefLines = [
    `xref`,
    `0 ${objects.length + 1}`,
    `0000000000 65535 f `,
    ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n `),
  ].join('\n');

  const trailer = `\ntrailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(header + body + xrefLines + trailer, 'utf8');
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createZipBuffer(entries: Array<{ name: string; content: string }>): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const dataBuf = Buffer.from(entry.content, 'utf8');
    const crc = crc32(dataBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0x5421, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(dataBuf.length, 18);
    localHeader.writeUInt32LE(dataBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localChunks.push(localHeader, nameBuf, dataBuf);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(dataBuf.length, 20);
    centralHeader.writeUInt32LE(dataBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralChunks.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + dataBuf.length;
  }

  const centralSize = centralChunks.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, ...centralChunks, eocd]);
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function createSampleDocx(heading: string, paragraphs: string[]): Buffer {
  const bodyParas = [heading, ...paragraphs]
    .map(
      (p) =>
        `<w:p><w:r><w:t xml:space="preserve">${escapeXml(p)}</w:t></w:r></w:p>`
    )
    .join('');

  return createZipBuffer([
    {
      name: '[Content_Types].xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '</Types>',
    },
    {
      name: '_rels/.rels',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        '</Relationships>',
    },
    {
      name: 'word/document.xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        `<w:body>${bodyParas}<w:sectPr/></w:body>` +
        '</w:document>',
    },
  ]);
}

export function createSampleXlsx(sheetName: string, rows: string[][]): Buffer {
  const rowsXml = rows
    .map((row, rowIndex) => {
      const cellsXml = row
        .map((cell, colIndex) => {
          const colLetter = String.fromCharCode(65 + (colIndex % 26));
          const ref = `${colLetter}${rowIndex + 1}`;
          return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(cell)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowIndex + 1}">${cellsXml}</row>`;
    })
    .join('');

  return createZipBuffer([
    {
      name: '[Content_Types].xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '</Types>',
    },
    {
      name: '_rels/.rels',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
    },
    {
      name: 'xl/workbook.xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        `<sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets>` +
        '</workbook>',
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '</Relationships>',
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        `<sheetData>${rowsXml}</sheetData>` +
        '</worksheet>',
    },
  ]);
}

export function createSampleJpg(seedText: string): Buffer {
  const width = 320;
  const height = 200;
  const blocksX = width / 8;
  const blocksY = height / 8;

  const digest = crypto.createHash('sha256').update(seedText).digest();
  const baseLevel = 16 + (digest[0] % 24);

  const quantTable = new Array<number>(64).fill(16);
  quantTable[0] = 8;

  // Standard JPEG Luminance DC Huffman codes (category 0..11)
  const dcCodes: Array<[number, number]> = [
    [0x00, 2],
    [0x02, 3],
    [0x03, 3],
    [0x04, 3],
    [0x05, 3],
    [0x06, 3],
    [0x0e, 4],
    [0x1e, 5],
    [0x3e, 6],
    [0x7e, 7],
    [0xfe, 8],
    [0x1fe, 9],
  ];

  // Bit writer with JPEG byte stuffing (0xFF -> 0xFF 0x00)
  const scanBytes: number[] = [];
  let bitBuf = 0;
  let bitCount = 0;

  const writeBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bitBuf = (bitBuf << 1) | ((val >>> i) & 1);
      bitCount++;
      if (bitCount === 8) {
        scanBytes.push(bitBuf);
        if (bitBuf === 0xff) {
          scanBytes.push(0x00);
        }
        bitBuf = 0;
        bitCount = 0;
      }
    }
  };

  let prevDc = 0;
  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      // Create a clean architectural grid pattern based on block position
      const isBorder = bx === 0 || by === 0 || bx === blocksX - 1 || by === blocksY - 1;
      const isCard = bx >= 3 && bx <= blocksX - 4 && by >= 3 && by <= blocksY - 4;
      const isStripe = isCard && by >= 5 && by <= 7;
      let targetDc = baseLevel;
      if (isBorder) targetDc = -24;
      else if (isStripe) targetDc = -10;
      else if (isCard) targetDc = 48;

      const diff = targetDc - prevDc;
      prevDc = targetDc;

      if (diff === 0) {
        writeBits(dcCodes[0][0], dcCodes[0][1]);
      } else {
        const absDiff = Math.abs(diff);
        const category = Math.floor(Math.log2(absDiff)) + 1;
        const [code, codeLen] = dcCodes[category];
        writeBits(code, codeLen);
        const encoded = diff > 0 ? diff : diff + (1 << category) - 1;
        writeBits(encoded, category);
      }

      // AC EOB (0x00) => code 1010 (4 bits)
      writeBits(0b1010, 4);
    }
  }

  if (bitCount > 0) {
    bitBuf = (bitBuf << (8 - bitCount)) | ((1 << (8 - bitCount)) - 1);
    scanBytes.push(bitBuf);
    if (bitBuf === 0xff) {
      scanBytes.push(0x00);
    }
  }

  const chunks: Buffer[] = [];
  // SOI
  chunks.push(Buffer.from([0xff, 0xd8]));
  // APP0 JFIF
  chunks.push(
    Buffer.from([
      0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01,
      0x00, 0x00,
    ])
  );
  // DQT (table 0)
  chunks.push(Buffer.from([0xff, 0xdb, 0x00, 0x43, 0x00, ...quantTable]));
  // SOF0 (Baseline DCT, 1 component grayscale)
  chunks.push(
    Buffer.from([
      0xff,
      0xc0,
      0x00,
      0x0b,
      0x08,
      (height >> 8) & 0xff,
      height & 0xff,
      (width >> 8) & 0xff,
      width & 0xff,
      0x01,
      0x01,
      0x11,
      0x00,
    ])
  );
  // DHT DC Luminance (class 0, id 0)
  const dcCounts = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
  const dcVals = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  chunks.push(
    Buffer.from([0xff, 0xc4, 0x00, 3 + 16 + dcVals.length, 0x00, ...dcCounts, ...dcVals])
  );
  // DHT AC Luminance (class 1, id 0) - minimal EOB at bit length 4 (code 1010 requires full canonical table)
  // Standard Luminance AC counts & symbols subset including EOB (0x00 at length 4)
  const acCounts = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 125];
  const acVals = [
    0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07,
    0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08, 0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0,
    0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28,
    0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49,
    0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69,
    0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89,
    0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7,
    0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5,
    0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2,
    0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
    0xf9, 0xfa,
  ];
  chunks.push(
    Buffer.from([0xff, 0xc4, 0x00, 3 + 16 + acVals.length, 0x10, ...acCounts, ...acVals])
  );
  // SOS
  chunks.push(Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00]));
  // Scan bytes + EOI
  chunks.push(Buffer.from(scanBytes));
  chunks.push(Buffer.from([0xff, 0xd9]));

  return Buffer.concat(chunks);
}

export const INITIAL_BUCKETS: SeedBucketDefinition[] = [
  {
    name: 'bucket-akademik',
    description: 'Penyimpanan data mahasiswa',
    folders: ['Data_Mahasiswa', 'Data_Nilai', 'Kartu_Rencana_Studi', 'Transkrip_Nilai'],
    files: [
      {
        folderPath: 'Data_Mahasiswa',
        fileName: 'Rekap_Mahasiswa_Aktif_2026.xlsx',
        buffer: () =>
          createSampleXlsx('Mahasiswa_Aktif', [
            ['NIM', 'Nama Mahasiswa', 'Program Studi', 'Semester', 'Status'],
            ['2210114001', 'Ahmad Fauzi', 'Sistem Informasi S-1', '5', 'Aktif'],
            ['2210114002', 'Siti Nurhaliza', 'Sistem Informasi S-1', '5', 'Aktif'],
            ['2210114003', 'Budi Santoso', 'Sistem Informasi S-1', '5', 'Aktif'],
          ]),
      },
      {
        folderPath: 'Data_Nilai',
        fileName: 'Nilai_Cloud_Computing_SI05.xlsx',
        buffer: () =>
          createSampleXlsx('Nilai_Cloud', [
            ['NIM', 'Nama', 'Tugas', 'UTS', 'UAS', 'Nilai Akhir', 'Grade'],
            ['2210114001', 'Ahmad Fauzi', '88', '85', '90', '88', 'A'],
            ['2210114002', 'Siti Nurhaliza', '92', '89', '94', '92', 'A'],
          ]),
      },
      {
        folderPath: 'Kartu_Rencana_Studi',
        fileName: 'KRS_Semester_Gasal_2026.pdf',
        buffer: () =>
          createSamplePdf('KARTU RENCANA STUDI (KRS) - SEMESTER GASAL 2026/2027', [
            'Program Studi : Sistem Informasi S-1',
            'Mata Kuliah   : Cloud Computing (3 SKS)',
            'Dosen Pengampu: Subarkah Abdullah, S.Kom., M.Kom.',
            'Status Validasi: Disetujui Dosen Pembimbing Akademik',
          ]),
      },
      {
        folderPath: 'Transkrip_Nilai',
        fileName: 'Transkrip_Sementara_2210114001.pdf',
        buffer: () =>
          createSamplePdf('TRANSKRIP NILAI SEMENTARA', [
            'NIM          : 2210114001',
            'Nama         : Ahmad Fauzi',
            'IP Kumulatif : 3.84',
            'Total SKS    : 108 SKS',
          ]),
      },
    ],
  },
  {
    name: 'bucket-dosen',
    description: 'Penyimpanan data dosen',
    folders: ['Data_Dosen', 'RPS', 'Materi_Pengajaran'],
    files: [
      {
        folderPath: 'Data_Dosen',
        fileName: 'Daftar_Dosen_Pengampu_SI_2026.xlsx',
        buffer: () =>
          createSampleXlsx('Data_Dosen', [
            ['NIDN', 'Nama Dosen', 'Jabatan Fungsional', 'Bidang Keahlian'],
            ['0415088901', 'Subarkah Abdullah, S.Kom., M.Kom.', 'Lektor', 'Cloud Computing'],
            ['0418089103', 'Gusmayeni, S.Kom., M.Kom.', 'Asisten Ahli', 'Sistem Informasi'],
          ]),
      },
      {
        folderPath: 'RPS',
        fileName: 'RPS_Cloud_Computing_2026.pdf',
        buffer: () =>
          createSamplePdf('RENCANA PEMBELAJARAN SEMESTER (RPS)', [
            'Mata Kuliah : Cloud Computing (3 SKS)',
            'Capaian     : Merancang dan mendeploy infrastruktur Bucket Storage.',
            'Pertemuan   : 14 Tatap Muka + UTS + UAS Praktikum',
          ]),
      },
      {
        folderPath: 'Materi_Pengajaran',
        fileName: 'Panduan_Praktikum_Bucket_Storage.docx',
        buffer: () =>
          createSampleDocx('Panduan Praktikum Cloud Storage', [
            '1. Pembuatan bucket berdasarkan kategori dokumen institusi.',
            '2. Penyusunan struktur folder akademik dan metadata file.',
            '3. Pengujian unggah file, pencarian kata kunci, dan deploy publik.',
          ]),
      },
    ],
  },
  {
    name: 'bucket-materi',
    description: 'Penyimpanan materi perkuliahan',
    folders: ['Modul_Kuliah', 'Slide_Presentasi', 'Tugas_dan_Latihan'],
    files: [
      {
        folderPath: 'Modul_Kuliah',
        fileName: 'Modul_01_Arsitektur_Object_Storage.pdf',
        buffer: () =>
          createSamplePdf('MODUL 01: ARSITEKTUR CLOUD OBJECT STORAGE', [
            'Topik 1: Perbedaan Block Storage, File Storage, dan Object Storage.',
            'Topik 2: Konsep Bucket, Object Key, Metadata, dan Presigned URL.',
            'Topik 3: Strategi Replikasi dan Ketersediaan Tinggi pada Cloud.',
          ]),
      },
      {
        folderPath: 'Slide_Presentasi',
        fileName: 'Diagram_Infrastruktur_Cloud_Bucket.jpg',
        buffer: () => createSampleJpg('Diagram_Infrastruktur_Cloud_Bucket'),
      },
      {
        folderPath: 'Tugas_dan_Latihan',
        fileName: 'Soal_Latihan_Deploy_Cloud_Server.docx',
        buffer: () =>
          createSampleDocx('Tugas Praktikum Deploy Web Cloud', [
            'Instruksi: Deploy aplikasi Bucket Storage ke VPS / PaaS publik.',
            'Sertakan konfigurasi Nginx/Docker dan screenshot hasil uji.',
          ]),
      },
    ],
  },
  {
    name: 'bucket-administrasi',
    description: 'Dokumen administrasi',
    folders: ['Surat_Edaran', 'SK_Rektor', 'Jadwal_Akademik'],
    files: [
      {
        folderPath: 'Surat_Edaran',
        fileName: 'Surat_Edaran_UAS_Gasal_2026.pdf',
        buffer: () =>
          createSamplePdf('SURAT EDARAN PELAKSANAAN UAS SEMESTER GASAL', [
            'Nomor : 142/UNPAM-FIK/XI/2026',
            'Perihal: Ketentuan Pengumpulan Proyek Cloud Computing di Mentari.',
            'Format : Arsip .zip kode sumber + Laporan PDF dokumentasi praktikum.',
          ]),
      },
      {
        folderPath: 'SK_Rektor',
        fileName: 'SK_Penetapan_Kalender_Akademik.docx',
        buffer: () =>
          createSampleDocx('Surat Keputusan Kalender Akademik 2026/2027', [
            'Menetapkan jadwal perkuliahan, UTS, dan UAS Tahun Akademik 2026/2027.',
            'Berlaku bagi seluruh Program Studi di Fakultas Ilmu Komputer.',
          ]),
      },
      {
        folderPath: 'Jadwal_Akademik',
        fileName: 'Jadwal_Ujian_Akhir_FIK_2026.xlsx',
        buffer: () =>
          createSampleXlsx('Jadwal_UAS', [
            ['Hari', 'Mata Kuliah', 'Kelas', 'Jenis Ujian'],
            ['Senin', 'Cloud Computing', '05SISE001', 'Proyek / Praktik'],
            ['Selasa', 'Keamanan Informasi', '05SISE001', 'Utama'],
          ]),
      },
    ],
  },
  {
    name: 'bucket-arsip',
    description: 'Penyimpanan arsip akademik',
    folders: ['Arsip_Wisuda', 'Akreditasi_Prodi', 'Laporan_Tahunan'],
    files: [
      {
        folderPath: 'Arsip_Wisuda',
        fileName: 'Rekap_Lulusan_Wisuda_2025.xlsx',
        buffer: () =>
          createSampleXlsx('Rekap_Wisuda', [
            ['Tahun', 'Fakultas', 'Program Studi', 'Jumlah Lulusan'],
            ['2025', 'Ilmu Komputer', 'Sistem Informasi S-1', '412'],
          ]),
      },
      {
        folderPath: 'Akreditasi_Prodi',
        fileName: 'Borang_Akreditasi_SI_2026.pdf',
        buffer: () =>
          createSamplePdf('ARSIP DOKUMEN AKREDITASI PROGRAM STUDI', [
            'Program Studi : Sistem Informasi S-1',
            'Dokumen       : Evaluasi Diri & Infrastruktur TI Terpusat',
          ]),
      },
      {
        folderPath: 'Laporan_Tahunan',
        fileName: 'Dokumentasi_Gedung_Kampus.jpg',
        buffer: () => createSampleJpg('Dokumentasi_Gedung_Kampus'),
      },
    ],
  },
];
