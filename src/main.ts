import './styles/main.css';
import type { QualityPresetId } from './core/profiler';
import { PrimordialSoundscape } from './flight/audio';
import { FlightController } from './flight/controller';
import { MOOD_ORDER } from './render/atmosphere';
import { WorldRenderer } from './render/renderer';
import { PrimordialHud } from './ui/hud';
import { VIEWPOINTS, type MoodId } from './world/worldConfig';

declare global {
  interface Window {
    __SHNG__?: {
      ready: boolean;
      setView: (id: string) => boolean;
      setMood: (id: MoodId) => void;
      setQuality: (q: QualityPresetId) => void;
      setTime: (sec: number | null) => void;
      setHud: (visible: boolean) => void;
      teleport: (x: number, y: number, z: number, yaw: number, pitch: number) => void;
      getState: () => unknown;
      getTelemetry: () => unknown;
      getErrors: () => string[];
      setPaused: (paused: boolean) => void;
      waitFrames: (count?: number) => Promise<unknown>;
    };
  }
}

function bootstrap(): void {
  const canvas = document.getElementById('viewport') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root');
  const loadingVeil = document.getElementById('loading-veil');
  const loadingStatus = document.getElementById('loading-status');
  const loadingBarFill = document.getElementById('loading-bar-fill');

  if (!canvas || !hudRoot) {
    throw new Error('Missing #viewport or #hud-root in document.');
  }

  const errors: string[] = [];
  window.addEventListener('error', (ev) => errors.push(`Error: ${ev.message}`));
  window.addEventListener('unhandledrejection', (ev) =>
    errors.push(`UnhandledRejection: ${String(ev.reason)}`),
  );

  const setProgress = (msg: string, pct: number) => {
    if (loadingStatus) loadingStatus.textContent = msg;
    if (loadingBarFill) loadingBarFill.style.width = `${pct}%`;
  };

  let renderer: WorldRenderer;
  try {
    renderer = new WorldRenderer(canvas, setProgress);
  } catch (err) {
    setProgress(`Không thể khởi tạo WebGL2: ${String(err)}`, 100);
    errors.push(String(err));
    throw err;
  }

  const controller = new FlightController();
  controller.bindEvents(canvas);
  const soundscape = new PrimordialSoundscape();

  let activeViewId: string | null = VIEWPOINTS[0].id;
  let fixedTimeSec: number | null = null;

  const hud = new PrimordialHud(hudRoot, controller, {
    onSelectViewpoint: (id) => selectViewpoint(id),
    onSelectMood: (id) => {
      renderer.setMood(id);
      hud.syncActiveStates(activeViewId, renderer.getMood(), renderer.getQuality());
    },
    onSelectQuality: (q) => {
      renderer.setQuality(q);
      hud.syncActiveStates(activeViewId, renderer.getMood(), renderer.getQuality());
    },
    onToggleSound: () => soundscape.toggle(),
  });

  const selectViewpoint = (id: string) => {
    const vp = VIEWPOINTS.find((v) => v.id === id);
    if (!vp) return false;
    activeViewId = vp.id;
    controller.applyViewpoint(vp);
    renderer.setMood(vp.mood);
    hud.syncActiveStates(activeViewId, renderer.getMood(), renderer.getQuality());
    return true;
  };

  controller.onViewCycle = () => {
    const idx = VIEWPOINTS.findIndex((v) => v.id === activeViewId);
    const next = VIEWPOINTS[(idx + 1) % VIEWPOINTS.length];
    selectViewpoint(next.id);
  };

  controller.onMoodCycle = () => {
    const idx = MOOD_ORDER.indexOf(renderer.getMood());
    const next = MOOD_ORDER[(idx + 1) % MOOD_ORDER.length];
    renderer.setMood(next);
    hud.syncActiveStates(activeViewId, renderer.getMood(), renderer.getQuality());
  };

  controller.onHudToggle = () => hud.toggleVisible();
  controller.onSpeedChange = () =>
    hud.syncActiveStates(activeViewId, renderer.getMood(), renderer.getQuality());
  controller.onAutopilotChange = () =>
    hud.syncActiveStates(activeViewId, renderer.getMood(), renderer.getQuality());

  // Apply URL query overrides (?view=..., &mood=..., &quality=..., &hud=0, &t=12.5, &autopilot=1)
  const params = new URLSearchParams(window.location.search);
  const viewParam = params.get('view');
  if (viewParam) {
    selectViewpoint(viewParam);
  } else {
    selectViewpoint(VIEWPOINTS[0].id);
  }

  const moodParam = params.get('mood') as MoodId | null;
  if (moodParam && MOOD_ORDER.includes(moodParam)) {
    renderer.setMood(moodParam);
  }

  const qualityParam = params.get('quality');
  if (qualityParam !== null) {
    const qNum = Number(qualityParam);
    if (qNum >= 0 && qNum <= 3) renderer.setQuality(qNum as QualityPresetId);
  }

  const hudParam = params.get('hud');
  if (hudParam === '0') {
    hud.setVisible(false, false);
  }

  const timeParam = params.get('t');
  if (timeParam !== null && !Number.isNaN(Number(timeParam))) {
    fixedTimeSec = Number(timeParam);
  }

  if (params.get('autopilot') === '1') {
    controller.setAutopilot(true);
  }

  hud.syncActiveStates(activeViewId, renderer.getMood(), renderer.getQuality());

  let lastFrameTime = performance.now();
  let simTime = fixedTimeSec ?? 12.0;
  let hudTick = 0;
  const frameWaiters: Array<{ targetFrame: number; resolve: (val: unknown) => void }> = [];

  window.__SHNG__ = {
    ready: false,
    setView: selectViewpoint,
    setMood: (m) => {
      renderer.setMood(m);
      hud.syncActiveStates(activeViewId, renderer.getMood(), renderer.getQuality());
    },
    setQuality: (q) => {
      renderer.setQuality(q);
      hud.syncActiveStates(activeViewId, renderer.getMood(), renderer.getQuality());
    },
    setTime: (sec) => {
      fixedTimeSec = sec;
      if (sec !== null) simTime = sec;
    },
    setHud: (vis) => hud.setVisible(vis, false),
    teleport: (x, y, z, yaw, pitch) => {
      activeViewId = null;
      controller.teleport(x, y, z, yaw, pitch);
      hud.syncActiveStates(activeViewId, renderer.getMood(), renderer.getQuality());
    },
    getState: () => ({
      viewId: activeViewId,
      mood: renderer.getMood(),
      quality: renderer.getQuality(),
      pos: [...controller.pos],
      yaw: controller.yaw,
      pitch: controller.pitch,
      hudVisible: hud.isVisible(),
      frameNumber: renderer.profiler.frameNumber,
    }),
    getTelemetry: () => renderer.profiler.snapshot(),
    getErrors: () => [...errors],
    setPaused: (p) => {
      paused = p;
    },
    waitFrames: (count = 2) =>
      new Promise((resolve) => {
        frameWaiters.push({
          targetFrame: renderer.profiler.frameNumber + count,
          resolve,
        });
      }),
  };

  let paused = false;
  let firstFrameDone = false;
  let prevRafTime: number | null = null;

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) prevRafTime = null;
  });

  const loop = (now: number) => {
    const dt = (now - lastFrameTime) * 0.001;
    lastFrameTime = now;

    if (paused) {
      prevRafTime = null;
      requestAnimationFrame(loop);
      return;
    }

    const frameIntervalMs = prevRafTime !== null ? now - prevRafTime : undefined;
    prevRafTime = now;

    if (fixedTimeSec !== null) {
      simTime = fixedTimeSec;
    } else {
      simTime += Math.min(dt, 0.1);
    }

    controller.update(dt, renderer.sampler);
    soundscape.update(
      controller.pos[0],
      controller.pos[1],
      controller.pos[2],
      controller.getCurrentSpeed(),
      simTime,
    );

    renderer.renderFrame(
      {
        pos: controller.pos,
        yaw: controller.yaw,
        pitch: controller.pitch,
        roll: controller.roll,
        fovDeg: controller.fovDeg,
      },
      simTime,
      canvas,
      frameIntervalMs,
    );

    const glErr = renderer.gl.getError();
    if (glErr !== renderer.gl.NO_ERROR && errors.length < 30) {
      errors.push(`WebGL error: 0x${glErr.toString(16)}`);
    }

    if (!firstFrameDone) {
      firstFrameDone = true;
      if (window.__SHNG__) window.__SHNG__.ready = true;
      loadingVeil?.classList.add('hidden');
    }

    hudTick += dt;
    if (hudTick >= 0.2) {
      hudTick = 0;
      hud.updateTelemetry(renderer.profiler.snapshot());
    }

    for (let i = frameWaiters.length - 1; i >= 0; i--) {
      if (renderer.profiler.frameNumber >= frameWaiters[i].targetFrame) {
        frameWaiters[i].resolve(renderer.profiler.snapshot());
        frameWaiters.splice(i, 1);
      }
    }

    requestAnimationFrame(loop);
  };

  requestAnimationFrame(loop);
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', () => requestAnimationFrame(() => bootstrap()));
} else {
  requestAnimationFrame(() => bootstrap());
}
