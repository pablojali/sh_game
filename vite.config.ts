import { createHash } from 'node:crypto';
import { access, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json' with { type: 'json' };
import { readFiles } from './functions/api/studio/[[route]]';
import {
  excludePlayer,
  readAnalytics,
  readMarketing,
  type AnalyticsEnv,
} from './studio-server/analytics';
import {
  INBOX_DIR,
  INBOX_FILE,
  INBOX_TYPES,
  PROMO_DIR,
  PROMO_FILE,
  readInboxUploads,
  sameName,
} from './studio-server/inbox';
import { checkUpload } from './studio-server/media';
import { studioHeaders } from './studio-server/headers';

/**
 * Dev server only: the Studio's save endpoint, writing an edited data file back into src/data.
 * The page sends the file already formatted with Prettier; only existing JSON files under
 * src/data are writable. (The private studio site commits to GitHub instead: see
 * functions/api/studio.)
 */
function studioSave(env: AnalyticsEnv): Plugin {
  return {
    name: 'studio-save',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/studio', (req, res) => {
        const reply = (status: number, body: object) => {
          res.statusCode = status;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(body));
        };
        const inbox = fileURLToPath(new URL(`./${INBOX_DIR}/`, import.meta.url));
        if (req.method === 'GET' && req.url === '/analytics') {
          void readAnalytics(env).then(({ status, body }) => reply(status, body));
          return;
        }
        if (req.method === 'GET' && req.url === '/marketing') {
          void readMarketing(env).then(({ status, body }) => reply(status, body));
          return;
        }
        if (req.method === 'GET' && req.url === '/info') {
          reply(200, { target: 'disk' });
          return;
        }
        const promoDir = fileURLToPath(new URL(`./${PROMO_DIR}/`, import.meta.url));
        const raw = /^\/(inbox|promo)\/raw\?/.exec(req.url ?? '');
        if (req.method === 'GET' && raw) {
          const promo = raw[1] === 'promo';
          const params = new URLSearchParams((req.url ?? '').slice(raw[0].length));
          const name = params.get('name') ?? '';
          if (!(promo ? PROMO_FILE : INBOX_FILE).test(name)) {
            reply(400, { error: 'Not a file there' });
            return;
          }
          void readFile(join(promo ? promoDir : inbox, name)).then(
            (bytes) => {
              res.setHeader('content-type', INBOX_TYPES[name.split('.').pop() ?? ''] ?? '');
              if (params.has('download'))
                res.setHeader('content-disposition', `attachment; filename="${name}"`);
              res.end(bytes);
            },
            () => reply(404, { error: 'Not found' }),
          );
          return;
        }
        if (req.method === 'GET' && req.url === '/promo') {
          void inboxFiles(promoDir).then((files) => reply(200, { files }));
          return;
        }
        if (req.method === 'GET' && req.url === '/inbox') {
          void inboxFiles(inbox).then((files) => reply(200, { files }));
          return;
        }
        if (
          req.method !== 'POST' ||
          (req.url !== '/save' &&
            req.url !== '/upload' &&
            req.url !== '/inbox' &&
            req.url !== '/analytics/exclude')
        ) {
          reply(404, { error: 'Not found' });
          return;
        }
        let body = '';
        req.setEncoding('utf8');
        req.on('data', (chunk: string) => (body += chunk));
        req.on('end', () => {
          void (async () => {
            try {
              if (req.url === '/analytics/exclude') {
                const { status, body: out } = await excludePlayer(env, JSON.parse(body));
                reply(status, out);
                return;
              }
              if (req.url === '/inbox') {
                const files = readInboxUploads(JSON.parse(body));
                await mkdir(inbox, { recursive: true });
                const saved: string[] = [];
                for (const file of files) {
                  const name = `${file.name}.${file.ext}`;
                  for (const old of await inboxFiles(inbox))
                    if (sameName(old.name, file.name) && old.name !== name)
                      await rm(join(inbox, old.name));
                  await writeFile(join(inbox, name), Buffer.from(file.base64, 'base64'));
                  saved.push(`${INBOX_DIR}/${name}`);
                }
                reply(200, { ok: true, message: `Saved ${saved.join(', ')}.` });
                return;
              }
              if (req.url === '/upload') {
                // Same rules as the studio site's function (studio-server/media.ts).
                const { dir, name, base64 } = JSON.parse(body) as Record<string, unknown>;
                const { file } = checkUpload(dir, name, base64);
                const path = fileURLToPath(new URL(`./src/assets/${file}`, import.meta.url));
                await mkdir(dirname(path), { recursive: true });
                // A video uploaded in the other format replaces the old one.
                if (dir === 'videos')
                  for (const ext of ['mp4', 'webm'])
                    await rm(path.replace(/\.\w+$/, `.${ext}`), { force: true });
                await writeFile(path, Buffer.from(base64 as string, 'base64'));
                reply(200, { ok: true, message: `Saved src/assets/${file}.` });
                return;
              }
              // Every file is checked before any is written: all of them are saved, or none.
              const files = readFiles(JSON.parse(body));
              const targets = files.map((f) => ({
                text: f.text,
                file: fileURLToPath(new URL(`./src/data/${f.path}`, import.meta.url)),
              }));
              for (const { file } of targets) await access(file);
              for (const { file, text } of targets) await writeFile(file, text);
              const what =
                files.length === 1
                  ? `src/data/${files[0]?.path ?? ''}`
                  : `${String(files.length)} files`;
              reply(200, { ok: true, message: `Saved ${what}. Commit to keep the changes.` });
            } catch (e) {
              reply(400, { error: e instanceof Error ? e.message : String(e) });
            }
          })();
        });
      });
    },
  };
}

