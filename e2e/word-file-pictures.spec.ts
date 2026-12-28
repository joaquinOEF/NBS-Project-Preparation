import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { dropInlineImages } from '../server/services/fileExtract';
import { asCallFile } from '../server/services/callFileReader';

test('a picture inside a Word file is not sent to a model as text, also from a file stored before', () => {
  const text = `# Projeto\n\nAntes. ![logo](data:image/png;base64,${'iVBORw0KGgo'.repeat(2000)}) Depois.\n\n[um link](https://exemplo.org) e ![mapa](https://exemplo.org/mapa.png)`;
  const clean = '# Projeto\n\nAntes.  Depois.\n\n[um link](https://exemplo.org) e ![mapa](https://exemplo.org/mapa.png)';
  expect(dropInlineImages(text)).toBe(clean);
  expect(asCallFile('f', 'a.docx', text).text).not.toContain('base64');
});

test('no code calls a model the provider has switched off', () => {
  const off = /claude-(sonnet-4-20250514|opus-4-20250514|3-[a-z0-9-]+|2[.\d]*)\b/;
  const bad: string[] = [];
  const walk = (d: string) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.ts$/.test(f) && off.test(fs.readFileSync(p, 'utf8'))) bad.push(p); } };
  walk('server'); walk('shared');
  expect(bad).toEqual([]);
});
