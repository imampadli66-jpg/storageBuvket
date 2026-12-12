import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { fetchOfficePreview, getFileDownloadUrl } from '../api/storageApi.ts';
import type { FileEntry, OfficePreviewResponse } from '../types/storage.ts';
import { formatBytes, formatDateTime } from '../utils/format.ts';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface FilePreviewModalProps {
  file: FileEntry | null;
  onClose: () => void;
}

function PdfCanvasViewer({
  url,
  fileName,
  downloadUrl,
}: {
  url: string;
  fileName: string;
  downloadUrl: string;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [scale, setScale] = useState(1.15);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    let activeTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    async function loadPdf() {
      setLoading(true);
      setError(null);
      setNumPages(0);
      setPdfDoc(null);

      try {
        const res = await fetch(url);
        if (!res.ok) {
          throw new Error(`Gagal memuat dokumen PDF (${res.status})`);
        }
        const buffer = await res.arrayBuffer();
        if (cancelled) return;

        activeTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        const loadedDoc = await activeTask.promise;
        if (cancelled) {
          await activeTask.destroy();
          return;
        }
        setPdfDoc(loadedDoc);
        setNumPages(loadedDoc.numPages);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Dokumen PDF tidak dapat dirender di pratinjau.'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadPdf();

    return () => {
      cancelled = true;
      if (activeTask) {
        void activeTask.destroy();
      }
    };
  }, [url]);

  useEffect(() => {
    if (!pdfDoc || !containerRef.current) return;
    const activeDoc = pdfDoc;
    const container = containerRef.current;
    let cancelled = false;

    async function renderPages() {
      container.innerHTML = '';
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      for (let pageNum = 1; pageNum <= activeDoc.numPages; pageNum++) {
        if (cancelled) return;
        const page = await activeDoc.getPage(pageNum);
        if (cancelled) return;

        const viewport = page.getViewport({ scale });
        const wrapper = document.createElement('div');
        wrapper.className =
          'mx-auto mb-4 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs';
        wrapper.style.width = `${Math.floor(viewport.width)}px`;

        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        canvas.style.display = 'block';

        const ctx = canvas.getContext('2d');
        if (!ctx) continue;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        wrapper.appendChild(canvas);
        container.appendChild(wrapper);

        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      }
    }

    void renderPages();

    return () => {
      cancelled = true;
    };
  }, [pdfDoc, scale]);

  if (loading) {
    return (
      <div className="flex min-h-[380px] flex-col items-center justify-center rounded-lg border border-slate-200 bg-white p-8 text-slate-600">
        <Loader2 className="h-7 w-7 animate-spin text-blue-600" aria-hidden="true" />
        <p className="mt-3 text-xs font-medium">Memuat halaman PDF...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-[360px] flex-col items-center justify-center rounded-lg border border-slate-200 bg-white p-8 text-center">
        <AlertCircle className="h-9 w-9 text-red-500" aria-hidden="true" />
        <p className="mt-3 text-sm font-semibold text-slate-900">Pratinjau PDF gagal dimuat</p>
        <p className="mt-1 max-w-md text-xs text-slate-500">{error}</p>
        <a
          href={downloadUrl}
          download={fileName}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Unduh {fileName}</span>
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs">
        <span className="font-mono text-slate-600 tabular-nums">
          {numPages} halaman
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.65, Number((s - 0.15).toFixed(2))))}
            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            title="Perkecil"
            aria-label="Perkecil PDF"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-12 text-center font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(2.2, Number((s + 0.15).toFixed(2))))}
            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            title="Perbesar"
            aria-label="Perbesar PDF"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <div ref={containerRef} className="overflow-x-auto pb-2" />
    </div>
  );
}

