import OpenAI from "openai";
import { z } from "zod";

// LAZY client (audit DS-12/DS-3): the eager `new OpenAI(...)` at module load
// threw on a missing key at BOOT — through the uploadRoutes → fileExtract
// import chain it crashed the whole workshop server even with the legacy
// surface disabled. Constructing on first use keeps every call site working
// unchanged while removing the boot-time env requirement; a missing key now
// fails only the specific request that actually needs OpenAI.
let _openai: OpenAI | null = null;
function getOpenAI(): OpenAI {
  if (!_openai) {
    _openai = new OpenAI({
      apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
      baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
    });
  }
  return _openai;
}
export const openai: OpenAI = new Proxy({} as OpenAI, {
  get(_t, prop) {
    // The tests' placeholder key: refused here, in no time, and not by asking OpenAI 79 times a run.
    if (process.env.AI_INTEGRATIONS_OPENAI_API_KEY === 'e2e-dummy') throw new Error('401: no model in the tests');
    const client = getOpenAI() as any;
    const v = client[prop];
    return typeof v === 'function' ? v.bind(client) : v;
  },
});

export type ReasoningEffort = "none" | "low" | "medium" | "high" | "xhigh";

export interface ResponsesConfig {
  model?: string;
  reasoningEffort?: ReasoningEffort;
  maxCompletionTokens?: number;
  temperature?: number;
}

const DEFAULT_CONFIG: ResponsesConfig = {
  model: "gpt-5.2",
  reasoningEffort: "medium",
  maxCompletionTokens: 8192,
};

/**
 * A content part, for messages that carry more than text.
 *
 * Added for the E2 família ranking, which has to reason over the photos an org
 * sent of its own site — the whole point of asking for them. Everything that
 * predates this passes a plain string, which stays valid: `content` is a union,
 * and the call sites below normalize it.
 */
export type ContentPart =
  /** `cache`: Anthropic only — this block and everything before it is reused by the next call that starts the same way. */
  | { type: "input_text"; text: string; cache?: boolean }
  | { type: "input_image"; image_url: string; detail?: "low" | "high" | "auto" };

export interface Message {
  role: "user" | "assistant" | "system" | "developer";
  content: string | ContentPart[];
}

/**
 * The Responses API accepts a bare string or an array of parts, but only on
 * `user` messages — a system/developer message with parts is rejected. Callers
 * shouldn't have to know that, so collapse parts to text for those roles.
 */
/** Text-only rendering, for the Chat Completions surface (no image support
 *  here, and every caller of it passes strings anyway). */
function flattenToText(m: Message): string {
  if (typeof m.content === "string") return m.content;
  return m.content.map(p => (p.type === "input_text" ? p.text : "[image]")).join("\n");
}

function normalizeContent(m: Message): string | ContentPart[] {
  if (typeof m.content === "string") return m.content;
  if (m.role === "user" || m.role === "assistant") return m.content;
  return m.content
    .map(p => (p.type === "input_text" ? p.text : ""))
    .filter(Boolean)
    .join("\n");
}

export interface ResponsesCreateParams {
  input: Message[];
  config?: ResponsesConfig;
  stream?: boolean;
}

export interface StreamingEvent {
  type: string;
  delta?: string;
  content?: string;
  sequence_number?: number;
  [key: string]: unknown;
}

export async function createResponse(params: ResponsesCreateParams): Promise<string> {
  const { input, config = {} } = params;
  const mergedConfig = { ...DEFAULT_CONFIG, ...config };

  const response = await openai.responses.create({
    model: mergedConfig.model!,
    input: input.map(m => ({ role: m.role, content: normalizeContent(m) })) as any,
    max_output_tokens: mergedConfig.maxCompletionTokens,
    reasoning: { effort: mergedConfig.reasoningEffort as any },
  });

  const output = response.output || [];
  const textContent = output
    .filter((item: any) => item.type === "message")
    .flatMap((item: any) => item.content || [])
    .filter((part: any) => part.type === "output_text")
    .map((part: any) => part.text)
    .join("");

  return textContent;
}

export async function* streamResponse(params: ResponsesCreateParams): AsyncGenerator<StreamingEvent> {
  const { input, config = {} } = params;
  const mergedConfig = { ...DEFAULT_CONFIG, ...config };

  const stream = await openai.responses.create({
    model: mergedConfig.model!,
    input: input.map(m => ({ role: m.role, content: normalizeContent(m) })) as any,
    max_output_tokens: mergedConfig.maxCompletionTokens,
    reasoning: { effort: mergedConfig.reasoningEffort as any },
    stream: true,
  });

  for await (const event of stream as any) {
    if (event.type === "response.output_text.delta") {
      yield {
        type: "text_delta",
        delta: event.delta || "",
        sequence_number: event.sequence_number,
      };
    } else if (event.type === "response.completed") {
      yield {
        type: "completed",
        content: extractTextFromResponse(event.response),
      };
    } else if (event.type === "response.failed") {
      yield {
        type: "error",
        error: event.error || "Response generation failed",
      };
    } else if (event.type === "response.created") {
      yield { type: "created" };
    }
  }
}

