import type { FaceLandmarker } from "@mediapipe/tasks-vision";

// Создание FaceLandmarker: общий код для воркера трекинга и запасного пути в главном потоке.

/** Файлы MediaPipe в public/mediapipe — их же качает предзагрузка. */
export const MEDIAPIPE_FILES = ["vision_wasm_internal.js", "vision_wasm_internal.wasm", "face_landmarker.task"];

export type Delegate = "GPU" | "CPU";

// WASM MediaPipe пишет служебное «INFO: Created TensorFlow Lite XNNPACK delegate» через console.error,
// и Next.js в dev показывает это как ошибку. Глушим только такие строки.
let infoMuted = false;
function muteMediapipeInfo() {
  if (infoMuted) return;
  infoMuted = true;
  const original = console.error;
  console.error = (...args: unknown[]) => {
    if (typeof args[0] === "string" && args[0].startsWith("INFO: ")) return;
    original(...args);
  };
}

export async function createLandmarker(base: string): Promise<{ landmarker: FaceLandmarker; delegate: Delegate }> {
  muteMediapipeInfo();
  const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
  const fileset = await FilesetResolver.forVisionTasks(base);
  const create = (delegate: Delegate) =>
    FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${base}/face_landmarker.task`, delegate },
      runningMode: "VIDEO",
      numFaces: 1,
      outputFaceBlendshapes: true,
    });
  let made: { landmarker: FaceLandmarker; delegate: Delegate };
  try {
    made = { landmarker: await create("GPU"), delegate: "GPU" };
  } catch {
    made = { landmarker: await create("CPU"), delegate: "CPU" };
  }
  // Прогрев: первый кадр компилирует шейдеры GPU (до секунды и больше) — пусть это случится сейчас, а не на первом кадре превью.
  // Метка времени 1 мс меньше любой метки кадра камеры (performance.now), порядок кадров VIDEO не нарушается.
  try {
    made.landmarker.detectForVideo(new ImageData(128, 128), 1);
  } catch {
    /* прогрев необязателен */
  }
  return made;
}
