// ============================================================================
// STRUCTURED MODEL CALLS — Anthropic first, because that is the key we have
// ============================================================================
// The platform talks to organisations with Anthropic (the CBO agent runs on
// Claude Sonnet through the Agent SDK). Every *structured* call — the W2
// família ranking, and then the W3 advisor and the synergy report — went
// through the OpenAI client instead, because that is where
// createStructuredResponse happened to live.
//
// Nobody chose that. It is a pattern the first analytical feature set and the
// next two inherited without anyone asking.
//
// ⚠️ It is NOT broken in production, and an earlier version of this comment
// claimed it was. The deployment sets AI_INTEGRATIONS_OPENAI_BASE_URL to
// Replit's own gateway (http://localhost:1106/modelfarm/openai) with a dummy
// key, so the OpenAI path resolves there and works. The reading passes were
// never falling back.
//
// So this is a deliberate choice, not a fix: the platform talks to
// organisations with Anthropic, and the analysis of what they said should run
// on the same provider — one bill, one set of model behaviours, and no
// dependency on a host-specific gateway for the features that decide what an
// organisation is shown.
//
// One entry point. Anthropic when its key is present, the OpenAI-compatible
// path when it is not — which still covers the gateway. Callers pass a Zod
// schema and get a validated object either way, and CBO_STRUCTURED_PROVIDER
// forces one if the choice ever needs revisiting per environment.
//
// Implemented against the REST API with fetch rather than adding a second
// Anthropic dependency beside the Agent SDK — it is one POST, and a structured
// call has no use for the SDK's session machinery.
// ============================================================================

import { z } from 'zod';
import { createStructuredResponse, zodToJsonSchema, type ContentPart, type Message } from './openaiClient';

export type { ContentPart, Message };

export interface StructuredParams {
  input: Message[];
  config?: { model?: string; maxCompletionTokens?: number; reasoningEffort?: string };
  /** Told what the provider counted, when it says (Anthropic): for measuring a pass, never for deciding. */
  onUsage?: (u: { input: number; cacheWrite: number; cacheRead: number; output: number; truncated: boolean }) => void;
  /**
   * Lets the model search the web before it answers, at most this many times
   * (US$ 10 per thousand, beside the tokens). Anthropic only.
   * ⚠️ Whatever is in `input` can end up in a search: never a name or a
   * sentence of somebody's. docs/opportunities.md.
   */
  webSearch?: { maxUses: number; city: string; region: string; country: string };
}

/** Which provider a structured call will actually use, for logging and skips. */
export function structuredProvider(): 'anthropic' | 'openai' | null {
  const hasAnthropic = !!process.env.ANTHROPIC_API_KEY;
  const hasOpenAi = !!(process.env.OPENAI_API_KEY || process.env.AI_INTEGRATIONS_OPENAI_API_KEY);
  const forced = process.env.CBO_STRUCTURED_PROVIDER;
  if (forced === 'openai' && hasOpenAi) return 'openai';
  if (forced === 'anthropic' && hasAnthropic) return 'anthropic';
  if (hasAnthropic) return 'anthropic';
  if (hasOpenAi) return 'openai';
  return null;
}

const ANTHROPIC_MODEL = process.env.CBO_STRUCTURED_MODEL || 'claude-sonnet-5-6';
const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
/** Models that refused a forced tool call in this process. */
const UNFORCEABLE = new Set<string>();

/**
 * Opus and Sonnet 5.5 / 5.6: always think, refuse a forced tool call, take
 * `effort`, and may decline a request (stop_reason "refusal"). Known here, so
 * the first call of a process does not pay for a 400. Any other model keeps
 * the behaviour it was measured with.
 */
export const thinksAlways = (model: string) => /^claude-(opus|sonnet)-5-[56]\b/.test(model);
const EFFORTS = new Set(['low', 'medium', 'high', 'xhigh', 'max']);

/** OpenAI content parts → Anthropic's shape. */
function toAnthropicContent(content: string | ContentPart[]): unknown {
  if (typeof content === 'string') return content;
  return content.map(part => {
    if (part.type === 'input_text') return { type: 'text', text: part.text, ...(part.cache ? { cache_control: { type: 'ephemeral' } } : {}) };
    // data:image/jpeg;base64,XXXX — Anthropic wants the media type and the
    // payload separately rather than as one URL.
    const m = /^data:([^;]+);base64,(.*)$/.exec(part.image_url);
    if (!m) return { type: 'text', text: '[imagem não pôde ser lida]' };
    return { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } };
  });
}

/**
 * A validated object from the model.
 *
 * Anthropic has no JSON-schema response format, so the schema is expressed as a
 * single tool the model is forced to call — which is the supported way to get a
 * shape out of it, and gives the same guarantee: either the object parses
 * against the Zod schema or this throws and the caller falls back.
 */
