import type { FaceLandmarker } from "@mediapipe/tasks-vision";
import { createMouthProbe, extractLipFrame, type Detection, type MouthProbe } from "../lipFeatures";
import { createLandmarker, type Delegate } from "./landmarker";

// Трекинг губ вне главного потока: кадр камеры (VideoFrame) → контур, blendshapes и пиксели рта.
// Признаки считает тот же lipFeatures, что и в главном потоке, и стенд scripts/lips. VideoFrame рисуется в холст
// теми же пикселями, что и <video>, — признаки рта совпадают побитно; ImageBitmap сглаживает иначе (только запасной путь).

export type TrackerRequest = { type: "init"; base: string } | { type: "frame"; id: number; ts: number; image: VideoFrame | ImageBitmap };
export type TrackerResponse =
  | { type: "ready"; delegate: Delegate }
  | { type: "error"; message: string }
  | { type: "result"; id: number; d: Detection | null; ms: number; failed?: boolean };

const scope = self as unknown as { onmessage: ((e: MessageEvent<TrackerRequest>) => void) | null; postMessage(m: TrackerResponse): void };

let lm: FaceLandmarker | null = null;
let probe: MouthProbe | null | undefined;

scope.onmessage = (e) => {
  const m = e.data;
  if (m.type === "init") void init(m.base);
  else if (m.type === "frame") frame(m.id, m.ts, m.image);
};

async function init(base: string) {
  if (lm) return;
  try {
    const { landmarker, delegate } = await createLandmarker(base);
    lm = landmarker;
    scope.postMessage({ type: "ready", delegate });
  } catch (err) {
    scope.postMessage({ type: "error", message: err instanceof Error ? err.message : String(err) });
  }
}

function frame(id: number, ts: number, image: VideoFrame | ImageBitmap) {
  const t = performance.now();
  let d: Detection | null = null;
  let failed = false;
  try {
    if (lm) {
      const res = lm.detectForVideo(image, ts);
      if (probe === undefined) probe = createMouthProbe();
      const [width, height] = "displayWidth" in image ? [image.displayWidth, image.displayHeight] : [image.width, image.height];
      d = extractLipFrame(res, { image, width, height, probe });
    }
  } catch {
    // Сбой модели, а не «нет лица»: главный поток по нескольким подряд сменит способ передачи кадра.
    failed = true;
  }
  image.close();
  scope.postMessage({ type: "result", id, d, ms: performance.now() - t, failed });
}
