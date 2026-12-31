// Opens a funder's page and the files with its rules, as text.
//
// ⚠️ The addresses come from a web search, so they are strangers': only http(s),
// only public addresses (checked at the moment of connecting, so a name that
// points inside the server does not get there, also after a redirect), a size
// and a time limit, and nothing is run. What comes back is data.

import http from 'http';
import https from 'https';
import { lookup as dnsLookup } from 'dns';
import { BlockList, isIP } from 'net';
import zlib from 'zlib';
import { createRequire } from 'module';
import { readHtml, rulesLinks, type PageDoc } from '@shared/opportunities';
import { neutraliseInjected } from '@shared/untrusted-content';

const MAX_BYTES = 12 * 1024 * 1024, TIMEOUT = 20_000, MAX_TEXT = 90_000;

const INSIDE = new BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]] as const) INSIDE.addSubnet(a, n, 'ipv4');
/** Only what is certainly out on the internet. In IPv6 that is 2000::/3, minus the ranges that carry an IPv4 address inside. */
export function isPublic(ip: string): boolean {
  if (isIP(ip) === 4) return !INSIDE.check(ip, 'ipv4');
  return isIP(ip) === 6 && /^[23]/.test(ip) && !/^(2001:0{0,4}:|2001:db8|2002:)/i.test(ip);
}
const guardedLookup = (host: string, opts: any, cb: any) => dnsLookup(host, { ...opts, all: true }, (err, found) => {
  const list = (found ?? []) as unknown as Array<{ address: string; family: number }>;
  if (err || !list.length || list.some(a => !isPublic(a.address))) return cb(err ?? new Error('address not public'));
  return opts?.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
});

export function get(url: string, hops = 0): Promise<{ url: string; type: string; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const u = new URL(url), host = u.hostname.replace(/^\[|\]$/g, '');
    if (!/^https?:$/.test(u.protocol) || u.username || (u.port && !['80', '443'].includes(u.port)) || (isIP(host) && !isPublic(host))) return reject(new Error('address not allowed'));
    const req = (u.protocol === 'https:' ? https : http).get(u, {
      lookup: guardedLookup as any,
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; FundingCallReader/1.0)', accept: 'text/html,application/pdf,*/*;q=0.5', 'accept-language': 'pt-BR,pt;q=0.9,en;q=0.5', 'accept-encoding': 'gzip, deflate, br' },
    }, res => {
      const code = res.statusCode ?? 0;
      if (code >= 300 && code < 400 && res.headers.location) {
        res.destroy(); clearTimeout(timer);
        if (hops >= 5) return reject(new Error('too many redirects'));
        try { return resolve(get(new URL(res.headers.location, u).href, hops + 1)); } catch (e) { return reject(e as Error); }
      }
      if (code !== 200) { res.destroy(); return fail(new Error(`answered ${code}`)); }
      const enc = res.headers['content-encoding'];
      const stream = enc === 'gzip' ? res.pipe(zlib.createGunzip()) : enc === 'deflate' ? res.pipe(zlib.createInflate()) : enc === 'br' ? res.pipe(zlib.createBrotliDecompress()) : res;
      const parts: Buffer[] = []; let n = 0;
      stream.on('data', (b: Buffer) => { n += b.length; if (n > MAX_BYTES) { req.destroy(); fail(new Error('too large')); } else parts.push(b); });
      stream.on('error', fail); res.on('error', fail);
      stream.on('end', () => { clearTimeout(timer); resolve({ url: u.href, type: String(res.headers['content-type'] ?? ''), body: Buffer.concat(parts) }); });
    });
    const fail = (e: Error) => { clearTimeout(timer); reject(e); };
    const timer = setTimeout(() => { req.destroy(); fail(new Error('took too long')); }, TIMEOUT);
    req.on('error', fail);
  });
}

async function toDoc(url: string): Promise<PageDoc> {
  const r = await get(url), head = r.body.subarray(0, 5).toString('latin1');
  let doc: PageDoc;
  if (head === '%PDF-') {
    // The words only: a page's pictures would each cost a model call, and a rule is written.
    const { PDFParse } = createRequire(import.meta.url)('pdf-parse');
    const parser = new PDFParse(new Uint8Array(r.body));
    try { await parser.load(); doc = { url: r.url, links: [], text: ((await parser.getText()).pages ?? []).map((p: any) => p.text).join('\n') }; } finally { await parser.destroy?.(); }
  } else if (head.startsWith('PK') && /wordprocessingml|\.docx/i.test(r.type + r.url)) {
    const mammoth = createRequire(import.meta.url)('mammoth');
    doc = { url: r.url, links: [], text: (await mammoth.extractRawText({ buffer: r.body })).value };
  } else if (/html|xml|text\/plain/i.test(r.type) || /^\s*</.test(head)) {
    const start = r.body.subarray(0, 4000).toString('latin1');
    const latin = /charset=["']?(iso-8859-1|windows-1252|latin1)/i.test(`${r.type} ${start}`);
    doc = readHtml(new TextDecoder(latin ? 'windows-1252' : 'utf-8').decode(r.body), r.url);
  } else throw new Error(`cannot read ${r.type || 'this file'}`);
  doc.text = neutraliseInjected(doc.text.replace(/\u0000/g, '')).text.slice(0, MAX_TEXT);
  return doc;
}

/** The page, then the files that hold its rules. A file that would not open is named, never silently missing. */
export async function openPage(url: string): Promise<{ docs: PageDoc[]; unopened: string[] }> {
  const page = await toDoc(url);
  if (page.text.length < 300) throw new Error('almost no text');
  const wanted = rulesLinks(page), files = await Promise.allSettled(wanted.map(toDoc));
  const docs = [page], unopened: string[] = [];
  files.forEach((f, i) => { if (f.status === 'fulfilled' && f.value.text.trim().length > 200) docs.push(f.value); else unopened.push(wanted[i]); });
  return { docs, unopened };
}