export function FilePreviewModal({ file, onClose }: FilePreviewModalProps) {
  const [imageLoading, setImageLoading] = useState(true);
  const [imageError, setImageError] = useState(false);

  const [officeLoading, setOfficeLoading] = useState(false);
  const [officeError, setOfficeError] = useState<string | null>(null);
  const [officeData, setOfficeData] = useState<OfficePreviewResponse | null>(null);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);

  useEffect(() => {
    setImageLoading(true);
    setImageError(false);
    setOfficeData(null);
    setOfficeError(null);
    setActiveSheetIdx(0);

    if (!file) return;
    if (file.format !== 'DOCX' && file.format !== 'XLSX') return;

    const currentFile = file;
    let cancelled = false;
    async function loadOffice() {
      setOfficeLoading(true);
      try {
        const res = await fetchOfficePreview(currentFile.bucketName, currentFile.path);
        if (!cancelled) {
          setOfficeData(res);
        }
      } catch (err) {
        if (!cancelled) {
          setOfficeError(
            err instanceof Error ? err.message : 'Gagal membaca isi dokumen.'
          );
        }
      } finally {
        if (!cancelled) {
          setOfficeLoading(false);
        }
      }
    }

    void loadOffice();
    return () => {
      cancelled = true;
    };
  }, [file]);

  if (!file) return null;

  const inlineUrl = getFileDownloadUrl(file.bucketName, file.path, true);
  const downloadUrl = getFileDownloadUrl(file.bucketName, file.path, false);
  const locationLabel = file.folderPath
    ? `${file.bucketName}/${file.folderPath}`
    : file.bucketName;

  const activeSheet =
    officeData?.kind === 'XLSX' ? officeData.sheets[activeSheetIdx] ?? officeData.sheets[0] : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="preview-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
          <div className="min-w-0">
            <h2
              id="preview-modal-title"
              className="truncate font-mono text-sm font-semibold text-slate-900"
            >
              {file.name}
            </h2>
            <p className="mt-0.5 truncate text-xs text-slate-500">
              <span className="font-mono">{locationLabel}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{file.format}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatBytes(file.sizeBytes)}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>Diubah {formatDateTime(file.updatedAt)}</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <a
              href={downloadUrl}
              download={file.name}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Unduh</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              aria-label="Tutup pratinjau"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-slate-100 p-4">
          {file.format === 'PDF' ? (
            <PdfCanvasViewer
              url={inlineUrl}
              fileName={file.name}
              downloadUrl={downloadUrl}
            />
          ) : file.format === 'JPG' ? (
            <div className="flex min-h-[360px] flex-col items-center justify-center rounded-lg border border-slate-200 bg-white p-4">
              {imageError ? (
                <div className="py-10 text-center">
                  <AlertCircle className="mx-auto h-9 w-9 text-red-500" aria-hidden="true" />
                  <p className="mt-3 text-sm font-semibold text-slate-900">
                    Gambar tidak dapat ditampilkan
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Berkas gambar mungkin rusak atau menggunakan encoding yang tidak didukung browser.
                  </p>
                  <a
                    href={downloadUrl}
                    download={file.name}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Unduh {file.name}</span>
                  </a>
                </div>
              ) : (
                <>
                  {imageLoading && (
                    <div className="flex items-center gap-2 py-8 text-xs text-slate-500">
                      <Loader2 className="h-5 w-5 animate-spin text-blue-600" aria-hidden="true" />
                      <span>Memuat gambar...</span>
                    </div>
                  )}
                  <img
                    src={inlineUrl}
                    alt={file.name}
                    referrerPolicy="no-referrer"
                    onLoad={() => setImageLoading(false)}
                    onError={() => {
                      setImageLoading(false);
                      setImageError(true);
                    }}
                    className={`max-h-[66vh] max-w-full rounded object-contain ${
                      imageLoading ? 'hidden' : 'block'
                    }`}
                  />
                </>
              )}
            </div>
          ) : officeLoading ? (
            <div className="flex min-h-[360px] flex-col items-center justify-center rounded-lg border border-slate-200 bg-white p-8 text-slate-600">
              <Loader2 className="h-7 w-7 animate-spin text-blue-600" aria-hidden="true" />
              <p className="mt-3 text-xs font-medium">Membaca isi dokumen {file.format}...</p>
            </div>
          ) : officeError ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-white px-6 py-16 text-center">
              {file.format === 'XLSX' ? (
                <FileSpreadsheet className="h-11 w-11 text-emerald-700" aria-hidden="true" />
              ) : (
                <FileText className="h-11 w-11 text-blue-700" aria-hidden="true" />
              )}
              <h3 className="mt-4 text-sm font-semibold text-slate-900">
                Pratinjau {file.format} tidak dapat dibaca
              </h3>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
                {officeError}
              </p>
              <a
                href={downloadUrl}
                download={file.name}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-800"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Unduh {file.name}</span>
              </a>
            </div>
          ) : officeData?.kind === 'DOCX' ? (
            <div className="mx-auto max-w-3xl rounded-lg border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
              {officeData.paragraphs.length === 0 && officeData.tables.length === 0 ? (
                <p className="text-center text-xs text-slate-500">
                  Dokumen DOCX ini tidak memiliki teks yang dapat ditampilkan.
                </p>
              ) : (
                <div className="space-y-4">
                  {officeData.paragraphs.map((para, idx) => (
                    <p
                      key={idx}
                      className={
                        idx === 0
                          ? 'text-base font-bold text-slate-900'
                          : 'whitespace-pre-line text-sm leading-relaxed text-slate-700'
                      }
                    >
                      {para}
                    </p>
                  ))}

                  {officeData.tables.map((table, tIdx) => (
                    <div key={tIdx} className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full border-collapse text-left text-xs">
                        <tbody className="divide-y divide-slate-200">
                          {table.map((row, rIdx) => (
                            <tr
                              key={rIdx}
                              className={rIdx === 0 ? 'bg-slate-50 font-semibold' : 'bg-white'}
                            >
                              {row.map((cell, cIdx) => (
                                <td
                                  key={cIdx}
                                  className="border-r border-slate-200 px-3 py-2 last:border-r-0"
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : officeData?.kind === 'XLSX' ? (
            <div className="space-y-3">
              {officeData.sheets.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-1.5">
                  {officeData.sheets.map((sheet, idx) => (
                    <button
                      key={`${sheet.name}-${idx}`}
                      type="button"
                      onClick={() => setActiveSheetIdx(idx)}
                      className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                        activeSheetIdx === idx
                          ? 'bg-teal-700 text-white'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      {sheet.name}
                    </button>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                {!activeSheet || activeSheet.rows.length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-500">
                    Sheet ini kosong.
                  </p>
                ) : (
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-800">
                        <th className="w-10 border-r border-slate-200 px-3 py-2 text-center font-mono text-[11px] text-slate-400">
                          #
                        </th>
                        {activeSheet.rows[0].map((headerCell, cIdx) => (
                          <th
                            key={cIdx}
                            className="border-r border-slate-200 px-3 py-2 last:border-r-0"
                          >
                            {headerCell}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeSheet.rows.slice(1).map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-slate-50/70">
                          <td className="border-r border-slate-200 bg-slate-50/50 px-3 py-2 text-center font-mono text-[11px] text-slate-400 tabular-nums">
                            {rIdx + 2}
                          </td>
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className="border-r border-slate-100 px-3 py-2 font-mono text-slate-700 last:border-r-0 tabular-nums"
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
