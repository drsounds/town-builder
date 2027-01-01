// Production entry point for self-hosting (`bun run build && bun run start`):
// serves the built files in dist/. The app runs entirely in the browser, so
// there is nothing else to serve.
import { join, normalize } from "node:path";

const root = join(import.meta.dir, "dist");
const port = Number(process.env.PORT ?? 3000);
const hostname = process.env.HOST ?? "0.0.0.0";

async function staticFile(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.length > 1024 || decoded.includes("\0")) return null;
  const path = join(root, normalize(decoded.endsWith("/") ? `${decoded}index.html` : decoded));
  if (!path.startsWith(`${root}/`)) return null;
  try {
    const file = Bun.file(path);
    return (await file.exists()) ? file : null;
  } catch {
    return null;
  }
}

const server = Bun.serve({
  port,
  hostname,
  async fetch(request) {
    if (request.method !== "GET" && request.method !== "HEAD")
      return new Response("Method not allowed", { status: 405 });
    const { pathname } = new URL(request.url);
    const file = await staticFile(pathname);
    if (!file) return new Response("Not found", { status: 404 });
    return new Response(file, {
      headers: {
        // Built files carry a hash in their name; the page itself is always checked again.
        "Cache-Control": pathname.startsWith("/assets/")
          ? "public, max-age=31536000, immutable"
          : "no-cache",
        "X-Content-Type-Options": "nosniff",
      },
    });
  },
});

console.log(`Listening on http://${server.hostname}:${server.port}`);
