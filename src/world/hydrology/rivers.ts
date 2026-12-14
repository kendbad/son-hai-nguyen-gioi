import {
  buildProgram,
  setUniformMat4,
  type ShaderProgram,
} from '../../core/gl';
import { clamp, lerp } from '../../core/math';
import type { Profiler } from '../../core/profiler';
import commonGlsl from '../../render/shaders/common.glsl?raw';
import riverFragSrc from '../../render/shaders/river.frag.glsl?raw';
import riverVertSrc from '../../render/shaders/river.vert.glsl?raw';
import type { TerrainSampler } from '../terrainSampler';

function canyonSpineX(z: number): number {
  const t = clamp((z - -16_000) / 26_000, 0, 1);
  const base = lerp(22_000, 9_200, t);
  const bend = Math.sin(t * 7.2) * 2_100 + Math.sin(t * 14.5 + 0.7) * 750;
  return base + bend;
}

interface RiverPoint {
  x: number;
  z: number;
  width: number;
  yOverride?: number;
}

export class RiverAndLakeRenderer {
  private readonly program: ShaderProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly indexCount: number;
  private readonly triangleCount: number;

  constructor(gl: WebGL2RenderingContext, sampler: TerrainSampler, defines: string[]) {
    this.program = buildProgram(
      gl,
      'river',
      riverVertSrc,
      riverFragSrc,
      { 'common.glsl': commonGlsl },
      defines,
    );

    const verts: number[] = [];
    const indices: number[] = [];

    const addRiverRibbon = (points: RiverPoint[]) => {
      // Pre-compute monotonic downhill center Y aligned to terrain channel
      const ys: number[] = [];
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        const gh = sampler.sampleHeight(p.x, p.z);
        const target = p.yOverride !== undefined ? p.yOverride : gh + 9.5;
        if (i === 0) {
          ys.push(target);
        } else {
          // Gentle downhill constraint while clearing micro terrain bed ripples
          ys.push(Math.max(p.yOverride !== undefined ? gh - 2.0 : gh + 7.5, Math.min(ys[i - 1], target)));
        }
      }

      const baseV = verts.length / 7;
      let distAccum = 0;

      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        const pPrev = points[Math.max(0, i - 1)];
        const pNext = points[Math.min(points.length - 1, i + 1)];
        if (i > 0) distAccum += Math.hypot(p.x - pPrev.x, p.z - pPrev.z);

        const tx = pNext.x - pPrev.x;
        const tz = pNext.z - pPrev.z;
        const tLen = Math.max(1e-4, Math.hypot(tx, tz));
        const nx = -tz / tLen;
        const nz = tx / tLen;

        const dy = i > 0 ? Math.max(0, ys[i - 1] - ys[i]) : 0;
        const dx = i > 0 ? Math.max(1, Math.hypot(p.x - pPrev.x, p.z - pPrev.z)) : 1;
        const slope = clamp(dy / dx, 0, 0.45);
        const cy = ys[i];
        const hw = p.width * 0.5;

        // 5 vertices across channel tucked cleanly into carved valley/canyon floor
        const offsets = [-1.05, -0.72, 0.0, 0.72, 1.05];
        const uCoords = [0.0, 0.16, 0.5, 0.84, 1.0];
        const yDips = [-12.0, 0.0, 0.0, 0.0, -12.0];

        for (let k = 0; k < 5; k++) {
          const vx = p.x + nx * hw * offsets[k];
          const vz = p.z + nz * hw * offsets[k];
          const vy = cy + yDips[k];
          verts.push(vx, vy, vz, uCoords[k], distAccum, slope, 0.0);
        }

        if (i > 0) {
          const prevRow = baseV + (i - 1) * 5;
          const curRow = baseV + i * 5;
          for (let k = 0; k < 4; k++) {
            const a = prevRow + k;
            const b = prevRow + k + 1;
            const c = curRow + k;
            const d = curRow + k + 1;
            indices.push(a, c, b, b, c, d);
          }
        }
      }
    };

    // 1. Sông Thương Lâm (from North Cascade down through valley into Thương Lâm Lake)
    const valleyRiver: RiverPoint[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const z = lerp(-32_800, -24_000, t);
      const x = lerp(12_150, 16_000, t) + Math.sin(t * Math.PI * 2.2) * 950;
      valleyRiver.push({ x, z, width: lerp(150, 290, t) });
    }
    addRiverRibbon(valleyRiver);

    // 2. Sông Huyền Uyên (from Thương Lâm Lake outlet down through the 26km Rift Canyon to ocean estuary)
    const canyonRiver: RiverPoint[] = [];
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      if (t < 0.18) {
        const lt = t / 0.18;
        const x = lerp(17_500, canyonSpineX(-16_000), lt);
        const z = lerp(-21_500, -16_000, lt);
        canyonRiver.push({ x, z, width: 220 });
      } else {
        const ct = (t - 0.18) / 0.82;
        const z = lerp(-16_000, 9_900, ct);
        const x = canyonSpineX(z);
        const width = lerp(240, 620, ct * ct);
        const yOverride = ct > 0.92 ? lerp(12, 0.4, (ct - 0.92) / 0.08) : undefined;
        canyonRiver.push({ x, z, width, yOverride });
      }
    }
    addRiverRibbon(canyonRiver);

    // 3. Thiên Trụ Plateau River feeding Thiên Hà Đại Bộc waterfall (seated strictly inside carved gorge channel)
    const plateauRiver: RiverPoint[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const z = lerp(6_350, 7_440, t);
      const x = lerp(-11_160, -11_250, t);
      plateauRiver.push({
        x,
        z,
        width: lerp(135, 195, t),
        yOverride: lerp(832, 804, t),
      });
    }
    addRiverRibbon(plateauRiver);

    // 4. Elevated Lakes (Thương Lâm Alpine Lake & Viêm Cốc Caldera Lake)
    const addLakeBasin = (
      cx: number,
      cz: number,
      rx: number,
      rz: number,
      waterY: number,
      segs: number,
    ) => {
      const centerIdx = verts.length / 7;
      verts.push(cx, waterY, cz, 1.0, 0.0, 0.0, 1.0);
      for (let i = 0; i <= segs; i++) {
        const ang = (i / segs) * Math.PI * 2;
        const px = cx + Math.cos(ang) * rx;
        const pz = cz + Math.sin(ang) * rz;
        verts.push(px, waterY, pz, 0.0, ang * 200, 0.0, 1.0);
      }
      for (let i = 0; i < segs; i++) {
        indices.push(centerIdx, centerIdx + 1 + i, centerIdx + 2 + i);
      }
    };

    // Thương Lâm Alpine Lake (sheltered inside valley)
    addLakeBasin(16_500, -23_000, 4_200, 3_000, 415, 48);
    // Viêm Cốc Caldera Lake (high crater lake inside volcano)
    addLakeBasin(43_000, -27_000, 2_550, 2_550, 1_785, 48);

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    const ibo = gl.createBuffer();
    if (!vao || !vbo || !ibo) throw new Error('Unable to allocate river/lake WebGL buffers');

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);

    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(indices), gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    this.vao = vao;
    this.indexCount = indices.length;
    this.triangleCount = indices.length / 3;
  }

  public render(
    gl: WebGL2RenderingContext,
    viewProj: Float32Array,
    bindCommonUniforms: (prog: ShaderProgram) => void,
    profiler: Profiler,
  ): void {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);

    gl.useProgram(this.program.program);
    bindCommonUniforms(this.program);
    setUniformMat4(gl, this.program, 'uViewProj', viewProj);

    gl.bindVertexArray(this.vao);
    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_INT, 0);
    profiler.recordDraw(this.triangleCount);

    gl.bindVertexArray(null);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