export async function createStructured<T>(
  params: StructuredParams,
  schema: z.ZodSchema<T>,
  schemaName = 'response',
): Promise<T> {
  const provider = structuredProvider();
  if (provider === 'openai') {
    if (params.webSearch) throw new Error('web search needs the Anthropic provider');
    // A pass names the Claude model it was measured on; the other provider has its own default.
    const { model, ...config } = params.config ?? {};
    return createStructuredResponse({ ...params, config: model?.startsWith('claude') ? config : params.config } as any, schema, schemaName);
  }
  if (provider !== 'anthropic') throw new Error('no model provider configured');

  const system = params.input.filter(m => m.role === 'system' || m.role === 'developer')
    .map(m => (typeof m.content === 'string' ? m.content : ''))
    .filter(Boolean)
    .join('\n\n');
  const messages: Array<{ role: string; content: unknown }> = params.input
    .filter(m => m.role === 'user' || m.role === 'assistant')
    .map(m => ({ role: m.role, content: toAnthropicContent(m.content) }));

  // ⚠️ ONE retry on a transient provider failure (429, 5xx, 529 overloaded). A
  // one-shot pass that meets a 500 loses everything it was for — measured live
  // on 2026-09-21, one document reading in eight: no notes, no measure, no
  // study proposal, and a card that contradicted the visit report again. The
  // caller's budget (passBudget) still bounds the total; this only stops a
  // blip from costing the whole pass.
  // ⚠️ Some models refuse a FORCED tool call ("tool_choice: type tool … not
  // supported for this model" — claude-opus-5-5, 2026-10-14). Then the tool is
  // offered, not forced, and the system prompt says it must be used; a reply
  // without the tool still fails below exactly as before.
  const model = params.config?.model?.startsWith('claude') ? params.config.model : ANTHROPIC_MODEL;
  // Learned once per process: after the first refusal, a model is asked the
  // way it accepts, instead of paying a 400 round trip on every call.
  let forced = !thinksAlways(model) && !UNFORCEABLE.has(model);
  const effort = params.config?.reasoningEffort;
  const post = () => fetch(ANTHROPIC_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY!,
      'anthropic-version': '2023-06-01',
      // A declined request is answered by the model the provider names for it, instead of losing the pass.
      ...(thinksAlways(model) ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {}),
    },
    body: JSON.stringify({
      model,
      ...(thinksAlways(model) ? { fallbacks: 'default', ...(effort && EFFORTS.has(effort) ? { output_config: { effort } } : {}) } : {}),
      max_tokens: params.config?.maxCompletionTokens ?? 4096,
      ...(system || !forced || params.webSearch ? { system: [system, forced && !params.webSearch ? '' : `Responda SEMPRE chamando a ferramenta \`${schemaName}\` — nunca em texto livre.`].filter(Boolean).join('\n\n') } : {}),
      messages,
      tools: [{
        name: schemaName,
        description: 'Devolve o resultado neste formato exato.',
        input_schema: zodToJsonSchema(schema) as Record<string, unknown>,
      }, ...(params.webSearch ? [{
        type: 'web_search_20260318', name: 'web_search', max_uses: params.webSearch.maxUses,
        // Asked directly: searches run from code the model writes used up the limit in one go and lost what they had found (31 Dec 2026).
        allowed_callers: ['direct'],
        user_location: { type: 'approximate', city: params.webSearch.city, region: params.webSearch.region, country: params.webSearch.country },
      }] : [])],
      // Forced: a structured call that comes back as prose is a failed call,
      // and letting the model choose invites exactly that.
      tool_choice: forced && !params.webSearch ? { type: 'tool', name: schemaName } : { type: 'auto' },
    }),
  });
  let res = await post();
  if (res.status === 400) {
    const body = await res.clone().text().catch(() => '');
    if (/tool_choice/.test(body) && /not supported/.test(body)) {
      console.warn(`[structured] ${schemaName}: this model will not take a forced tool — offering it instead`);
      forced = false;
      UNFORCEABLE.add(model);
      res = await post();
    }
  }
  if (!res.ok && (res.status === 429 || res.status >= 500)) {
    console.warn(`[structured] ${schemaName}: provider answered ${res.status} — retrying once`);
    await new Promise(r => setTimeout(r, 1500));
    res = await post();
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`anthropic ${res.status}${body ? `: ${body.slice(0, 200)}` : ''}`);
  }
  let json: any = await res.json();
  const count = () => { if (params.onUsage && json.usage) params.onUsage({ input: json.usage.input_tokens ?? 0, cacheWrite: json.usage.cache_creation_input_tokens ?? 0, cacheRead: json.usage.cache_read_input_tokens ?? 0, output: json.usage.output_tokens ?? 0, truncated: json.stop_reason === 'max_tokens' }); };
  count();
  // A long search comes back in parts: what it has so far is sent back as it is, and it goes on.
  for (let turn = 0; json.stop_reason === 'pause_turn' && turn < 6; turn++) {
    messages.push({ role: 'assistant', content: json.content });
    res = await post();
    if (!res.ok) throw new Error(`anthropic ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
    json = await res.json(); count();
  }
  // ⚠️ Cut off at the cap: the tool call is incomplete and whatever parses is a
  // fragment. Said out loud — it read as "nothing survived the guards".
  if (json.stop_reason === 'max_tokens') {
    console.warn(`[structured] ${schemaName}: stopped at max_tokens (${params.config?.maxCompletionTokens ?? 4096}) — the reply is incomplete`);
  }
  if (json.stop_reason === 'refusal' || json.stop_reason === 'schema_enforcement_failed') throw new Error(`anthropic gave no answer: ${json.stop_reason}`);
  const block = (json.content ?? []).find((c: any) => c.type === 'tool_use');
  if (!block) throw new Error('anthropic returned no tool_use block');
  return schema.parse(reviveStringified(block.input));
}

/**
 * ⚠️ A forced tool use sometimes returns an array AS A STRING — `"shortlist":
 * "[{…}]"` — and zod then rejects the whole reply over a value that is one
 * JSON.parse away from correct. Caught live on 2026-09-21: the W3 advisor's
 * entire reading (shortlist, questions, observations) was discarded for an
 * organisation with seven uploaded files, and the only sign was a log line.
 * There is no retry on a one-shot call, so the repair happens here, for every
 * pass: a top-level string that parses to an array or an object becomes it.
 * Anything else is left exactly as it came, and the schema still decides.
 */
export function reviveStringified(input: unknown): unknown {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return input;
  const out: Record<string, unknown> = { ...(input as Record<string, unknown>) };
  for (const [k, v] of Object.entries(out)) {
    if (typeof v !== 'string') continue;
    const t = v.trim();
    // An optional object answered as the word "null": in one follow-up round of
    // three it threw away good questions with it (30 Dec 2026).
    if (t === 'null') { out[k] = null; continue; }
    if (!t.startsWith('[') && !t.startsWith('{')) continue;
    try {
      const parsed = parseLenient(t);
      if (parsed && typeof parsed === 'object') {
        console.warn(`[structured] "${k}" arrived as a string and was revived (${Array.isArray(parsed) ? `${parsed.length} item(s)` : 'object'})`);
        out[k] = parsed;
      }
    } catch {
      // Not JSON as it stands — the schema will reject it. Say what arrived, so
      // the next repair is chosen from the payload rather than from a guess.
      console.warn(`[structured] "${k}" arrived as an unparseable string (${t.length} chars): ${t.slice(0, 160)} … ${t.slice(-80)}`);
    }
  }
  return out;
}

/**
 * JSON.parse, then one repair. Measured on 2026-09-21: 1 advisor call in 5
 * returned `shortlist` as a string whose TEXT carried unescaped quotation marks
 * — the model quoting the organisation's report, `anota que as calhas "despejam
 * direto no piso"` — so the string was not valid JSON either, and the whole
 * reading was lost. The repair: inside a string, a `"` only closes it when what
 * follows (past whitespace) is `,` `}` `]` `:` or the end; any other `"` is
 * text and is escaped, as is a raw line break. If that still does not parse,
 * it throws and the schema rejects the reply exactly as before.
 */
export function parseLenient(text: string): unknown {
  try { return JSON.parse(text); } catch { /* repair below */ }
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (!inString) { if (c === '"') inString = true; out += c; continue; }
    if (c === '\\') { out += c + (text[i + 1] ?? ''); i++; continue; }
    if (c === '\n') { out += '\\n'; continue; }
    if (c === '\r') continue;
    if (c === '\t') { out += '\\t'; continue; }
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && /\s/.test(text[j])) j++;
      const next = text[j];
      // After a `,` or `:` look one token further: JSON continues with a key or
      // a value; prose continues with a word. `como "o barranco", e tem…` was
      // taken as the end of the string (seen live, 2026-09-21) — the next
      // non-space after that comma is "e", not `"` / `{` / `[` / a literal.
      let k = j + 1;
      while (k < text.length && /\s/.test(text[k])) k++;
      const after = text[k];
      const jsonAfterComma = after === '"' || after === '{' || after === '[' || after === '}' || after === ']';
      const jsonAfterColon = jsonAfterComma || (after !== undefined && /[-0-9tfn]/.test(after));
      const closes = next === undefined || next === '}' || next === ']'
        || (next === ',' && jsonAfterComma)
        || (next === ':' && jsonAfterColon);
      if (closes) { inString = false; out += c; }
      else out += '\\"';
      continue;
    }
    out += c;
  }
  return JSON.parse(out);
}
