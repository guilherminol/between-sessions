// Generates e2e/fixtures/pt-br-tone.wav: a 16 kHz mono 16-bit soft tone fed to Chromium's fake
// microphone (--use-file-for-fake-audio-capture). The content does not matter to the fake provider;
// it only has to be a valid, non-silent WAV so MediaRecorder produces non-empty chunks.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL('./fixtures/pt-br-tone.wav', import.meta.url));
const rate = 16000;
const seconds = 3;
const freq = 440;
const n = seconds * rate;
const data = Buffer.alloc(n * 2);
for (let i = 0; i < n; i++) {
  const fade = Math.min(1, i / 400, (n - i) / 400); // soft edges, no clicks
  data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 8000 * fade), i * 2);
}
const header = Buffer.alloc(44);
header.write('RIFF', 0);
header.writeUInt32LE(36 + data.length, 4);
header.write('WAVE', 8);
header.write('fmt ', 12);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20); // PCM
header.writeUInt16LE(1, 22); // mono
header.writeUInt32LE(rate, 24);
header.writeUInt32LE(rate * 2, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write('data', 36);
header.writeUInt32LE(data.length, 40);
writeFileSync(out, Buffer.concat([header, data]));
console.log(`${out} (${44 + data.length} bytes)`);
