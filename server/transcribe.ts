import { GoogleGenAI } from '@google/genai';
import type { Request, Response } from 'express';
import type { Repository } from './db.ts';
import type { Dish, Restaurant } from './types.ts';

export const MAX_WAV_BYTES = 5 * 1024 * 1024; // 5 MB decoded audio limit
const PRIMARY_TRANSCRIBE_MODEL = 'gemini-transcribe-1';
const SECONDARY_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
const FALLBACK_MULTIMODAL_MODEL = 'gemini-helium';

const CORE_VOCABULARY = [
  'veg',
  'nonveg',
  'non-veg',
  'jain',
  'eggetarian',
  'peanut',
  'peanuts',
  'shellfish',
  'dairy',
  'gluten',
  'spicy',
  'mild',
  'biryani',
  'dosa',
  'paneer',
  'masala',
  'paratha',
  'tikka',
  'pulao',
  'chaat',
  'rupees',
  'under',
  'less than',
  'cart',
  'checkout',
  'coupon',
  'idli',
  'vada',
  'naan',
  'dal makhani',
  'butter chicken',
  'gulab jamun',
  'rasmalai',
  'hakka noodles',
  'chilli paneer',
  'raita',
  'thali',
  'samosa',
  'tandoori',
  'kulcha',
  'lassi',
  'khichdi',
  'curd rice',
  'sambar',
  'chutney',
  'wallet',
  'payment',
  'image',
  'images',
  'logo',
  'logos',
  'login',
  'OTP',
  'error',
  'broken',
  'stuck',
  'refresh',
  'mic',
  'microphone',
  'refund',
  'razorpay',
  'netbanking',
  'UPI',
  'address',
  'Twiggy',
  'Genie',
];

const STRICT_TRANSCRIPTION_PROMPT =
  'Transcribe the spoken audio accurately into plain text. ' +
  'Automatically detect the language, including English, Hindi, and Hinglish code-switching (write Hindi/Hinglish food ordering terms naturally in Roman script when mixed with English, or standard script as spoken). ' +
  'Remove filler words like um, uh, er and stutters (smart transcription). ' +
  'Preserve exact dish names, numbers, prices in rupees, dietary terms (veg, nonveg, jain, eggetarian), allergens, and Indian city names. ' +
  'Return ONLY the transcribed utterance with no commentary, quotes, labels, or markdown.';

// Dedicated module-scope v1beta client for audio transcription (never created per-request).
let cachedAudioClient: GoogleGenAI | null = null;
let cachedKey = '';

function getAudioAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) return null;
  if (!cachedAudioClient || cachedKey !== apiKey) {
    cachedKey = apiKey;
    cachedAudioClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAudioClient;
}

// Dynamic vocabulary built from our live catalog and cached in memory.
let cachedVocab: string[] | null = null;
let cachedVocabAt = 0;
const VOCAB_CACHE_TTL_MS = 10 * 60 * 1000;

export function buildCustomVocabulary(
  restaurants: Pick<Restaurant, 'city' | 'cuisine'>[],
  dishes: Pick<Dish, 'name'>[],
  maxTerms = 180
): string[] {
  const seen = new Set<string>();
  const terms: string[] = [];

  const add = (raw: string) => {
    const cleaned = raw.trim().replace(/\s+/g, ' ');
    if (cleaned.length < 2 || cleaned.length > 40) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    terms.push(cleaned);
  };

  for (const term of CORE_VOCABULARY) add(term);

  // Cities & cuisines from dataset
  for (const r of restaurants) {
    if (r.city) add(r.city);
    if (r.cuisine) add(r.cuisine);
  }

  // Extract frequent meaningful dish words (length >= 4, skip plain digits/numbers)
  const wordCounts = new Map<string, number>();
  const stopWords = new Set(['with', 'from', 'style', 'bowl', 'plate', 'combo', 'meal', 'special', 'fresh', 'classic', 'house', 'home']);
  for (const d of dishes) {
    const words = d.name.split(/[^A-Za-z0-9-]+/);
    for (const w of words) {
      const lower = w.toLowerCase();
      if (lower.length < 4 || /^\d+$/.test(lower) || stopWords.has(lower)) continue;
      wordCounts.set(w, (wordCounts.get(w) ?? 0) + 1);
    }
  }

  const rankedWords = Array.from(wordCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([word]) => word);

  for (const word of rankedWords) {
    if (terms.length >= maxTerms) break;
    add(word);
  }

  return terms.slice(0, maxTerms);
}

