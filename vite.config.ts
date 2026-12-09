import { access, writeFile } from 'node:fs/promises';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json' with { type: 'json' };

/**
 * Dev server only: lets the Studio (/studio) write an edited data file back into src/data,
 * formatted like the rest of the project. Only existing JSON files under src/data are writable.
 */
function studioSave(): Plugin {
  return {
    name: 'studio-save',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__studio/save', (req, res) => {
        const reply = (status: number, body: object) => {
          res.statusCode = status;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(body));
        };
        if (req.method !== 'POST') {
          reply(405, { error: 'POST only' });
          return;
        }
        let body = '';
        req.setEncoding('utf8');
        req.on('data', (chunk: string) => (body += chunk));
        req.on('end', () => {
          void (async () => {
            try {
              const { path, data } = JSON.parse(body) as { path?: unknown; data?: unknown };
              if (typeof path !== 'string' || !/^[a-z0-9-]+\/[a-z0-9-]+\.json$/.test(path))
                throw new Error('Not a data file path');
              const file = fileURLToPath(new URL(`./src/data/${path}`, import.meta.url));
              await access(file);
              const prettier = await import('prettier');
              const options = (await prettier.resolveConfig(file)) ?? {};
              const text = await prettier.format(JSON.stringify(data, null, 2), {
                ...options,
                filepath: file,
              });
              await writeFile(file, text);
              reply(200, { ok: true });
            } catch (e) {
              reply(400, { error: e instanceof Error ? e.message : String(e) });
            }
          })();
        });
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), studioSave()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    outDir: 'dist',
    // Hashed bundles go to /bundle so they never mix with unhashed files in public/assets.
    assetsDir: 'bundle',
    sourcemap: false,
  },
});
