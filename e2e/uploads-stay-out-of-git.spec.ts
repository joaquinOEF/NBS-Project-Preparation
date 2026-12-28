import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

/**
 * The repo is public and Replit commits whatever is not ignored: every folder
 * the server writes uploads to must be. `edital-` was not, and a call's files
 * ended up in a commit in the workspace.
 */
const ignored = (p: string) => {
  try { execFileSync('git', ['check-ignore', '-q', '--no-index', p]); return true; } catch { return false; }
};

test('every folder that receives uploads is ignored by git', () => {
  const src = fs.readFileSync('server/routes/cohortRoutes.ts', 'utf8');
  const prefixes = [...src.matchAll(/UPLOAD_RUNS_DIR, `([a-z]+-)\$\{/g)].map(m => m[1]);
  expect(new Set(prefixes)).toEqual(new Set(['cbo-', 'rede-', 'edital-']));
  for (const p of [...prefixes, '']) expect(ignored(`knowledge/runs/${p}abc/uploads/file.docx`), p || 'no prefix').toBe(true);
  expect(ignored('knowledge/runs/2026-03-26-porto-alegre-nbs/concept-note.md')).toBe(false);
});
