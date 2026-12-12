import express from 'express';
import multer from 'multer';
import path from 'node:path';
import {
  browseBucket,
  createBucket,
  createFolder,
  deleteBucket,
  deleteFile,
  deleteFolder,
  getFileForDownload,
  getOfficePreview,
  listBuckets,
  resetDemoStorage,
  saveUploadedFiles,
  searchFiles,
  STORAGE_ROOT,
  StorageError,
} from './storageService.ts';

const MAX_FILE_SIZE_MB = Number(process.env.MAX_FILE_SIZE_MB || 25);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_MB * 1024 * 1024,
    files: 20,
  },
});

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'EduBucket Cloud Storage',
      storageRoot: path.basename(STORAGE_ROOT),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/buckets', async (_req, res, next) => {
    try {
      const data = await listBuckets();
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/buckets', async (req, res, next) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name : '';
      const description = typeof req.body?.description === 'string' ? req.body.description : '';
      const bucket = await createBucket(name, description);
      res.status(201).json({ bucket });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/buckets/:bucketName', async (req, res, next) => {
    try {
      await deleteBucket(req.params.bucketName);
      res.json({ deleted: true, bucketName: req.params.bucketName });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/buckets/:bucketName/browse', async (req, res, next) => {
    try {
      const folderPath = typeof req.query.path === 'string' ? req.query.path : '';
      const data = await browseBucket(req.params.bucketName, folderPath);
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/buckets/:bucketName/folders', async (req, res, next) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name : '';
      const parentPath = typeof req.body?.parentPath === 'string' ? req.body.parentPath : '';
      const folder = await createFolder(req.params.bucketName, name, parentPath);
      res.status(201).json({ folder });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/buckets/:bucketName/folders', async (req, res, next) => {
    try {
      const folderPath = typeof req.query.path === 'string' ? req.query.path : '';
      await deleteFolder(req.params.bucketName, folderPath);
      res.json({ deleted: true, path: folderPath });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/buckets/:bucketName/upload', upload.array('files', 20), async (req, res, next) => {
    try {
      const folderPath = typeof req.body?.folderPath === 'string' ? req.body.folderPath : '';
      const uploadedFiles = Array.isArray(req.files) ? req.files : [];
      const saved = await saveUploadedFiles(req.params.bucketName, folderPath, uploadedFiles);
      res.status(201).json({ uploaded: saved });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/buckets/:bucketName/files/download', async (req, res, next) => {
    try {
      const filePath = typeof req.query.path === 'string' ? req.query.path : '';
      const inline = req.query.inline === '1' || req.query.inline === 'true';
      const fileInfo = await getFileForDownload(req.params.bucketName, filePath);

      const canPreviewInline = inline && (fileInfo.format === 'PDF' || fileInfo.format === 'JPG');
      const dispositionType = canPreviewInline ? 'inline' : 'attachment';
      const encodedName = encodeURIComponent(fileInfo.fileName);

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', fileInfo.mimeType);
      res.setHeader(
        'Content-Disposition',
        `${dispositionType}; filename="${fileInfo.fileName}"; filename*=UTF-8''${encodedName}`
      );
      res.sendFile(fileInfo.absolutePath);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/buckets/:bucketName/files/preview', async (req, res, next) => {
    try {
      const filePath = typeof req.query.path === 'string' ? req.query.path : '';
      const preview = await getOfficePreview(req.params.bucketName, filePath);
      res.json(preview);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/buckets/:bucketName/files', async (req, res, next) => {
    try {
      const filePath = typeof req.query.path === 'string' ? req.query.path : '';
      await deleteFile(req.params.bucketName, filePath);
      res.json({ deleted: true, path: filePath });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/search', async (req, res, next) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const bucket = typeof req.query.bucket === 'string' ? req.query.bucket : '';
      const format = typeof req.query.format === 'string' ? req.query.format : '';
      const result = await searchFiles(q, bucket, format);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/reset-demo', async (_req, res, next) => {
    try {
      const data = await resetDemoStorage();
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          res.status(400).json({
            error: `Ukuran file melebihi batas maksimal ${MAX_FILE_SIZE_MB} MB.`,
          });
          return;
        }
        res.status(400).json({ error: err.message });
        return;
      }

      if (err instanceof StorageError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }

      const message = err instanceof Error ? err.message : 'Terjadi kesalahan pada server.';
      res.status(500).json({ error: message });
    }
  );

  return app;
}
