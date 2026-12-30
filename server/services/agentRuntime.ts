import path from 'path';
import fs from 'fs';
import os from 'os';

// How the server starts the Claude Agent SDK, for every chat that uses it.
//
// The SDK is a coding assistant packaged as a library. Left at its defaults it
// brings that assistant along: a shell, file reading and writing, sub-agents,
// and calls home when it starts. With `bypassPermissions` nobody is asked before
// one of those tools runs, and `allowedTools` does not remove any of them. The
// organisations' chat reads files strangers wrote, so none of that may be there.
//
// This was fixed once with a list in cboAgent.ts (2026-07-16) and lost in a large
// change two weeks later, unnoticed until 2026-12-30. It now lives here, and
// e2e/agent-runtime.spec.ts reads what really leaves for the model.

/** Settings that go last in the options of every `query()`. `builtins`: the SDK's own tools this chat needs. */
export function chatRuntime(builtins: string[] = [], effort?: string) {
  return {
    // The base set, not a filter: a tool that is not named does not exist.
    tools: builtins,
    // No transcript of the conversation on the server's disk. Every turn starts
    // fresh from the database, so nothing reads it.
    persistSession: false,
    // Away from the code: in a git checkout the SDK sends the names of the files
    // that changed most to a model, once per turn, for a tip we never show.
    cwd: os.tmpdir(),
    env: {
      ...process.env,
      // Update checks, statistics and feature flags: 2.5 of the 3.5 seconds before
      // the first request to the model.
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      DISABLE_TELEMETRY: '1',
      DISABLE_ERROR_REPORTING: '1',
      // Three "Warmup" requests per turn, for sub-agents we do not have. The SDK
      // skips them when caching is off for ITS default Sonnet and Haiku, dated ids
      // that no chat of ours uses. Ours keep their cache (the spec checks it).
      DISABLE_PROMPT_CACHING_SONNET: '1',
      DISABLE_PROMPT_CACHING_HAIKU: '1',
      // This version of the SDK has no option for it.
      ...(effort ? { CLAUDE_CODE_EXTRA_BODY: JSON.stringify({ output_config: { effort } }) } : {}),
    } as Record<string, string | undefined>,
  };
}

const KNOWLEDGE = path.join(process.cwd(), 'knowledge');

/**
 * A file of the knowledge base, for the chat's `read_knowledge`. The folder and
 * the name come from the model, which reads text written by others: anything that
 * is not a note inside `knowledge/` is "not found", and so is `runs/`, which holds
 * other people's sessions. Null when there is no such file.
 */
export function readKnowledgeFile(folder: unknown, file: unknown, root = KNOWLEDGE): string | null {
  try {
    const base = fs.realpathSync(root);
    const wanted = path.resolve(base, String(folder ?? ''), String(file ?? ''));
    if (!/\.md$/i.test(wanted)) return null;
    const real = fs.realpathSync(wanted);
    const inside = path.relative(base, real);
    if (!inside || inside.startsWith('..') || path.isAbsolute(inside) || inside.split(path.sep)[0] === 'runs') return null;
    const body = fs.readFileSync(real, 'utf-8').replace(/^---[\s\S]*?---\s*/, '');
    return body.length > 4000 ? body.slice(0, 4000) + '\n...(truncated)' : body;
  } catch {
    return null;
  }
}
