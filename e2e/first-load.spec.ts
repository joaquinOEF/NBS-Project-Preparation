import { test, expect } from '@playwright/test';

// What a phone has to fetch and read before anything shows. A library that
// slips into the first script is invisible in review and felt by every
// organisation on mobile data, so the size has a limit: raising it is a decision.
const LIMIT_KB = 1_150; // 1,096 kB on 30 Dec 2026; it was 1,277

test('the first page stays light: one script under its limit, nothing from outside ahead of it', async ({ request }) => {
  const html = await (await request.get('/')).text();
  const scripts = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map(m => m[1]);
  expect(scripts, 'only our own script').toEqual([expect.stringMatching(/^\/assets\/index-[\w-]+\.js$/)]);
  const kb = (await (await request.get(scripts[0])).body()).length / 1000;
  expect(kb, 'main script, kB before compression').toBeLessThan(LIMIT_KB);
  // An outside stylesheet that is not marked for later holds the first paint.
  const outside = [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*>/g)].map(m => m[0]).filter(l => l.includes('https://'));
  for (const l of outside) expect(l).toContain('media="print"');
  for (const icon of ['/poc-icon.png', '/assets/nbs-icon.png', '/assets/assistant-icon.png']) {
    expect((await (await request.get(icon)).body()).length, icon).toBeLessThan(80_000);
  }
});
