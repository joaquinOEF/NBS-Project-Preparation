import express, { type RequestHandler } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// Nothing in front of the app compresses: on 30 Dec 2026 the live site sent its
// 1.26 MB main script and the 2.7 MB neighbourhood map as they are. An
// organisation's first page took 15 s on slow mobile data, 5.5 s compressed.

/** Compresses the text a route answers with (JSON, printed pages). It wraps
 *  `res.send`, so the chat streams, which use `res.write`, and files sent as
 *  bytes never pass through here. */
export const compressAnswers: RequestHandler = (req, res, next) => {
  const send = res.send.bind(res);
  res.send = (body?: any) => {
    if (typeof body !== 'string' || body.length < 1024 || req.method === 'HEAD'
      || res.get('Content-Encoding') || !req.acceptsEncodings('gzip')) return send(body);
    const type = res.get('Content-Type') ?? 'text/html';
    res.set('Content-Type', /charset/i.test(type) ? type : `${type}; charset=utf-8`);
    res.vary('Accept-Encoding');
    res.set('Content-Encoding', 'gzip');
    return send(zlib.gzipSync(body, { level: 4 }));
  };
  next();
};

/** A file whose name carries its content's hash (`index-B_ZfthqH.js`) never changes. */
const HASHED = /^\/assets\/[^/]+-[\w-]{8}\.(js|css)$/;
const IMAGE = /\.(png|jpe?g|webp|svg)$/;

export function cacheRule(urlPath: string): string {
  if (HASHED.test(urlPath)) return 'public, max-age=31536000, immutable';
  // Same name after an edit: a day for pictures; data is asked again every time, and answered "unchanged" in a few bytes.
  return IMAGE.test(urlPath) ? 'public, max-age=86400' : 'no-cache';
}

/** The built client, sending the copies compressed at build time (scripts/precompress.ts) when the browser takes them. */
export function precompressedStatic(dir: string): RequestHandler {
  const plain = express.static(dir, { setHeaders: (res, file) => { if (!res.get('Cache-Control')) res.setHeader('Cache-Control', cacheRule('/' + path.relative(dir, file).split(path.sep).join('/'))); }, cacheControl: false });
  // Which copies exist is read once: a build does not change under a running server.
  const copies = new Set((fs.readdirSync(dir, { recursive: true }) as string[]).filter(f => /\.(br|gz)$/.test(f)).map(f => '/' + f.split(path.sep).join('/')));
  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const file = req.path === '/' ? '/index.html' : req.path;
    if (!copies.has(`${file}.gz`)) return plain(req, res, next);
    res.vary('Accept-Encoding');
    // By name, not by the header's order: "gzip, br" would otherwise pick the larger copy.
    const offered = req.acceptsEncodings();
    const enc = offered.includes('br') && copies.has(`${file}.br`) ? 'br' : offered.includes('gzip') ? 'gzip' : null;
    if (!enc) return plain(req, res, next);
    res.type(path.extname(file));
    res.set('Content-Encoding', enc);
    res.set('Cache-Control', cacheRule(file));
    res.sendFile(file + (enc === 'br' ? '.br' : '.gz'), { root: dir, cacheControl: false }, (err: any) => {
      // Someone who leaves mid-download is not a fault: express.static says nothing either.
      if (!err || err.code === 'ECONNABORTED' || err.syscall === 'write' || res.headersSent) return;
      res.removeHeader('Content-Encoding'); next(err);
    });
  };
}
