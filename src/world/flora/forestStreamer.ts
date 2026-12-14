import {
  buildProgram,
  setUniformMat4,
  type ShaderProgram,
} from '../../core/gl';
import {
  clamp,
  frustumIntersectsSphere,
  mulberry32,
  type Frustum,
  type Vec3,
} from '../../core/math';
import type { Profiler, QualityPreset } from '../../core/profiler';
import commonGlsl from '../../render/shaders/common.glsl?raw';
import floraFragSrc from '../../render/shaders/flora.frag.glsl?raw';
import floraVertSrc from '../../render/shaders/flora.vert.glsl?raw';
import type { TerrainSampler } from '../terrainSampler';
import { buildAncientTreeGeometry, type TreeGeometry } from './treeMesh';

const CHUNK_SIZE = 720; // meters per spatial forest chunk
const MAX_CACHED_CHUNKS = 220;

interface ForestChunk {
  key: string;
  cx: number;
  cz: number;
  instances: Float32Array; // 8 floats per tree
  count: number;
  lastUsedFrame: number;
}

export class ForestStreamer {
  private readonly program: ShaderProgram;
  private readonly lod0: TreeGeometry;
  private readonly lod1: TreeGeometry;
  private readonly chunks = new Map<string, ForestChunk>();

  private lod0Buf = new Float32Array(12000 * 8);
  private lod1Buf = new Float32Array(26000 * 8);

  constructor(gl: WebGL2RenderingContext, defines: string[]) {
    this.program = buildProgram(
      gl,
      'flora',
      floraVertSrc,
      floraFragSrc,
      { 'common.glsl': commonGlsl },
      defines,
    );
    this.lod0 = buildAncientTreeGeometry(gl, true);
    this.lod1 = buildAncientTreeGeometry(gl, false);
  }

  private getOrGenerateChunk(
    ix: number,
    iz: number,
    sampler: TerrainSampler,
    densityScale: number,
    frameNum: number,
  ): ForestChunk {
    const key = `${ix},${iz}:${densityScale.toFixed(2)}`;
    const existing = this.chunks.get(key);
    if (existing) {
      existing.lastUsedFrame = frameNum;
      return existing;
    }

    if (this.chunks.size >= MAX_CACHED_CHUNKS) {
      let oldestKey: string | null = null;
      let oldestFrame = Infinity;
      for (const [k, v] of this.chunks) {
        if (v.lastUsedFrame < oldestFrame) {
          oldestFrame = v.lastUsedFrame;
          oldestKey = k;
        }
      }
      if (oldestKey) this.chunks.delete(oldestKey);
    }

    const originX = ix * CHUNK_SIZE;
    const originZ = iz * CHUNK_SIZE;
    const cx = originX + CHUNK_SIZE * 0.5;
    const cz = originZ + CHUNK_SIZE * 0.5;

    // Seed deterministically from integer chunk coordinates
    const seed = (((ix * 73856093) ^ (iz * 19349663)) >>> 0) + 17;
    const rng = mulberry32(seed);

    const baseCandidates = Math.round(165 * densityScale);
    const list: number[] = [];

    for (let i = 0; i < baseCandidates; i++) {
      const wx = originX + rng() * CHUNK_SIZE;
      const wz = originZ + rng() * CHUNK_SIZE;

      // Skip outside main continent bounds quickly
      if (wx < -38_000 || wx > 66_000 || wz < -74_000 || wz > 46_000) continue;

      const sample = sampler.sampleData(wx, wz);
      const h = sample.height;

      // Strictly keep out of water, beaches, high snow summits, and volcanic crater lake
      if (h < 28 || h > 2_060) continue;

      // Skip inside Thương Lâm Alpine Lake (16500, -23000) and Viêm Cốc Caldera Lake (43000, -27000)
      const dValleyLake = Math.hypot((wx - 16_500) / 4_350, (wz - -23_000) / 3_150);
      if (dValleyLake < 1.0 && h < 428) continue;
      const dCalderaLake = Math.hypot(wx - 43_000, wz - -27_000);
      if (dCalderaLake < 2_750 && h < 1_820) continue;

      // Skip plateau river bed feeding mega waterfall
      if (wx > -12_000 && wx < -9_800 && wz > 3_400 && wz < 8_900 && h < 845) continue;

      // Skip Sông Huyền Uyên canyon river channel (z in [-16500, +10000])
      if (wz > -16_500 && wz < 10_000) {
        const ct = clamp((wz - -16_000) / 26_000, 0, 1);
        const spineX = 22_000 + (9_200 - 22_000) * ct + Math.sin(ct * 7.2) * 2_100 + Math.sin(ct * 14.5 + 0.7) * 750;
        const riverHalfW = 0.5 * (240 + (620 - 240) * ct * ct) + 95;
        if (Math.abs(wx - spineX) < riverHalfW) continue;
      }

      // Skip Sông Thương Lâm valley river & upper outlet (z in [-32900, -15800])
      if (wz > -32_900 && wz < -23_800) {
        const vt = clamp((wz - -32_800) / 8_800, 0, 1);
        const vSpineX = 12_150 + (16_000 - 12_150) * vt + Math.sin(vt * Math.PI * 2.2) * 950;
        if (Math.abs(wx - vSpineX) < 250) continue;
      }

      const slope = sampler.sampleSlope(wx, wz);
      if (slope > 0.44) continue;

      // Volcanic barren slopes above 1050 m
      if (sample.province > 0.50 && h > 1_050) continue;

      // Organic grove clustering + ecological suitability
      const groveWave = 0.55 + 0.45 * Math.sin(wx * 0.0022 + Math.cos(wz * 0.0019) * 1.8);
      const altSuitability = 1.0 - clamp((h - 1_250) / 850, 0, 0.85);
      const slopeSuitability = 1.0 - clamp((slope - 0.14) / 0.30, 0, 0.88);
      const inValley = wx > 2_000 && wx < 28_000 && wz > -36_000 && wz < -12_000 ? 1.35 : 0.72;
      const prob = clamp(altSuitability * slopeSuitability * (0.45 + sample.moisture * 0.55) * inValley * groveWave, 0, 1);

      if (rng() > prob) continue;

      const scaleH = (20 + rng() * 32) * (0.72 + 0.38 * altSuitability);
      const scaleR = scaleH * (0.52 + rng() * 0.24);
      const yaw = rng() * Math.PI * 2;
      const hue = rng();
      const windSeed = rng();

      list.push(wx, wz, scaleH, scaleR, yaw, hue, windSeed, 0);
    }

    const chunk: ForestChunk = {
      key,
      cx,
      cz,
      instances: new Float32Array(list),
      count: list.length / 8,
      lastUsedFrame: frameNum,
    };
    this.chunks.set(key, chunk);
    return chunk;
  }

