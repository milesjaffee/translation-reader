// Vercel serverless entry point. Vercel serves the Angular build's static files
// directly; vercel.json rewrites everything else (/api/*, and page routes like
// /translate, which have no static index.html under SSR) to the Express app in
// src/server.ts. req.url keeps the original path.
export default async function handler(req, res) {
  const { reqHandler } = await import('../dist/cratylus/server/server.mjs');
  return reqHandler(req, res);
}