async function getCachedVocabulary(repo: Repository): Promise<string[]> {
  if (cachedVocab && Date.now() - cachedVocabAt < VOCAB_CACHE_TTL_MS) {
    return cachedVocab;
  }
  try {
    const [restaurants, dishes] = await Promise.all([
      repo.listRestaurants(),
      repo.listAllDishes(),
    ]);
    cachedVocab = buildCustomVocabulary(restaurants, dishes);
    cachedVocabAt = Date.now();
    return cachedVocab;
  } catch {
    return buildCustomVocabulary([], []);
  }
}

export type WavValidationResult =
  | { ok: true; base64: string; byteLength: number }
  | { ok: false; status: number; code: string; error: string };

export function validateWavBase64(raw: unknown): WavValidationResult {
  if (typeof raw !== 'string' || !raw.trim()) {
    return {
      ok: false,
      status: 400,
      code: 'AUDIO_REQUIRED',
      error: 'Audio recording is missing. Please try recording again.',
    };
  }

  // Strip optional data URI prefix (e.g., data:audio/wav;base64,...)
  const stripped = raw
    .trim()
    .replace(/^data:audio\/(?:wav|wave|x-wav)(?:;[^,]*)?;base64,/i, '')
    .replace(/\s+/g, '');

  if (!stripped || stripped.length % 4 === 1 || !/^[A-Za-z0-9+/]+={0,2}$/.test(stripped)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_AUDIO_ENCODING',
      error: 'Invalid audio encoding. Expected base64-encoded WAV audio.',
    };
  }

  const buffer = Buffer.from(stripped, 'base64');
  if (buffer.length === 0) {
    return {
      ok: false,
      status: 400,
      code: 'EMPTY_AUDIO',
      error: 'Audio recording is empty. Please speak clearly and try again.',
    };
  }
  if (buffer.length > MAX_WAV_BYTES) {
    return {
      ok: false,
      status: 413,
      code: 'AUDIO_TOO_LARGE',
      error: 'Audio recording exceeds the 5 MB limit. Please record a shorter clip (under 20 seconds).',
    };
  }

  // Verify standard RIFF....WAVE header
  if (
    buffer.length < 44 ||
    buffer.subarray(0, 4).toString('ascii') !== 'RIFF' ||
    buffer.subarray(8, 12).toString('ascii') !== 'WAVE'
  ) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_WAV_FORMAT',
      error: 'Invalid WAV audio header. Please send standard 16 kHz mono WAV audio.',
    };
  }

  return { ok: true, base64: stripped, byteLength: buffer.length };
}

export function extractTranscriptFromInteraction(interaction: unknown): string {
  if (!interaction || typeof interaction !== 'object') return '';
  const obj = interaction as {
    output_text?: unknown;
    steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
  };
  if (typeof obj.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text;
  }
  if (Array.isArray(obj.steps)) {
    const parts: string[] = [];
    for (const step of obj.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const item of step.content) {
          if (item?.type === 'text' && typeof item.text === 'string' && item.text.trim()) {
            parts.push(item.text);
          }
        }
      }
    }
    return parts.join(' ');
  }
  return '';
}

export function cleanTranscriptText(raw: string): string {
  let text = raw.trim();
  // Strip accidental code fences or wrapping quotes
  text = text.replace(/^```(?:\w+)?\s*([\s\S]*?)\s*```$/i, '$1').trim();
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith('“') && text.endsWith('”'))
  ) {
    text = text.slice(1, -1).trim();
  }
  // Remove leading "Transcript:" / "Transcription:" label if a fallback model emits one
  text = text.replace(/^(?:transcript|transcription)\s*:\s*/i, '').trim();
  // Collapse excessive whitespace
  return text.replace(/\s+/g, ' ');
}

function getHttpStatus(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const maybe = err as { status?: unknown; code?: unknown; response?: { status?: unknown } };
  if (typeof maybe.status === 'number') return maybe.status;
  if (typeof maybe.response?.status === 'number') return maybe.response.status;
  if (typeof maybe.code === 'number') return maybe.code;
  return undefined;
}

