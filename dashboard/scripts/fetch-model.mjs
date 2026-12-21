/*
 * Downloads the MediaPipe Pose Landmarker (lite) model into public/models
 * so the AI form coach can run without internet. Runs on npm install, or
 * manually with: npm run fetch-model. A failed download is not fatal: the app
 * then loads the model from Google's CDN at runtime.
 */
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';

const URL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const OUT = 'public/models/pose_landmarker_lite.task';

if (existsSync(OUT)) {
  console.log(`[fetch-model] ${OUT} already exists`);
  process.exit(0);
}
mkdirSync('public/models', { recursive: true });
try {
  const res = await fetch(URL);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  writeFileSync(OUT, Buffer.from(await res.arrayBuffer()));
} catch (e) {
  console.warn(`[fetch-model] Could not download the model (${e.message}). The app will load it from the CDN instead.`);
  process.exit(0);
}
console.log(`[fetch-model] Saved ${OUT}`);
