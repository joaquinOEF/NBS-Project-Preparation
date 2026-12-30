import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import type { Plugin } from 'vite';

const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);
const TEXT = /\.(js|css|json|geojson|svg|html)$/;

/** Writes a `.br` and a `.gz` beside every text file of the build, once, here:
 *  the deployment's machine is small, and the map files are megabytes. They are
 *  served by server/compress.ts → precompressedStatic. */
export function precompress(): Plugin {
  let out = '';
  const forTests = process.env.E2E_BUILD === '1';
  return {
    name: 'precompress',
    apply: 'build',
    configResolved(c) { out = path.resolve(c.root, c.build.outDir); },
    async closeBundle() {
      if (!fs.existsSync(out)) return;
      const files = (fs.readdirSync(out, { recursive: true }) as string[]).filter(f => TEXT.test(f)).map(f => path.join(out, f));
      await Promise.all(files.map(async f => {
        const raw = await fs.promises.readFile(f);
        if (raw.length < 1024) return;
        // The tests' build is served on localhost, where browsers take no brotli.
        const gz = await gzip(raw, { level: forTests ? 1 : 6 });
        await fs.promises.writeFile(`${f}.gz`, gz);
        if (forTests) return;
        // The hardest setting on code, which every visit loads; on the megabytes of map data it buys nothing.
        const quality = /\.(js|css)$/.test(f) ? 11 : 7;
        await fs.promises.writeFile(`${f}.br`, await brotli(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: quality, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }));
      }));
    },
  };
}
