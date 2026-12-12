import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from './apiApp.ts';

const app = createApiApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    const parsed = new URL(req.url, 'http://localhost');
    const routePath = parsed.searchParams.get('__path');
    if (routePath !== null) {
      parsed.searchParams.delete('__path');
      const remainingQuery = parsed.searchParams.toString();
      const normalizedSubPath = routePath.replace(/^\/+/, '');
      req.url = `/api/${normalizedSubPath}${remainingQuery ? `?${remainingQuery}` : ''}`;
    }
  }
  return app(req, res);
}
