// Generates the narration with ElevenLabs, voice Jessica
// (cgSgspJ2msm6clMCkdW9, model eleven_multilingual_v2).
//
// - Reads ELEVENLABS_API_KEY from .env and never prints it.
// - Checks the voice's labels first and stops unless it is Jessica, young, female.
// - Caches each scene's audio by text, so nothing is generated twice.
// - Keeps a running character count in demo/work/usage.json and refuses to
//   go past the 6,000-character budget for this project.
//
// Run: NODE_USE_ENV_PROXY=1 node scripts/demo/narration.ts

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { SCENES } from './script.ts';

const VOICE_ID = 'cgSgspJ2msm6clMCkdW9';
const MODEL_ID = 'eleven_multilingual_v2';
const BUDGET = 6000;
const WORK = 'demo/work/narration';
const USAGE = 'demo/work/usage.json';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readKey = (): string => {
  const env = readFileSync('.env', 'utf8');
  const line = env.split('\n').find((l) => l.startsWith('ELEVENLABS_API_KEY='));
  const key = line?.slice('ELEVENLABS_API_KEY='.length).trim() ?? '';
  if (!key) throw new Error('ELEVENLABS_API_KEY is missing from .env');
  return key;
};

const readUsage = (): { total: number; calls: { id: string; chars: number }[] } => {
  if (!existsSync(USAGE)) return { total: 0, calls: [] };
  const value: unknown = JSON.parse(readFileSync(USAGE, 'utf8'));
  if (!isRecord(value) || typeof value.total !== 'number' || !Array.isArray(value.calls)) {
    return { total: 0, calls: [] };
  }
  const calls = value.calls.filter(isRecord).map((c) => ({ id: String(c.id), chars: Number(c.chars) }));
  return { total: value.total, calls };
};

const key = readKey();
mkdirSync(WORK, { recursive: true });

// 1. Check the voice before rendering anything.
const voiceRes = await fetch(`https://api.elevenlabs.io/v1/voices/${VOICE_ID}`, {
  headers: { 'xi-api-key': key },
});
const voice: unknown = await voiceRes.json();
if (!voiceRes.ok || !isRecord(voice)) throw new Error(`Voice lookup failed: HTTP ${voiceRes.status}`);
const labels = isRecord(voice.labels) ? voice.labels : {};
console.log('Voice:', voice.name, JSON.stringify(labels));
const name = String(voice.name ?? '');
const gender = String(labels.gender ?? '');
const age = String(labels.age ?? '');
if (!name.startsWith('Jessica') || gender !== 'female' || !age.includes('young')) {
  throw new Error(`Voice ${VOICE_ID} is not the young female voice Jessica; refusing to render.`);
}
writeFileSync('demo/work/voice.json', JSON.stringify({ voice_id: VOICE_ID, name, labels }, null, 2));

// 2. Render each scene once.
const usage = readUsage();
const manifest: { id: string; file: string; seconds: number; chars: number }[] = [];
for (const scene of SCENES) {
  const hash = createHash('sha256').update(`${VOICE_ID}|${MODEL_ID}|${scene.narration}`).digest('hex').slice(0, 12);
  const file = `${WORK}/${scene.id}-${hash}.mp3`;
  if (!existsSync(file)) {
    const chars = scene.narration.length;
    if (usage.total + chars > BUDGET) {
      throw new Error(`Rendering ${scene.id} would pass the ${BUDGET}-character budget (used ${usage.total}).`);
    }
    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}?output_format=mp3_44100_128`,
      {
        method: 'POST',
        headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
        body: JSON.stringify({
          text: scene.narration,
          model_id: MODEL_ID,
          voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.2, use_speaker_boost: true },
        }),
      }
    );
    if (!res.ok) throw new Error(`TTS failed for ${scene.id}: HTTP ${res.status} ${await res.text()}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    usage.total += chars;
    usage.calls.push({ id: scene.id, chars });
    writeFileSync(USAGE, JSON.stringify(usage, null, 2));
    console.log(`Rendered ${scene.id} (${chars} characters)`);
  }
  const seconds = Number(
    execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], {
      encoding: 'utf8',
    }).trim()
  );
  manifest.push({ id: scene.id, file, seconds, chars: scene.narration.length });
}

writeFileSync('demo/work/narration.json', JSON.stringify(manifest, null, 2));
const total = manifest.reduce((sum, m) => sum + m.seconds, 0);
console.log(`Narration: ${manifest.length} scenes, ${total.toFixed(1)} s. ElevenLabs characters used so far: ${usage.total} of ${BUDGET}.`);
