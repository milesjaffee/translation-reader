// Provider-agnostic wrapper around the LLM APIs the server can use.
// The alignment pipeline's provider is picked with ALIGNMENT_PROVIDER in .env:
//   - "gemini" (default): needs GEMINI_API_KEY; model from GEMINI_MODEL.
//   - "openai": needs OPENAI_API_KEY; model from OPENAI_MODEL.

import { ApiError as GeminiApiError, Content, GoogleGenAI } from '@google/genai';
import OpenAI from 'openai';

export type LlmProvider = 'gemini' | 'openai';

export const LLM_PROVIDER_NAMES: Record<LlmProvider, string> = { gemini: 'Gemini', openai: 'OpenAI' };

export interface LlmMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface LlmRequest {
  system: string;
  messages: LlmMessage[];
  /** JSON Schema for structured output; omit for plain text. */
  schema?: Record<string, unknown>;
}

export interface LlmClient {
  provider: LlmProvider;
  /** Returns the model's raw text reply (a JSON string when `schema` is set). */
  generate(request: LlmRequest): Promise<string>;
}

/** Upstream LLM API failure (maps to HTTP 502). */
export class LlmApiError extends Error {
  constructor(readonly provider: LlmProvider, message: string) {
    super(message);
  }
}

export function getAlignmentProvider(): LlmProvider {
  const provider = process.env['ALIGNMENT_PROVIDER'] || 'gemini';
  if (provider !== 'gemini' && provider !== 'openai') {
    throw new Error(`Unknown ALIGNMENT_PROVIDER "${provider}". Use "gemini" or "openai".`);
  }
  return provider;
}

const clients: Partial<Record<LlmProvider, LlmClient>> = {};

/** Load an LLM client (lazily, so a missing key only fails on first use). */
export function getClient(provider: LlmProvider = getAlignmentProvider()): LlmClient {
  return (clients[provider] ??= provider === 'openai' ? createOpenAiClient() : createGeminiClient());
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set. Add it to .env (see .env.example).`);
  }
  return value;
}

// =======================================================================
// GEMINI.
// =======================================================================

function createGeminiClient(): LlmClient {
  const ai = new GoogleGenAI({
    apiKey: requireEnv('GEMINI_API_KEY'),
    // The free tier regularly returns 429/503 under load; back off and retry
    // (408, 429 and 5xx by default) instead of failing the whole pipeline.
    // `timeout` (ms) bounds each attempt, so an overloaded model can't hang a request forever.
    httpOptions: { timeout: 90_000, retryOptions: { attempts: 4, initialDelay: 2, maxDelay: 30 } },
  });
  const model = process.env['GEMINI_MODEL'] || 'gemini-3.5-flash';

  return {
    provider: 'gemini',
    async generate({ system, messages, schema }) {
      const contents: Content[] = messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.text }] }));
      try {
        const response = await ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: system,
            ...(schema && { responseMimeType: 'application/json', responseJsonSchema: schema }),
          },
        });
        return response.text ?? '';
      } catch (e) {
        throw e instanceof GeminiApiError ? new LlmApiError('gemini', e.message) : e;
      }
    },
  };
}

// =======================================================================
// OPENAI.
// =======================================================================

function createOpenAiClient(): LlmClient {
  // The SDK retries 408/409/429/5xx with backoff; `timeout` (ms) bounds each attempt.
  const openai = new OpenAI({ apiKey: requireEnv('OPENAI_API_KEY'), timeout: 90_000, maxRetries: 3 });
  const model = process.env['OPENAI_MODEL'] || 'gpt-5-mini';

  return {
    provider: 'openai',
    async generate({ system, messages, schema }) {
      try {
        const response = await openai.responses.create({
          model,
          instructions: system,
          input: messages.map((m) => ({ role: m.role, content: m.text })),
          ...(schema && { text: { format: { type: 'json_schema', name: 'response', schema: strictSchema(schema), strict: true } } }),
        });
        return response.output_text;
      } catch (e) {
        throw e instanceof OpenAI.APIError ? new LlmApiError('openai', e.message) : e;
      }
    },
  };
}

/** OpenAI strict mode requires `additionalProperties: false` on every object. */
function strictSchema(schema: unknown): any {
  if (Array.isArray(schema)) {
    return schema.map(strictSchema);
  }
  if (!schema || typeof schema !== 'object') {
    return schema;
  }
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema)) {
    out[key] = strictSchema(value);
  }
  if (out['type'] === 'object') {
    out['additionalProperties'] = false;
  }
  return out;
}
