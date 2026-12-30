import { defineConfig } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

// The tests that ask for no browser and no server: rules, sums, texts, exports.
// 550 of them in about 14 seconds (30 Dec 2026), so they can run after every edit.
// A file belongs here by what it uses, not by a list: one test that takes `page`
// or `request` keeps the whole file for `npm run test:e2e`, which runs these too.
const dir = path.join(import.meta.dirname, 'e2e');
const NEEDS_APP = /\{[^{}]*\b(page|browser|context|request|baseURL)\b[^{}]*\}\s*(,\s*\w+\s*)?\)\s*=>/;
const quick = fs.readdirSync(dir).filter(f => f.endsWith('.spec.ts') && !NEEDS_APP.test(fs.readFileSync(path.join(dir, f), 'utf8')));

export default defineConfig({
  testDir: dir,
  testMatch: quick.map(f => `**/${f}`),
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 2 : 3,
  reporter: process.env.CI ? 'list' : 'dot',
});
