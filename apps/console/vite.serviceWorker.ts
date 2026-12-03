import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const TEMPLATE = fileURLToPath(new URL('./sw/worker.js', import.meta.url));
const PUBLIC_DIR = fileURLToPath(new URL('./public', import.meta.url));

/** Every file under a directory, as the paths it is served at. */
function servedFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `/${relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/')}`);
}

/**
 * Writes dist/sw.js from sw/worker.js (ADR 0061): the list of every file the build made and every public
 * file, to cache at install, and a version that changes whenever any of them does. Source maps and Vite's
 * own manifest are left out. Only `vite build` runs it; the dev server registers no worker.
 */
export function serviceWorkerPlugin(apiBase: string): Plugin {
  return {
    name: 'hakorem-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const hash = createHash('sha256');
      const built = Object.values(bundle)
        .filter((item) => !item.fileName.endsWith('.map') && !item.fileName.startsWith('.vite/'))
        .sort((a, b) => a.fileName.localeCompare(b.fileName));
      for (const item of built) {
        hash.update(item.fileName);
        hash.update(item.type === 'chunk' ? item.code : item.source);
      }
      const publicFiles = servedFiles(PUBLIC_DIR).sort();
      for (const path of publicFiles) {
        hash.update(path);
        hash.update(readFileSync(join(PUBLIC_DIR, path)));
      }
      const precache = [...built.map((item) => `/${item.fileName}`), ...publicFiles];
      const source = readFileSync(TEMPLATE, 'utf8')
        .replace('__HK_VERSION__', hash.digest('hex').slice(0, 16))
        .replace('__HK_PRECACHE__', JSON.stringify(precache).replaceAll("'", "\\'"))
        .replace('__HK_API_BASE__', apiBase.replaceAll("'", "\\'"));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}
