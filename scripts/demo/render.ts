// Turns the filmed frames and the narration into demo/video.mp4:
// 1920x1080, H.264 (High), 30 fps, AAC audio, under 1:45.
//
// Run: node scripts/demo/render.ts

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const WORK = 'demo/work';
const OUT = 'demo/video.mp4';
const MAX_SECONDS = 105;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const recording: unknown = JSON.parse(readFileSync(`${WORK}/recording.json`, 'utf8'));
const narration: unknown = JSON.parse(readFileSync(`${WORK}/narration.json`, 'utf8'));
if (!isRecord(recording) || !Array.isArray(recording.frames) || !Array.isArray(recording.marks)) {
  throw new Error('Run scripts/demo/record.ts first');
}
if (!Array.isArray(narration)) throw new Error('Run scripts/demo/narration.ts first');

const frames = recording.frames.filter(isRecord).map((f) => ({ file: String(f.file), t: Number(f.t) }));
const marks = recording.marks.filter(isRecord).map((m) => ({ id: String(m.id), start: Number(m.start) }));
const filmEnd = Number(recording.filmEnd);
const first = frames[0];
if (!first) throw new Error('No frames');
const origin = first.t;

// Frame list with real durations (the screencast only sends changed frames).
const lines: string[] = [];
frames.forEach((frame, i) => {
  const next = frames[i + 1]?.t ?? filmEnd;
  const duration = Math.max(0.001, next - frame.t);
  lines.push(`file '${frame.file.replace(`${WORK}/`, '')}'`, `duration ${duration.toFixed(4)}`);
});
const last = frames.at(-1);
if (last) lines.push(`file '${last.file.replace(`${WORK}/`, '')}'`);
writeFileSync(`${WORK}/frames.txt`, `${lines.join('\n')}\n`);

const total = Math.min(MAX_SECONDS, filmEnd - origin);

// Each scene's narration starts a beat after its caption changes.
const audio = narration.filter(isRecord).map((entry) => {
  const mark = marks.find((m) => m.id === entry.id);
  if (!mark) throw new Error(`No scene mark for ${String(entry.id)}`);
  return { file: String(entry.file), delayMs: Math.max(0, Math.round((mark.start - origin + 0.35) * 1000)) };
});

const inputs = ['-f', 'concat', '-safe', '0', '-i', `${WORK}/frames.txt`];
for (const a of audio) inputs.push('-i', a.file);
const delays = audio.map((a, i) => `[${i + 1}:a]aresample=48000,adelay=${a.delayMs}:all=1[a${i}]`);
const mix = `${audio.map((_, i) => `[a${i}]`).join('')}amix=inputs=${audio.length}:normalize=0:dropout_transition=0,apad[aout]`;
const filter = [`[0:v]fps=30,scale=1920:1080:flags=lanczos,format=yuv420p[v]`, ...delays, mix].join(';');

execFileSync(
  'ffmpeg',
  [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    ...inputs,
    '-filter_complex',
    filter,
    '-map',
    '[v]',
    '-map',
    '[aout]',
    '-t',
    total.toFixed(2),
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-crf',
    '18',
    '-profile:v',
    'high',
    '-pix_fmt',
    'yuv420p',
    '-r',
    '30',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    OUT,
  ],
  { stdio: 'inherit' }
);

const probe = execFileSync(
  'ffprobe',
  ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,r_frame_rate:format=duration,size', '-of', 'json', OUT],
  { encoding: 'utf8' }
);
console.log(probe);
