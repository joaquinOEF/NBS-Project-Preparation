// The server the e2e suite runs against (playwright.config.ts → webServer).
//
// It serves a BUILT app. In developer mode every page open loads hundreds of
// source files and the server compiles them on the way: most of the suite's
// processor time went there, and the first tests of a run failed waiting for a
// page that was still compiling. The build takes about 10 s and is kept, by the
// content of what goes into it, so it is shared by every worktree and made again
// only when the app changed.
//
//   E2E_DEV=1  the developer server instead (source files, no build)
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const env = { ...process.env };

/** Everything the browser's bundle is made from: committed, changed and new files alike. */
function fingerprint() {
  const inputs = ['client', 'shared', 'attached_assets', 'vite.config.ts', 'scripts/precompress.ts', 'tailwind.config.ts', 'postcss.config.js', 'package-lock.json'];
  const list = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...inputs], { cwd: root, maxBuffer: 64 << 20 }).toString().split('\0').filter(Boolean).sort();
  const h = createHash('sha256');
  for (const f of list) {
    const p = path.join(root, f);
    if (!fs.existsSync(p) || !fs.statSync(p).isFile()) continue;
    h.update(f).update('\0').update(fs.readFileSync(p)).update('\0');
  }
  // Vite puts VITE_* values into the bundle, from the environment and from .env files.
  for (const f of fs.readdirSync(root).filter(n => n.startsWith('.env')).sort()) if (fs.statSync(path.join(root, f)).isFile()) h.update(f).update(fs.readFileSync(path.join(root, f)));
  for (const k of Object.keys(env).filter(k => k.startsWith('VITE_')).sort()) h.update(`${k}=${env[k]}`);
  return h.digest('hex').slice(0, 20);
}

if (env.E2E_DEV !== '1') {
  const store = path.join(os.tmpdir(), 'nbs-e2e-builds');
  fs.mkdirSync(store, { recursive: true });
  const dir = path.join(store, fingerprint());
  if (!fs.existsSync(path.join(dir, 'index.html'))) {
    // Built aside and moved into place: two runs starting together never read half a build.
    const tmp = `${dir}.${process.pid}`;
    const r = spawnSync(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', tmp, '--emptyOutDir', '--logLevel', 'warn'], { cwd: root, stdio: 'inherit', env: { ...env, NODE_ENV: 'production', E2E_BUILD: '1' } });
    if (r.status !== 0) { fs.rmSync(tmp, { recursive: true, force: true }); process.exit(r.status ?? 1); }
    try { fs.renameSync(tmp, dir); } catch { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  fs.utimesSync(dir, new Date(), new Date());
  // The last few are kept, for going back and forth between branches. A day old at least: another run may be on it.
  const old = fs.readdirSync(store).map(n => ({ p: path.join(store, n), t: fs.statSync(path.join(store, n)).mtimeMs })).sort((a, b) => b.t - a.t).slice(5);
  for (const x of old) if (Date.now() - x.t > 86_400_000) fs.rmSync(x.p, { recursive: true, force: true });
  env.E2E_CLIENT_DIR = dir;
}

const child = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { cwd: root, stdio: 'inherit', env });
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => child.kill(s));
child.on('exit', code => process.exit(code ?? 0));