function shouldFallbackFromInteraction(err: unknown): boolean {
  const status = getHttpStatus(err);
  if (status === 404 || status === 400 || status === 501) return true;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('not found') ||
    msg.includes('not supported') ||
    msg.includes('unsupported') ||
    msg.includes('unknown model') ||
    msg.includes('interactions') ||
    msg.includes('transcription_config') ||
    msg.includes('invalid argument')
  );
}

async function transcribeWithInteractions(
  ai: GoogleGenAI,
  model: string,
  base64Wav: string,
  customVocabulary: string[]
): Promise<string> {
  const interaction = await ai.interactions.create({
    model,
    input: [
      {
        type: 'audio',
        data: base64Wav,
        mime_type: 'audio/wav',
      },
    ],
    generation_config: {
      transcription_config: {
        mode: 'smart',
        custom_vocabulary: customVocabulary,
        // Omit language_codes so automatic language detection handles English, Hindi, and Hinglish.
      },
    },
    store: false,
  });
  return cleanTranscriptText(extractTranscriptFromInteraction(interaction));
}

async function transcribeWithGenerateContentFallback(
  ai: GoogleGenAI,
  base64Wav: string,
  customVocabulary: string[]
): Promise<string> {
  const vocabHint = customVocabulary.slice(0, 80).join(', ');
  const response = await ai.models.generateContent({
    model: FALLBACK_MULTIMODAL_MODEL,
    contents: [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              mimeType: 'audio/wav',
              data: base64Wav,
            },
          },
          {
            text: `${STRICT_TRANSCRIPTION_PROMPT}\nKey domain terms to recognize accurately: ${vocabHint}.`,
          },
        ],
      },
    ],
  });
  const text = typeof response?.text === 'string' ? response.text : '';
  return cleanTranscriptText(text);
}

export function createTranscribeHandler(repo: Repository) {
  return async (req: Request, res: Response): Promise<void> => {
    const ai = getAudioAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Voice transcription is unavailable because GEMINI_API_KEY is not configured on the server.',
        code: 'TRANSCRIBE_UNAVAILABLE',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawAudio = body.audio ?? body.audio_base64 ?? body.data;
    const validated = validateWavBase64(rawAudio);
    if (!validated.ok) {
      res.status(validated.status).json({ error: validated.error, code: validated.code });
      return;
    }

    const customVocabulary = await getCachedVocabulary(repo);
    const hasInteractions = typeof ai.interactions?.create === 'function';

    let transcript = '';
    let lastError: unknown = null;

    if (hasInteractions) {
      for (const model of [PRIMARY_TRANSCRIBE_MODEL, SECONDARY_TRANSCRIBE_MODEL]) {
        try {
          transcript = await transcribeWithInteractions(
            ai,
            model,
            validated.base64,
            customVocabulary
          );
          lastError = null;
          break;
        } catch (err) {
          lastError = err;
          if (!shouldFallbackFromInteraction(err)) {
            break;
          }
          console.warn(
            `[Transcribe] ${model} via interactions.create unavailable (${
              err instanceof Error ? err.message : String(err)
            }); trying fallback.`
          );
        }
      }
    }

    if (lastError || (!hasInteractions && !transcript)) {
      if (!lastError || shouldFallbackFromInteraction(lastError)) {
        try {
          transcript = await transcribeWithGenerateContentFallback(
            ai,
            validated.base64,
            customVocabulary
          );
          lastError = null;
        } catch (fallbackErr) {
          lastError = fallbackErr;
        }
      }
    }

    if (lastError) {
      const status = getHttpStatus(lastError);
      const rawMsg = lastError instanceof Error ? lastError.message : String(lastError);
      console.error('[Transcribe] Transcription failed:', rawMsg);
      if (status === 429) {
        res.status(429).json({
          error: 'Voice transcription hit the API rate limit. Please try again in a moment.',
          code: 'RATE_LIMITED',
        });
        return;
      }
      if (status === 401 || status === 403) {
        res.status(502).json({
          error: 'Server API key could not access voice transcription.',
          code: 'TRANSCRIBE_AUTH_FAILED',
        });
        return;
      }
      res.status(502).json({
        error: 'Could not transcribe audio right now. Please try again or type your request.',
        code: 'TRANSCRIBE_FAILED',
      });
      return;
    }

    res.json({ text: transcript });
  };
}
