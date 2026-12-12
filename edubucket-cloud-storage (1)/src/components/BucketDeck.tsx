import { Database, Folder, FileText, Trash2 } from 'lucide-react';
import type { BucketSummary, StorageSummary } from '../types/storage.ts';
import { formatBytes } from '../utils/format.ts';

interface BucketDeckProps {
  buckets: BucketSummary[];
  summary: StorageSummary;
  activeBucket: string;
  loading: boolean;
  onSelectBucket: (bucketName: string) => void;
  onRequestDeleteBucket: (bucket: BucketSummary) => void;
}

export function BucketDeck({
  buckets,
  summary,
  activeBucket,
  loading,
  onSelectBucket,
  onRequestDeleteBucket,
}: BucketDeckProps) {
  const maxBytes = Math.max(
    1,
    ...buckets.map((b) => b.totalSizeBytes)
  );

  return (
    <section
      aria-label="Pilih bucket penyimpanan"
      className="border-b border-zinc-200 bg-white"
    >
      <div className="mx-auto max-w-[1440px] px-4 py-4 sm:px-6 lg:px-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-zinc-900">
              Bucket Penyimpanan Akademik
            </h2>
            <span className="font-mono text-xs text-zinc-500 tabular-nums">
              ({buckets.length})
            </span>
          </div>
          <div className="font-mono text-xs text-zinc-600 tabular-nums">
            Total terpakai:{' '}
            <span className="font-semibold text-zinc-900">
              {formatBytes(summary.totalUsedBytes)}
            </span>
            <span className="mx-1.5 text-zinc-300" aria-hidden="true">|</span>
            <span>{summary.totalFiles} file di {summary.totalBuckets} bucket</span>
          </div>
        </div>

        {loading && buckets.length === 0 ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="h-24 animate-pulse rounded-xl border border-zinc-200 bg-zinc-50"
              />
            ))}
          </div>
        ) : buckets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-6 text-center text-xs text-zinc-500">
            Belum ada bucket tersimpan. Klik <span className="font-semibold text-zinc-800">Buat bucket</span> di bagian atas untuk membuat penyimpanan baru.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {buckets.map((bucket) => {
              const isActive = bucket.name === activeBucket;
              const usagePct = Math.max(
                bucket.totalSizeBytes > 0 ? 8 : 0,
                Math.round((bucket.totalSizeBytes / maxBytes) * 100)
              );

              return (
                <div
                  key={bucket.name}
                  className={`group relative flex flex-col justify-between rounded-xl border p-3.5 transition-colors duration-150 ${
                    isActive
                      ? 'border-zinc-900 bg-zinc-900 text-white'
                      : 'border-zinc-200 bg-zinc-50/70 text-zinc-900 hover:border-zinc-400 hover:bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectBucket(bucket.name)}
                      className="min-w-0 flex-1 text-left focus:outline-none"
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`truncate font-mono text-[13px] font-semibold ${
                            isActive ? 'text-teal-300' : 'text-zinc-900'
                          }`}
                        >
                          {bucket.name}
                        </span>
                      </div>
                      <p
                        className={`mt-0.5 truncate text-[11px] ${
                          isActive ? 'text-zinc-300' : 'text-zinc-500'
                        }`}
                      >
                        {bucket.description}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRequestDeleteBucket(bucket);
                      }}
                      className={`rounded p-1 transition-opacity ${
                        isActive
                          ? 'text-zinc-400 hover:bg-zinc-800 hover:text-red-400'
                          : 'text-zinc-400 opacity-0 hover:bg-red-50 hover:text-red-600 group-hover:opacity-100'
                      }`}
                      title={`Hapus ${bucket.name}`}
                      aria-label={`Hapus ${bucket.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectBucket(bucket.name)}
                    className="mt-3 block w-full text-left focus:outline-none"
                  >
                    <div
                      className={`h-1 w-full overflow-hidden rounded-full ${
                        isActive ? 'bg-zinc-800' : 'bg-zinc-200'
                      }`}
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-200 ${
                          isActive ? 'bg-teal-400' : 'bg-teal-600'
                        }`}
                        style={{ width: `${usagePct}%` }}
                      />
                    </div>
                    <div
                      className={`mt-2 flex items-center justify-between font-mono text-[11px] tabular-nums ${
                        isActive ? 'text-zinc-300' : 'text-zinc-500'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <span className="inline-flex items-center gap-1">
                          <Folder className="h-3 w-3" aria-hidden="true" />
                          {bucket.folderCount}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <FileText className="h-3 w-3" aria-hidden="true" />
                          {bucket.fileCount}
                        </span>
                      </span>
                      <span className={isActive ? 'font-semibold text-white' : 'font-semibold text-zinc-800'}>
                        {formatBytes(bucket.totalSizeBytes)}
                      </span>
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
