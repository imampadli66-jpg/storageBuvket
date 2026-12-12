export function GET(): Response {
  return Response.json(
    {
      status: 'ok',
      service: 'edubucket-cloud-storage',
      runtime: 'vercel-serverless',
      storageModel: 'client-indexeddb-persistent',
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
      },
    },
  );
}
