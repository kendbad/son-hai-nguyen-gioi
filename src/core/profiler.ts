export type QualityPresetId = 0 | 1 | 2 | 3;

export interface QualityPreset {
  id: QualityPresetId;
  labelVi: string;
  renderScale: number;
  cloudSteps: number;
  shadowSteps: number;
  floraRadius: number;
  floraDensity: number;
}

export const QUALITY_PRESETS: QualityPreset[] = [
  {
    id: 0,
    labelVi: 'Thấp',
    renderScale: 0.65,
    cloudSteps: 8,
    shadowSteps: 6,
    floraRadius: 2600,
    floraDensity: 0.45,
  },
  {
    id: 1,
    labelVi: 'Trung bình',
    renderScale: 0.85,
    cloudSteps: 12,
    shadowSteps: 8,
    floraRadius: 4200,
    floraDensity: 0.72,
  },
  {
    id: 2,
    labelVi: 'Cao',
    renderScale: 1.0,
    cloudSteps: 16,
    shadowSteps: 10,
    floraRadius: 5800,
    floraDensity: 1.0,
  },
  {
    id: 3,
    labelVi: 'Cực đại',
    renderScale: 1.0,
    cloudSteps: 22,
    shadowSteps: 14,
    floraRadius: 7200,
    floraDensity: 1.25,
  },
];

export interface FrameTelemetry {
  fps: number;
  frameMs: number;
  cpuMs: number;
  p95Ms: number;
  drawCalls: number;
  triangles: number;
  floraInstances: number;
  renderWidth: number;
  renderHeight: number;
  compileMs: number;
  bakeMs: number;
  rendererName: string;
  isSoftwareRenderer: boolean;
}

export class Profiler {
  private readonly history = new Float32Array(60);
  private index = 0;
  private count = 0;

  private readonly cpuHistory = new Float32Array(60);
  private cpuIndex = 0;
  private cpuCount = 0;

  public drawCalls = 0;
  public triangles = 0;
  public floraInstances = 0;
  public compileMs = 0;
  public bakeMs = 0;
  public renderWidth = 0;
  public renderHeight = 0;
  public rendererName = '';
  public isSoftwareRenderer = false;
  public frameNumber = 0;

  public beginFrame(): void {
    this.drawCalls = 0;
    this.triangles = 0;
  }

  public recordDraw(triangleCount: number): void {
    this.drawCalls += 1;
    this.triangles += triangleCount;
  }

  public endFrame(cpuSubmitMs: number, frameIntervalMs?: number): void {
    if (Number.isFinite(cpuSubmitMs) && cpuSubmitMs >= 0) {
      this.cpuHistory[this.cpuIndex] = cpuSubmitMs;
      this.cpuIndex = (this.cpuIndex + 1) % this.cpuHistory.length;
      if (this.cpuCount < this.cpuHistory.length) this.cpuCount += 1;
    }

    // Record real display frame-to-frame interval (ignore tab-switch/pause spikes > 1000ms or bogus < 1ms)
    if (
      frameIntervalMs !== undefined &&
      Number.isFinite(frameIntervalMs) &&
      frameIntervalMs >= 1.0 &&
      frameIntervalMs <= 1000.0
    ) {
      this.history[this.index] = frameIntervalMs;
      this.index = (this.index + 1) % this.history.length;
      if (this.count < this.history.length) this.count += 1;
    }

    this.frameNumber += 1;
  }

  public snapshot(): FrameTelemetry {
    let cpuSum = 0;
    for (let i = 0; i < this.cpuCount; i++) {
      cpuSum += this.cpuHistory[i];
    }
    const cpuAvg = this.cpuCount > 0 ? cpuSum / this.cpuCount : 0;

    if (this.count === 0) {
      return {
        fps: 0,
        frameMs: 0,
        cpuMs: cpuAvg,
        p95Ms: 0,
        drawCalls: this.drawCalls,
        triangles: this.triangles,
        floraInstances: this.floraInstances,
        renderWidth: this.renderWidth,
        renderHeight: this.renderHeight,
        compileMs: this.compileMs,
        bakeMs: this.bakeMs,
        rendererName: this.rendererName,
        isSoftwareRenderer: this.isSoftwareRenderer,
      };
    }

    const vals: number[] = [];
    let sum = 0;
    for (let i = 0; i < this.count; i++) {
      const v = this.history[i];
      vals.push(v);
      sum += v;
    }
    vals.sort((a, b) => a - b);
    const avg = sum / this.count;
    const p95 = vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.95))];
    return {
      fps: avg >= 1.0 ? 1000 / avg : 0,
      frameMs: avg,
      cpuMs: cpuAvg,
      p95Ms: p95,
      drawCalls: this.drawCalls,
      triangles: this.triangles,
      floraInstances: this.floraInstances,
      renderWidth: this.renderWidth,
      renderHeight: this.renderHeight,
      compileMs: this.compileMs,
      bakeMs: this.bakeMs,
      rendererName: this.rendererName,
      isSoftwareRenderer: this.isSoftwareRenderer,
    };
  }
}
