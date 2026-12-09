import { GenerateContentParameters, GenerateContentResponse, GoogleGenAI, ThinkingLevel } from '@google/genai';

let cachedAi: GoogleGenAI | null = null;
let cachedTtsAi: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

let cachedDecisionsAi: GoogleGenAI | null = null;

export function getTtsGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedTtsAi) {
    cachedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsAi;
}

export function getDecisionsGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedDecisionsAi) {
    cachedDecisionsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedDecisionsAi;
}

export function isQuotaExceededError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  return status === 429 || msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('quota');
}

export function isServiceUnavailableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  return status === 503 || msg.includes('503') || msg.includes('UNAVAILABLE') || msg.toLowerCase().includes('high demand');
}

function unwrapNestedErrorMessage(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message && typeof parsed.error.message === 'string') {
      return parsed.error.message;
    }
  } catch {
    // Raw text is not pure JSON
  }
  return raw;
}

export function extractFriendlyGeminiError(err: unknown, fallback: string): { statusCode: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err || fallback);
  const cleanMsg = unwrapNestedErrorMessage(raw);

  if (isQuotaExceededError(err)) {
    const retryMatch = cleanMsg.match(/retry in ([0-9hms.]+)/i);
    const retryHint = retryMatch ? ` Retry window: ${retryMatch[1]}.` : '';
    return {
      statusCode: 429,
      message:
        `The Free Tier daily request quota for the Gemini model was exceeded.${retryHint} ` +
        `Please wait until the quota resets or add a billing-enabled API key in the Settings > Secrets panel.`,
    };
  }

  if (isServiceUnavailableError(err)) {
    return {
      statusCode: 503,
      message:
        'The Gemini service is temporarily experiencing high demand. Please wait a few seconds and try your request again.',
    };
  }

  if (cleanMsg.includes('PERMISSION_DENIED') || cleanMsg.includes('API_KEY_INVALID') || cleanMsg.includes('403')) {
    return {
      statusCode: 403,
      message: 'The Gemini API key could not be authorized. Please verify your key in the Settings > Secrets panel.',
    };
  }

  return {
    statusCode: 500,
    message: cleanMsg.length > 320 ? `${cleanMsg.slice(0, 317)}...` : cleanMsg,
  };
}

const HYDROGEN_COOLDOWN_MS = 10 * 60 * 1000;
const HYDROGEN_BUSY_COOLDOWN_MS = 90 * 1000;
let hydrogenQuotaCooldownUntil = 0;
let hydrogenBusyCooldownUntil = 0;

export function logGeminiFailure(context: string, err: unknown): void {
  if (isQuotaExceededError(err)) {
    console.warn(`${context}: Gemini Free Tier quota limit reached (HTTP 429).`);
    return;
  }
  if (isServiceUnavailableError(err)) {
    console.warn(`${context}: Gemini service temporarily busy (HTTP 503).`);
    return;
  }
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`${context} error:`, msg);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callWithTransientRetry(
  params: GenerateContentParameters
): Promise<GenerateContentResponse> {
  const ai = getGeminiClient();
  try {
    return await ai.models.generateContent(params);
  } catch (err) {
    if (isServiceUnavailableError(err)) {
      await sleep(1200);
      return await ai.models.generateContent(params);
    }
    throw err;
  }
}

function buildFlashLiteParams(params: GenerateContentParameters): GenerateContentParameters {
  const fallbackConfig = params.config ? { ...params.config } : undefined;
  if (fallbackConfig && 'thinkingConfig' in fallbackConfig) {
    fallbackConfig.thinkingConfig = {
      thinkingLevel:
        'responseSchema' in fallbackConfig ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL,
    };
  }
  return {
    ...params,
    model: 'gemini-3.1-flash-lite',
    config: fallbackConfig,
  };
}

export async function generateContentWithFallback(
  params: GenerateContentParameters
): Promise<GenerateContentResponse> {
  if (
    params.model === 'gemini-4-hydrogen' &&
    (Date.now() < hydrogenQuotaCooldownUntil || Date.now() < hydrogenBusyCooldownUntil)
  ) {
    return await callWithTransientRetry(buildFlashLiteParams(params));
  }

  try {
    return await callWithTransientRetry(params);
  } catch (err) {
    if (params.model === 'gemini-4-hydrogen') {
      if (isQuotaExceededError(err)) {
        hydrogenQuotaCooldownUntil = Date.now() + HYDROGEN_COOLDOWN_MS;
        return await callWithTransientRetry(buildFlashLiteParams(params));
      }
      if (isServiceUnavailableError(err)) {
        hydrogenBusyCooldownUntil = Date.now() + HYDROGEN_BUSY_COOLDOWN_MS;
        return await callWithTransientRetry(buildFlashLiteParams(params));
      }
    }
    throw err;
  }
}
