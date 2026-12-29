/*
 * Copies the MediaPipe WebAssembly runtime into public/ so the AI form
 * coach works offline (no CDN needed during a demo). Runs on npm install.
 */
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const src = join('node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const dest = join('public', 'mediapipe', 'wasm');

if (!existsSync(src)) {
  console.warn('[copy-mediapipe] @mediapipe/tasks-vision not installed; the app will use the CDN instead.');
  process.exit(0);
}
mkdirSync(dest, { recursive: true });
for (const f of readdirSync(src)) {
  if (f.startsWith('vision_wasm')) cpSync(join(src, f), join(dest, f));
}
console.log('[copy-mediapipe] MediaPipe WASM copied to public/mediapipe/wasm');
