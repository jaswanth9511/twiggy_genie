import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_WAV_BYTES,
  buildCustomVocabulary,
  cleanTranscriptText,
  extractTranscriptFromInteraction,
  validateWavBase64,
} from './transcribe.ts';

function makeMinimalWav(pcmBytes = 32): string {
  const buf = Buffer.alloc(44 + pcmBytes);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + pcmBytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(16000, 24);
  buf.writeUInt32LE(32000, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(pcmBytes, 40);
  return buf.toString('base64');
}

describe('buildCustomVocabulary', () => {
  it('includes core food terms, dataset cities, cuisines, and dish words without duplicates', () => {
    const vocab = buildCustomVocabulary(
      [
        { city: 'Bengaluru', cuisine: 'South Indian' },
        { city: 'Hyderabad', cuisine: 'Biryani' },
        { city: 'bengaluru', cuisine: 'North Indian' },
      ],
      [
        { name: 'Hyderabadi Dum Biryani' },
        { name: 'Masala Dosa Combo' },
        { name: 'Paneer Tikka Masala' },
      ]
    );
    const lower = new Set(vocab.map((w) => w.toLowerCase()));
    assert.ok(lower.has('veg'));
    assert.ok(lower.has('jain'));
    assert.ok(lower.has('eggetarian'));
    assert.ok(lower.has('peanut'));
    assert.ok(lower.has('shellfish'));
    assert.ok(lower.has('biryani'));
    assert.ok(lower.has('rupees'));
    assert.ok(lower.has('bengaluru'));
    assert.ok(lower.has('hyderabad'));
    assert.ok(lower.has('south indian'));
    assert.ok(lower.has('hyderabadi'));
    assert.equal(vocab.length, lower.size, 'vocabulary must be deduplicated');
  });
});

describe('validateWavBase64', () => {
  it('accepts valid base64 WAV and strips optional data URI prefix', () => {
    const wav = makeMinimalWav(64);
    const r1 = validateWavBase64(wav);
    assert.equal(r1.ok, true);
    if (r1.ok) assert.equal(r1.byteLength, 108);

    const r2 = validateWavBase64(`data:audio/wav;base64,${wav}`);
    assert.equal(r2.ok, true);
    if (r2.ok) assert.equal(r2.base64, wav);
  });

  it('rejects empty, malformed, non-WAV, and oversized payloads', () => {
    assert.equal(validateWavBase64('').ok, false);
    assert.equal(validateWavBase64('not-base64!!!').ok, false);
    const nonWav = Buffer.from('hello world, definitely not a wav file header at all').toString('base64');
    const rNonWav = validateWavBase64(nonWav);
    assert.equal(rNonWav.ok, false);
    if (!rNonWav.ok) assert.equal(rNonWav.code, 'INVALID_WAV_FORMAT');

    const tooBig = makeMinimalWav(MAX_WAV_BYTES + 10);
    const rBig = validateWavBase64(tooBig);
    assert.equal(rBig.ok, false);
    if (!rBig.ok) {
      assert.equal(rBig.status, 413);
      assert.equal(rBig.code, 'AUDIO_TOO_LARGE');
    }
  });
});

describe('cleanTranscriptText & extractTranscriptFromInteraction', () => {
  it('cleans wrapping quotes, fences, labels, and extra spaces', () => {
    assert.equal(
      cleanTranscriptText('  "Transcript: Ek spicy paneer   tikka under 300 rupees"  '),
      'Ek spicy paneer tikka under 300 rupees'
    );
    assert.equal(cleanTranscriptText('```text\nveg biryani\n```'), 'veg biryani');
  });

  it('extracts output_text or falls back to model_output step text', () => {
    assert.equal(
      extractTranscriptFromInteraction({ output_text: 'Jain lunch under 250' }),
      'Jain lunch under 250'
    );
    assert.equal(
      extractTranscriptFromInteraction({
        steps: [
          { type: 'thought', content: [{ type: 'text', text: 'hidden' }] },
          { type: 'model_output', content: [{ type: 'text', text: 'Do masala dosa' }] },
        ],
      }),
      'Do masala dosa'
    );
  });
});
