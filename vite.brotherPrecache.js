import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const MANIFEST_TOKEN = 'const PRECACHE_MANIFEST = [];';
const BUILD_TOKEN = "const PRECACHE_BUILD = 'dev';";

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await walk(fullPath));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }
  return files;
}

function rank(url) {
  if (url === '/' || url === '/index.html') return 0;
  if (url.endsWith('.js') || url.endsWith('.mjs') || url.endsWith('.css')) return 1;
  return 2;
}

export function brotherLpgPrecache() {
  let outDir = '';

  return {
    name: 'brother-lpg-precache',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      const swPath = path.join(outDir, 'sw.js');
      const files = await walk(outDir);
      const manifest = [];

      for (const file of files) {
        const url = `/${path.relative(outDir, file).split(path.sep).join('/')}`;
        if (url === '/sw.js' || url.endsWith('.map')) continue;
        const body = await readFile(file);
        const revision = createHash('sha256').update(body).digest('hex').slice(0, 16);
        manifest.push({ url, revision });
        if (url === '/index.html') {
          manifest.push({ url: '/', revision });
        }
      }

      manifest.sort((left, right) => rank(left.url) - rank(right.url) || left.url.localeCompare(right.url));

      if (!manifest.some((entry) => entry.url === '/index.html')) {
        throw new Error('Brother LPG precache could not find the built index.html');
      }

      const buildId = createHash('sha256').update(JSON.stringify(manifest)).digest('hex').slice(0, 12);
      const source = await readFile(swPath, 'utf8');
      if (!source.includes(MANIFEST_TOKEN) || !source.includes(BUILD_TOKEN)) {
        throw new Error('Brother LPG service worker is missing its precache placeholders');
      }

      const next = source
        .replace(MANIFEST_TOKEN, `const PRECACHE_MANIFEST = ${JSON.stringify(manifest)};`)
        .replace(BUILD_TOKEN, `const PRECACHE_BUILD = '${buildId}';`);
      await writeFile(swPath, next);

      const javascriptCount = manifest.filter((entry) => entry.url.endsWith('.js') || entry.url.endsWith('.mjs')).length;
      const stylesheetCount = manifest.filter((entry) => entry.url.endsWith('.css')).length;
      console.log(`[brother-lpg] Precached ${manifest.length} URLs (${javascriptCount} JavaScript, ${stylesheetCount} CSS), build ${buildId}`);
    },
  };
}
