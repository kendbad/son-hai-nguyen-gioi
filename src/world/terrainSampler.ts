import { clamp, lerp } from '../core/math';
import { WORLD_HALF, WORLD_SIZE } from './worldConfig';

export interface TerrainSample {
  height: number;
  moisture: number;
  sediment: number;
  province: number;
}

export class TerrainSampler {
  private readonly size: number;
  private readonly data: Float32Array;
  private readonly invWorldSize = 1 / WORLD_SIZE;

  constructor(size: number, data: Float32Array) {
    this.size = size;
    this.data = data;
  }

  private fetchTexel(ix: number, iz: number, channel: number): number {
    const cx = ix < 0 ? 0 : ix >= this.size ? this.size - 1 : ix;
    const cz = iz < 0 ? 0 : iz >= this.size ? this.size - 1 : iz;
    return this.data[(cz * this.size + cx) * 4 + channel];
  }

  public sampleHeight(worldX: number, worldZ: number): number {
    const u = clamp((worldX + WORLD_HALF) * this.invWorldSize, 0, 1);
    const v = clamp((worldZ + WORLD_HALF) * this.invWorldSize, 0, 1);

    // Outside baked domain: smooth abyssal ocean depth
    const edgeDist = Math.max(Math.abs(worldX), Math.abs(worldZ)) - WORLD_HALF;
    if (edgeDist > 0) {
      const edgeH = this.sampleChannelBilinear(u, v, 0);
      const t = clamp(edgeDist / 8000, 0, 1);
      return lerp(edgeH, -1550, t * t * (3 - 2 * t));
    }
    return this.sampleChannelBilinear(u, v, 0);
  }

  public sampleData(worldX: number, worldZ: number): TerrainSample {
    const u = clamp((worldX + WORLD_HALF) * this.invWorldSize, 0, 1);
    const v = clamp((worldZ + WORLD_HALF) * this.invWorldSize, 0, 1);
    return {
      height: this.sampleHeight(worldX, worldZ),
      moisture: this.sampleChannelBilinear(u, v, 1),
      sediment: this.sampleChannelBilinear(u, v, 2),
      province: this.sampleChannelBilinear(u, v, 3),
    };
  }

  public sampleSlope(worldX: number, worldZ: number): number {
    const step = 120;
    const hL = this.sampleHeight(worldX - step, worldZ);
    const hR = this.sampleHeight(worldX + step, worldZ);
    const hD = this.sampleHeight(worldX, worldZ - step);
    const hU = this.sampleHeight(worldX, worldZ + step);
    const dx = (hR - hL) / (2 * step);
    const dz = (hU - hD) / (2 * step);
    const grad = Math.hypot(dx, dz);
    return grad / Math.hypot(grad, 1);
  }

  private sampleChannelBilinear(u: number, v: number, channel: number): number {
    const fx = u * (this.size - 1);
    const fz = v * (this.size - 1);
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const a = this.fetchTexel(ix, iz, channel);
    const b = this.fetchTexel(ix + 1, iz, channel);
    const c = this.fetchTexel(ix, iz + 1, channel);
    const d = this.fetchTexel(ix + 1, iz + 1, channel);
    return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
  }
}
