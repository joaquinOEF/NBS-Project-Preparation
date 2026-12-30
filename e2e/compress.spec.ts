import { test, expect } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';
import { cacheRule, compressAnswers, precompressedStatic } from '../server/compress';

// Until 30 Dec 2026 everything went to the phone as it is: 15 s for an
// organisation's first page on slow mobile data. This fails if that comes back.

/** As the wire has it: Playwright's own client opens the compressed body before we see it. */
function raw(url: string, headers: Record<string, string>): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((ok, no) => http.get(url, { headers }, r => {
    const parts: Buffer[] = [];
    r.on('data', d => parts.push(d)).on('end', () => ok({ status: r.statusCode!, headers: r.headers, body: Buffer.concat(parts) }));
  }).on('error', no));
}

test('the main script travels compressed and is kept for good; the page itself is always asked again', async ({ baseURL }) => {
  const page = await raw(baseURL + '/', {});
  const script = page.body.toString().match(/\/assets\/index-[\w-]+\.js/)![0];
  const plain = await raw(baseURL + script, {});
  const small = await raw(baseURL + script, { 'accept-encoding': 'gzip, deflate' });
  expect(small.headers['content-encoding']).toBe('gzip');
  expect(small.headers['content-type']).toContain('javascript');
  expect(small.headers['cache-control']).toContain('immutable');
  expect(small.headers.vary).toContain('Accept-Encoding');
  expect(small.body.length).toBeLessThan(plain.body.length / 2);
  expect(zlib.gunzipSync(small.body).equals(plain.body)).toBe(true);
  expect(page.headers['cache-control']).toBe('no-cache');
  expect((await raw(baseURL + '/coordinator-login', {})).headers['cache-control']).toBe('no-cache');
});

test('a map file asked again costs an answer, not the file', async ({ baseURL }) => {
  const url = baseURL + '/sample-data/porto-alegre-neighborhood-zones.json';
  const first = await raw(url, { 'accept-encoding': 'gzip' });
  expect(first.body.length).toBeLessThan(700_000);
  expect(JSON.parse(zlib.gunzipSync(first.body).toString()).geoJson.features.length).toBeGreaterThan(90);
  const again = await raw(url, { 'accept-encoding': 'gzip', 'if-none-match': String(first.headers.etag) });
  expect(again.status).toBe(304);
  expect(again.body.length).toBe(0);
});

test('what a route answers is compressed when asked, whole when not; streams and files are left alone', async () => {
  const text = 'Não há água na praça — '.repeat(200);
  const app = express();
  app.use(compressAnswers);
  app.get('/json', (_q, r) => { r.status(201).json({ text }); });
  app.get('/page', (_q, r) => { r.send(`<p>${text}</p>`); });
  app.get('/small', (_q, r) => { r.json({ ok: true }); });
  app.get('/bytes', (_q, r) => { r.type('xlsx').send(Buffer.from(text)); });
  app.get('/stream', (_q, r) => { r.setHeader('Content-Type', 'text/event-stream'); r.write(`data: ${text}\n\n`); r.end(); });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(ok => server.once('listening', ok));
  const at = (p: string, enc = 'gzip') => raw(`http://127.0.0.1:${(server.address() as any).port}${p}`, { 'accept-encoding': enc });
  try {
    const json = await at('/json');
    expect(json.status).toBe(201);
    expect(json.headers['content-encoding']).toBe('gzip');
    expect(JSON.parse(zlib.gunzipSync(json.body).toString())).toEqual({ text });
    const page = await at('/page');
    expect(page.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(zlib.gunzipSync(page.body).toString()).toBe(`<p>${text}</p>`);
    const whole = await at('/json', 'identity');
    expect(whole.headers['content-encoding']).toBeUndefined();
    expect(JSON.parse(whole.body.toString())).toEqual({ text });
    for (const p of ['/small', '/bytes', '/stream']) expect((await at(p)).headers['content-encoding'], p).toBeUndefined();
  } finally { server.close(); }
});

test('only a name with its content\'s hash is kept for good', () => {
  expect(cacheRule('/assets/index-B_ZfthqH.js')).toContain('immutable');
  expect(cacheRule('/assets/nbs/bioswales.jpg')).toBe('public, max-age=86400');
  expect(cacheRule('/sample-data/layer-legends.json')).toBe('no-cache');
  expect(cacheRule('/index.html')).toBe('no-cache');
});

test('leaving in the middle of a download is not reported as a server error', async ({}, info) => {
  const dir = info.outputPath('site');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'a.js'), 'x');
  fs.writeFileSync(path.join(dir, 'a.js.gz'), zlib.gzipSync(randomBytes(20_000_000), { level: 1 }));
  const app = express();
  const reported: any[] = [];
  app.use(precompressedStatic(dir));
  app.use((err: any, _q: any, r: any, _n: any) => { reported.push(err.message); r.destroy(); });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(ok => server.once('listening', ok));
  const url = `http://127.0.0.1:${(server.address() as any).port}/a.js`;
  try {
    // Before the first byte and after it.
    const early = http.get(url, { headers: { 'accept-encoding': 'gzip' } }); early.on('error', () => {});
    early.on('socket', s => s.on('connect', () => setTimeout(() => early.destroy(), 1)));
    await new Promise<void>(ok => { const q = http.get(url, { headers: { 'accept-encoding': 'gzip' } }, r => { r.once('data', () => { q.destroy(); ok(); }); r.on('error', () => {}); }); q.on('error', () => {}); });
    await new Promise(r => setTimeout(r, 300));
    expect(reported).toEqual([]);
    expect((await raw(url, { 'accept-encoding': 'gzip' })).status).toBe(200);
  } finally { server.close(); }
});
