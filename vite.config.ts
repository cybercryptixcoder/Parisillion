import { defineConfig, type Plugin } from 'vite';

// In development, /api/* runs the real Pages Functions in Node, with a local
// SQLite file standing in for D1. Production uses Cloudflare Pages Functions.
function pagesFunctions(): Plugin {
  return {
    name: 'pages-functions-dev',
    apply: 'serve',
    async configureServer(server) {
      const { DatabaseSync } = await import('node:sqlite');
      const sqlite = new DatabaseSync(process.env.DEV_DB || '.dev-meter.sqlite');
      const DB = {
        prepare(sql: string) {
          let args: unknown[] = [];
          const stmt = {
            bind(...a: unknown[]) { args = a; return stmt; },
            async first() { return (sqlite.prepare(sql).get(...(args as never[])) as unknown) ?? null; },
            async run() { sqlite.prepare(sql).run(...(args as never[])); return { success: true }; },
            async all() { return { results: sqlite.prepare(sql).all(...(args as never[])) }; },
          };
          return stmt;
        },
      };
      const env = {
        LUMINAL_API_KEY: process.env.LUMINAL_API_KEY || '',
        SEAL_KEY: process.env.SEAL_KEY || 'dev-only-seal-key',
        DB: process.env.DEV_NO_DB ? undefined : DB,
      };
      server.middlewares.use(async (req, res, next) => {
        const m = req.url?.match(/^\/api\/(couple|state|round|answers|guess|forget|map|bump)$/);
        if (!m || req.method !== 'POST') return next();
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const request = new Request('http://localhost' + req.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': String(req.headers['x-test-ip'] || '127.0.0.1') },
          body: Buffer.concat(chunks),
        });
        const mod = await server.ssrLoadModule(`/functions/api/${m[1]}.ts`);
        const response: Response = await mod.onRequestPost({ request, env });
        res.statusCode = response.status;
        response.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(Buffer.from(await response.arrayBuffer()));
      });
    },
  };
}

export default defineConfig({
  plugins: [pagesFunctions()],
  build: { target: 'es2020', assetsInlineLimit: 0 },
  server: { host: '127.0.0.1', port: 5173 },
});