/**
 * Which requests run Cloudflare Pages Functions. The studio site runs its key lock on every
 * request; the public game only routes the (404ing) studio API there, so its pages and assets
 * never invoke a function.
 */
function pagesRoutes(studio: boolean): Plugin {
  let outDir = 'dist';
  return {
    name: 'pages-routes',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    async closeBundle() {
      const routes = { version: 1, include: studio ? ['/*'] : ['/api/studio/*'], exclude: [] };
      await writeFile(join(outDir, '_routes.json'), `${JSON.stringify(routes, null, 2)}\n`);
    },
  };
}

/** The studio build may be framed by studio.deuxdrapeaux.eu (see studio-server/headers.ts). */
function studioFraming(studio: boolean): Plugin {
  let outDir = 'dist';
  return {
    name: 'studio-framing',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    async closeBundle() {
      if (!studio) return;
      const file = join(outDir, '_headers');
      await writeFile(file, studioHeaders(await readFile(file, 'utf8')));
    },
  };
}

/**
 * The public game's service worker (PWA): precaches the whole build, so the game installs and
 * runs offline. Not in the studio build, which sits behind its key lock.
 */
function offlineShell(enabled: boolean): Plugin {
  let outDir = 'dist';
  return {
    name: 'offline-shell',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    async closeBundle() {
      if (!enabled) return;
      const skip = new Set(['_headers', '_redirects', '_routes.json', 'sw.js']);
      const files: string[] = [];
      const hash = createHash('sha256');
      const walk = async (dir: string, prefix: string) => {
        for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) =>
          a.name.localeCompare(b.name),
        )) {
          const rel = `${prefix}${entry.name}`;
          if (entry.name.startsWith('.')) continue;
          if (entry.isDirectory()) await walk(join(dir, entry.name), `${rel}/`);
          else if (!skip.has(rel) && !/\.(mp4|webm)$/.test(rel)) {
            files.push(`/${rel}`);
            hash.update(`${rel}:${String((await stat(join(dir, entry.name))).size)};`);
          }
        }
      };
      await walk(outDir, '');
      hash.update(await readFile(join(outDir, 'index.html')));
      const template = await readFile(
        fileURLToPath(new URL('./scripts/sw-template.js', import.meta.url)),
        'utf8',
      );
      const sw = template
        .replace('__VERSION__', `${pkg.version}-${hash.digest('hex').slice(0, 12)}`)
        .replace(
          '__PRECACHE__',
          JSON.stringify(
            ['/', ...files.filter((f) => f !== '/index.html'), '/index.html'],
            null,
            2,
          ),
        );
      await writeFile(join(outDir, 'sw.js'), sw);
    },
  };
}

/** The files in the local inbox folder. */
async function inboxFiles(dir: string): Promise<{ name: string; size: number }[]> {
  const names = await readdir(dir).catch(() => [] as string[]);
  const files = names.filter((n) => n !== 'README.md' && !n.startsWith('.'));
  return Promise.all(
    files.map(async (name) => ({ name, size: (await stat(join(dir, name))).size })),
  );
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => ({
  // The dev server's Analysis reads SUPABASE_* from a local, git-ignored .env file (all prefixes).
  plugins: [
    react(),
    studioSave(loadEnv(mode, process.cwd(), 'SUPABASE_') as AnalyticsEnv),
    pagesRoutes(mode === 'studio'),
    studioFraming(mode === 'studio'),
    offlineShell(mode !== 'studio'),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    // The Studio is in the dev server and the private studio build only, never the public game.
    __STUDIO__: JSON.stringify(command === 'serve' || mode === 'studio'),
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
    rolldownOptions: {
      output: {
        // React and the router change rarely: their own chunk stays cached across deploys.
        codeSplitting: {
          groups: [
            {
              name: 'vendor',
              test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/,
            },
          ],
        },
      },
    },
  },
}));
