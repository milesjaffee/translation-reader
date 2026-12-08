// Vercel serverless entry point. Vercel serves the Angular build as static
// files, so the Express app in src/server.ts (which owns /api/*) only runs here.
// vercel.json rewrites /api/* to this function; req.url keeps the original path.
export default async function handler(req, res) {
  const { reqHandler } = await import('../dist/cratylus/server/server.mjs');
  return reqHandler(req, res);
}