  public render(
    gl: WebGL2RenderingContext,
    viewProj: Float32Array,
    frustum: Frustum,
    camPos: Vec3,
    sampler: TerrainSampler,
    quality: QualityPreset,
    bindCommonUniforms: (prog: ShaderProgram) => void,
    profiler: Profiler,
  ): void {
    // Skip trees when camera is deep underwater or very high above cloud layer
    if (camPos[1] < -8 || camPos[1] > 4_800) {
      profiler.floraInstances = 0;
      return;
    }

    const radius = quality.floraRadius;
    const minIx = Math.floor((camPos[0] - radius) / CHUNK_SIZE);
    const maxIx = Math.floor((camPos[0] + radius) / CHUNK_SIZE);
    const minIz = Math.floor((camPos[2] - radius) / CHUNK_SIZE);
    const maxIz = Math.floor((camPos[2] + radius) / CHUNK_SIZE);

    let lod0Count = 0;
    let lod1Count = 0;
    const lodSwitchDist = 2_100;

    for (let iz = minIz; iz <= maxIz; iz++) {
      for (let ix = minIx; ix <= maxIx; ix++) {
        const chunkCx = ix * CHUNK_SIZE + CHUNK_SIZE * 0.5;
        const chunkCz = iz * CHUNK_SIZE + CHUNK_SIZE * 0.5;
        const dx = chunkCx - camPos[0];
        const dz = chunkCz - camPos[2];
        const hDist = Math.hypot(dx, dz);
        if (hDist > radius + CHUNK_SIZE * 0.7) continue;

        const approxGroundY = sampler.sampleHeight(chunkCx, chunkCz);
        if (!frustumIntersectsSphere(frustum, dx, approxGroundY - camPos[1], dz, CHUNK_SIZE * 0.95)) {
          continue;
        }

        const chunk = this.getOrGenerateChunk(
          ix,
          iz,
          sampler,
          quality.floraDensity,
          profiler.frameNumber,
        );
        if (chunk.count === 0) continue;

        if (hDist < lodSwitchDist) {
          const needed = (lod0Count + chunk.count) * 8;
          if (needed > this.lod0Buf.length) {
            const grown = new Float32Array(Math.max(needed, this.lod0Buf.length * 2));
            grown.set(this.lod0Buf.subarray(0, lod0Count * 8));
            this.lod0Buf = grown;
          }
          this.lod0Buf.set(chunk.instances, lod0Count * 8);
          lod0Count += chunk.count;
        } else {
          const needed = (lod1Count + chunk.count) * 8;
          if (needed > this.lod1Buf.length) {
            const grown = new Float32Array(Math.max(needed, this.lod1Buf.length * 2));
            grown.set(this.lod1Buf.subarray(0, lod1Count * 8));
            this.lod1Buf = grown;
          }
          this.lod1Buf.set(chunk.instances, lod1Count * 8);
          lod1Count += chunk.count;
        }
      }
    }

    profiler.floraInstances = lod0Count + lod1Count;
    if (lod0Count === 0 && lod1Count === 0) return;

    gl.useProgram(this.program.program);
    bindCommonUniforms(this.program);
    setUniformMat4(gl, this.program, 'uViewProj', viewProj);
    gl.disable(gl.CULL_FACE);

    if (lod0Count > 0) {
      gl.bindVertexArray(this.lod0.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lod0.instVbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.lod0Buf.subarray(0, lod0Count * 8), gl.DYNAMIC_DRAW);
      gl.drawElementsInstanced(gl.TRIANGLES, this.lod0.indexCount, gl.UNSIGNED_SHORT, 0, lod0Count);
      profiler.recordDraw(this.lod0.triangleCount * lod0Count);
    }

    if (lod1Count > 0) {
      gl.bindVertexArray(this.lod1.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lod1.instVbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.lod1Buf.subarray(0, lod1Count * 8), gl.DYNAMIC_DRAW);
      gl.drawElementsInstanced(gl.TRIANGLES, this.lod1.indexCount, gl.UNSIGNED_SHORT, 0, lod1Count);
      profiler.recordDraw(this.lod1.triangleCount * lod1Count);
    }

    gl.bindVertexArray(null);
    gl.enable(gl.CULL_FACE);
  }
}
