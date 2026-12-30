import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { readableMapAnswer } from '../client/src/core/lib/map-answer';
import { serverErrorKey } from '../client/src/core/lib/server-errors';

// Every t('a.b.c') the client calls exists in BOTH locale files.
//
// Why a test: a key missing from one file silently falls back to its
// defaultValue — and the defaults are written in whichever language the
// author was thinking in. The pre-portfolio board's defaults are Portuguese,
// the projects list's were English, so a Portuguese coordinator saw "Created
// projects" and an English one saw "Gerado em…". 354 keys were in that state
// on 15 Oct 2026.

const root = process.cwd();
const load = (l: string) => JSON.parse(fs.readFileSync(path.join(root, 'client', 'src', 'locales', `${l}.json`), 'utf8'));
const has = (o: any, k: string) => k.split('.').reduce((a, p) => (a && typeof a === 'object' ? a[p] : undefined), o) !== undefined;

function calls(): Array<{ key: string; file: string }> {
  const out: Array<{ key: string; file: string }> = [];
  const walk = (d: string) => {
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (/\.(tsx?|jsx?)$/.test(f)) {
        const s = fs.readFileSync(p, 'utf8');
        for (const m of Array.from(s.matchAll(/\bt\(\s*['"]([a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)+)['"]/g))) out.push({ key: m[1], file: path.relative(root, p) });
      }
    }
  };
  walk(path.join(root, 'client', 'src'));
  return out;
}

test.describe('i18n — every key in both languages', () => {
  for (const lang of ['pt', 'en'] as const) {
    test(`no t() key is missing from ${lang}.json`, () => {
      const dict = load(lang);
      const missing = Array.from(new Set(calls().filter(c => !has(dict, c.key)).map(c => `${c.key}  (${c.file})`)));
      expect(missing, `${missing.length} key(s) missing from ${lang}.json:\n${missing.join('\n')}`).toEqual([]);
    });
  }

  test('a key is either a string or a group, never both', () => {
    // om.riskLevel was both a label ("Risk Level") and the parent of LOW/MEDIUM/HIGH,
    // so the levels rendered as raw keys.
    for (const lang of ['pt', 'en']) {
      const dict = load(lang);
      const strings = new Set<string>();
      const walk = (o: any, p: string) => { for (const [k, v] of Object.entries(o)) { const key = p ? `${p}.${k}` : k; if (typeof v === 'string') strings.add(key); else walk(v, key); } };
      walk(dict, '');
      const clash = calls().filter(c => c.key.split('.').some((_, i, a) => i < a.length - 1 && strings.has(a.slice(0, i + 1).join('.'))));
      expect(clash.map(c => c.key), lang).toEqual([]);
    }
  });

  // Found on screen on 30 Dec 2026, all of them past the key check above:
  // "Não foi possível abrir ${workshop.name}", "This can\\'t be undone", "Convidar
  // CBO", "Inbox da coordenação", "organisation" beside "organization".
  const flat = (o: any, p = ''): Array<[string, string]> => Object.entries(o).flatMap(([k, v]) => typeof v === 'string' ? [[p + k, v] as [string, string]] : flat(v, `${p}${k}.`));
  const NOT_FOR_PEOPLE: Record<string, RegExp> = {
    pt: /\$\{|\\'|\bCBOs?\b|\bOBCs?\b|\bcoortes?\b|\bcohort\b(?!\}\})|\binbox\b|\bsnapshot\b|\bNBS\b(?! Project Builder)/i,
    en: /\$\{|\\'|\bCBOs?\b|organization|neighborhood/i,
  };
  for (const lang of ['pt', 'en'] as const) {
    test(`${lang}.json has no code, no internal words and one spelling`, () => {
      expect(flat(load(lang)).filter(([, v]) => NOT_FOR_PEOPLE[lang].test(v)).map(([k, v]) => `${k}: ${v}`)).toEqual([]);
    });
  }

  test('both languages fill the same blanks', () => {
    const blanks = (v: string) => Array.from(new Set(Array.from(v.matchAll(/\{\{\s*([\w.]+)/g)).map(m => m[1]))).sort().join(',');
    const en = new Map(flat(load('en')));
    expect(flat(load('pt')).filter(([k, v]) => en.has(k) && blanks(en.get(k)!) !== blanks(v)).map(([k]) => k)).toEqual([]);
  });

  test('a saved map answer reads as a sentence, not as data', () => {
    const raw = 'Map selection (composite mode):\n- [zone] Bairro Exemplo: FLOOD_HEAT risk, intervention: cooling network, area: 1.9 km², pop: 14,972, at (-30.0198, -51.2115)\n- [custom] Área desenhada (5 vertices) (drawn area) at (-30.01, -51.2) · 120 m²\nTotal: 2 assets, 0 sampled points';
    expect(readableMapAnswer(raw, 'pt')).toBe('No mapa: Bairro Exemplo · Área desenhada');
    expect(readableMapAnswer(raw, 'en')).toBe('On the map: Bairro Exemplo · Drawn area');
    expect(readableMapAnswer('Moramos perto do arroio', 'pt')).toBeNull();
  });

  test('a refusal of the server reaches people as a sentence in both languages', () => {
    for (const raw of ['only an admin can create cohorts', 'member has no linked session yet', 'HTTP 500', undefined]) {
      for (const lang of ['pt', 'en'] as const) expect(has(load(lang), serverErrorKey(raw)), `${lang}: ${raw}`).toBe(true);
    }
    expect(serverErrorKey('only an admin can create cohorts')).toBe('serverErrors.adminOnly');
  });
});
