import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chatRuntime, readKnowledgeFile } from '../server/services/agentRuntime';

// What a chat turn really sends to the model, read by a stand-in for the model on
// this computer. The rest of the suite replaces the whole library with a script,
// so it could not see a shell being offered to the organisations' chat.

const SERVICES = path.join(import.meta.dirname, '../server');
const sources = (fs.readdirSync(SERVICES, { recursive: true }) as string[]).filter(f => f.endsWith('.ts'))
  .map(f => ({ f, s: fs.readFileSync(path.join(SERVICES, f), 'utf8') }));

async function standIn() {
  const seen: Array<{ url: string; body: any; raw: string }> = [];
  const server = http.createServer((q, r) => {
    let raw = '';
    q.on('data', d => { raw += d; }).on('end', () => {
      let body: any = {}; try { body = JSON.parse(raw); } catch { /* not ours to judge */ }
      seen.push({ url: q.url ?? '', body, raw });
      if (!body.stream) { r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"input_tokens":1}'); return; }
      r.writeHead(200, { 'content-type': 'text/event-stream' });
      const send = (type: string, rest: object) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...rest })}\n\n`);
      send('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } });
      send('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
      send('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'Olá' } });
      send('content_block_stop', { index: 0 });
      send('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } });
      send('message_stop', {});
      r.end();
    });
  });
  await new Promise<void>(ok => server.listen(0, '127.0.0.1', ok));
  return { seen, server, url: `http://127.0.0.1:${(server.address() as any).port}` };
}

test('a turn offers our tools and WebFetch, no shell and no files, and sends one request', async () => {
  const { query, createSdkMcpServer } = await import('@anthropic-ai/claude-agent-sdk');
  const model = await standIn();
  try {
    const runtime = chatRuntime(['WebFetch']);
    // Not a variable of whoever runs the tests: inside Claude Code they stop the library from starting.
    const env = Object.fromEntries(Object.entries(runtime.env).filter(([k]) => !/^(CLAUDECODE|CLAUDE_|ANTHROPIC_)/.test(k) || k === 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC'));
    let said = '';
    for await (const m of query({
      prompt: 'Oi',
      options: {
        model: 'claude-haiku-4-5', systemPrompt: 'Teste', maxTurns: 2, permissionMode: 'bypassPermissions',
        allowedTools: ['WebFetch'], mcpServers: { cbo: createSdkMcpServer({ name: 'cbo', version: '1', tools: [] }) },
        ...runtime, env: { ...env, ANTHROPIC_API_KEY: 'none', ANTHROPIC_BASE_URL: model.url },
      } as any,
    })) if (m.type === 'result') said = (m as any).result;
    expect(said).toBe('Olá');
    const asked = model.seen.filter(r => r.url.startsWith('/v1/messages') && !r.url.includes('count_tokens'));
    expect(asked.flatMap(r => (r.body.tools ?? []).map((t: any) => t.name))).toEqual(['WebFetch']);
    expect(asked).toHaveLength(1);
    // The part that repeats every turn stays cached.
    expect(asked[0].raw).toContain('cache_control');
    expect(model.seen.filter(r => r.url.includes('event_logging'))).toEqual([]);
  } finally { model.server.close(); }
});

test('every chat starts through that one place', () => {
  for (const { f, s } of sources) for (const call of s.split('sdkQuery({').slice(1))
    expect(call.slice(0, call.indexOf('})) {')), f).toContain('...chatRuntime(');
});

test('read_knowledge reads notes of the knowledge base and nothing else', ({}, info) => {
  expect(readKnowledgeFile('_interventions', 'urban-forests.md')?.length).toBeGreaterThan(500);
  expect(readKnowledgeFile('porto-alegre', 'climate-risks')).toBeNull();
  const root = info.outputPath('knowledge');
  fs.mkdirSync(path.join(root, 'runs/other'), { recursive: true });
  fs.writeFileSync(path.join(root, 'note.md'), '---\na: 1\n---\nok');
  fs.writeFileSync(path.join(root, 'runs/other/notes.md'), 'private');
  fs.writeFileSync(path.join(root, '../secret.md'), 'private');
  fs.symlinkSync(path.join(root, '../secret.md'), path.join(root, 'link.md'));
  expect(readKnowledgeFile('.', 'note.md', root)).toBe('ok');
  for (const [folder, file] of [['..', 'secret.md'], ['/', path.join(root, '../secret.md')], ['', 'link.md'], ['runs/other', 'notes.md'], ['./runs', 'other/notes.md'], ['../../../../proc/self', 'environ'], ['..', '.env'], [undefined, undefined]])
    expect(readKnowledgeFile(folder, file, root), `${folder}/${file}`).toBeNull();
});

test('no plain require(): it works here and throws in the published build', () => {
  const broken = sources.filter(({ s }) => /(?<![\w.])require\(/.test(s.replace(/\/\/.*$/gm, '')) && !/const require = createRequire/.test(s));
  expect(broken.map(b => b.f)).toEqual([]);
  expect(createRequire(import.meta.url)('osmtogeojson')).toBeInstanceOf(Function);
});