function extractTextFromResponse(response: any): string {
  if (!response || !response.output) return "";
  
  return response.output
    .filter((item: any) => item.type === "message")
    .flatMap((item: any) => item.content || [])
    .filter((part: any) => part.type === "output_text")
    .map((part: any) => part.text)
    .join("");
}

export async function createStructuredResponse<T>(
  params: ResponsesCreateParams,
  schema: z.ZodSchema<T>,
  schemaName: string = "response"
): Promise<T> {
  const { input, config = {} } = params;
  const mergedConfig = { ...DEFAULT_CONFIG, ...config };

  const systemMessage: Message = {
    role: "system",
    content: `You must respond with valid JSON that matches this schema. Do not include any text outside the JSON object.`,
  };

  const jsonSchemaInstruction: Message = {
    role: "developer",
    content: `Output must be valid JSON matching this structure: ${JSON.stringify(zodToJsonSchema(schema))}`,
  };

  const jsonSchema = zodToJsonSchema(schema) as { [key: string]: unknown };

  const response = await openai.responses.create({
    model: mergedConfig.model!,
    input: [systemMessage, jsonSchemaInstruction, ...input].map(m => ({
      role: m.role,
      content: normalizeContent(m),
    })) as any,
    max_output_tokens: mergedConfig.maxCompletionTokens,
    reasoning: { effort: mergedConfig.reasoningEffort as any },
    text: {
      format: {
        type: "json_schema",
        name: schemaName,
        schema: jsonSchema,
        strict: true,
      },
    },
  });

  const textContent = extractTextFromResponse(response);
  
  try {
    const parsed = JSON.parse(textContent);
    return schema.parse(parsed);
  } catch (error) {
    console.error("Failed to parse structured response:", textContent);
    throw new Error(`Invalid structured response: ${error}`);
  }
}

/**
 * Exported for the Anthropic path (server/services/structuredModel.ts), which
 * needs the same shape. Two converters drifting is how the two providers end up
 * being sent subtly different schemas and only one of them failing — the
 * hardest kind of bug to see.
 */
export function zodToJsonSchema(schema: z.ZodSchema<any>): Record<string, unknown> {
  const typeName = (schema._def as any)?.typeName as string | undefined;
  
  if (typeName === "ZodObject") {
    const shape = (schema as z.ZodObject<any>).shape;
    const properties: Record<string, object> = {};
    const required: string[] = [];
    
    for (const [key, value] of Object.entries(shape)) {
      properties[key] = zodToJsonSchema(value as z.ZodSchema<any>);
      if (!(value as any).isOptional?.()) {
        required.push(key);
      }
    }
    
    return {
      type: "object",
      properties,
      required,
      additionalProperties: false,
    };
  }
  
  if (typeName === "ZodArray") {
    return {
      type: "array",
      items: zodToJsonSchema((schema as z.ZodArray<any>).element),
    };
  }
  
  if (typeName === "ZodString") {
    return { type: "string" };
  }
  
  if (typeName === "ZodNumber") {
    return { type: "number" };
  }
  
  if (typeName === "ZodBoolean") {
    return { type: "boolean" };
  }
  
  if (typeName === "ZodEnum") {
    return {
      type: "string",
      enum: (schema as z.ZodEnum<any>)._def.values,
    };
  }
  
  if (typeName === "ZodOptional") {
    return zodToJsonSchema((schema as z.ZodOptional<any>).unwrap());
  }
  
  if (typeName === "ZodNullable") {
    const inner = zodToJsonSchema((schema as z.ZodNullable<any>).unwrap());
    return { ...inner, nullable: true };
  }
  
  if (typeName === "ZodDefault") {
    return zodToJsonSchema((schema as z.ZodDefault<any>)._def.innerType);
  }
  
  return { type: "string" };
}

export async function createChatCompletion(
  messages: Message[],
  config?: Partial<ResponsesConfig>
): Promise<string> {
  const mergedConfig = { ...DEFAULT_CONFIG, ...config };
  
  const response = await openai.chat.completions.create({
    model: mergedConfig.model!,
    messages: messages.map(m => ({ role: m.role as any, content: flattenToText(m) })),
    max_completion_tokens: mergedConfig.maxCompletionTokens,
    response_format: { type: "json_object" },
  });

  return response.choices[0]?.message?.content || "";
}

export async function* streamChatCompletion(
  messages: Message[],
  config?: Partial<ResponsesConfig>
): AsyncGenerator<StreamingEvent> {
  const mergedConfig = { ...DEFAULT_CONFIG, ...config };
  
  const stream = await openai.chat.completions.create({
    model: mergedConfig.model!,
    messages: messages.map(m => ({ role: m.role as any, content: flattenToText(m) })),
    max_completion_tokens: mergedConfig.maxCompletionTokens,
    stream: true,
  });

  let fullContent = "";
  
  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta?.content || "";
    if (delta) {
      fullContent += delta;
      yield {
        type: "text_delta",
        delta,
      };
    }
    
    if (chunk.choices[0]?.finish_reason === "stop") {
      yield {
        type: "completed",
        content: fullContent,
      };
    }
  }
}

export { openai as openaiClient };
