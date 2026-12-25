import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  TARGET_SAMPLE_RATE,
  encodeMono16BitWav,
  formatDuration,
  mixToMono,
  resampleLinear,
  stripMarkdownForSpeech,
  uint8ToBase64,
} from './audioWav';

describe('audioWav pure helpers', () => {
  it('mixes stereo channels into mono accurately', () => {
    const mono = mixToMono([
      new Float32Array([1, 0, -1, 0.5]),
      new Float32Array([0, 1, -1, -0.5]),
    ]);
    assert.deepEqual(Array.from(mono), [0.5, 0.5, -1, 0]);
  });

  it('resamples 48 kHz to 16 kHz with expected output length', () => {
    const input = new Float32Array(4800).fill(0.25);
    const out = resampleLinear(input, 48000, TARGET_SAMPLE_RATE);
    assert.equal(out.length, 1600);
    assert.ok(Math.abs(out[0] - 0.25) < 1e-5);
  });

  it('encodes valid 16 kHz mono 16-bit PCM WAV header and clamps samples', () => {
    const samples = new Float32Array([-2, -1, 0, 1, 2]);
    const wav = encodeMono16BitWav(samples, 16000);
    assert.equal(wav.byteLength, 44 + samples.length * 2);

    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    const ascii = (start: number, end: number) =>
      String.fromCharCode(...wav.subarray(start, end));
    assert.equal(ascii(0, 4), 'RIFF');
    assert.equal(ascii(8, 12), 'WAVE');
    assert.equal(ascii(12, 16), 'fmt ');
    assert.equal(ascii(36, 40), 'data');
    assert.equal(view.getUint16(20, true), 1); // PCM
    assert.equal(view.getUint16(22, true), 1); // mono
    assert.equal(view.getUint32(24, true), 16000); // sample rate
    assert.equal(view.getUint32(28, true), 32000); // byte rate
    assert.equal(view.getUint16(34, true), 16); // bits per sample
    assert.equal(view.getUint32(40, true), 10); // data size
    assert.equal(view.getInt16(44, true), -32768);
    assert.equal(view.getInt16(48, true), 0);
    assert.equal(view.getInt16(52, true), 32767);

    const b64 = uint8ToBase64(wav);
    assert.equal(Buffer.from(b64, 'base64').byteLength, wav.byteLength);
  });

  it('formats durations and strips markdown for speech synthesis', () => {
    assert.equal(formatDuration(0), '0:00');
    assert.equal(formatDuration(4.9), '0:04');
    assert.equal(formatDuration(20), '0:20');
    assert.equal(formatDuration(65), '1:05');

    assert.equal(
      stripMarkdownForSpeech('### Picks\n- **Masala Dosa** for ₹180 (`D0001`)'),
      'Picks Masala Dosa for 180 rupees (D0001)'
    );
  });
});
