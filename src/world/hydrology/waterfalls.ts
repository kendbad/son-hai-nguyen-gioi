import {
  buildProgram,
  setUniform1f,
  setUniform1i,
  setUniform2f,
  setUniform3f,
  setUniformMat4,
  type ShaderProgram,
} from '../../core/gl';
import { lerp, mulberry32, vec3Norm, type Vec3 } from '../../core/math';
import type { Profiler } from '../../core/profiler';
import commonGlsl from '../../render/shaders/common.glsl?raw';
import waterfallFragSrc from '../../render/shaders/waterfall.frag.glsl?raw';
import waterfallVertSrc from '../../render/shaders/waterfall.vert.glsl?raw';

interface TierSpec {
  top: Vec3;
  bottom: Vec3;
  width: number;
  arcOut: number;
}

const WATERFALL_TIERS: TierSpec[] = [
  // Thiên Hà Đại Bộc — 3-tier Mega-Waterfall plunging into ocean cove
  { top: [-11_250, 822, 7_420], bottom: [-11_340, 505, 7_840], width: 255, arcOut: 68 },
  { top: [-11_340, 512, 7_880], bottom: [-11_435, 228, 8_330], width: 275, arcOut: 74 },
  { top: [-11_435, 236, 8_370], bottom: [-11_520, -6, 8_760], width: 310, arcOut: 82 },

  // Huyền Uyên East Canyon Cascade — 2-tier plunge into rift gorge
  { top: [15_350, 960, -1_850], bottom: [14_950, 515, -1_670], width: 120, arcOut: 44 },
  { top: [14_950, 522, -1_650], bottom: [14_550, 160, -1_510], width: 135, arcOut: 48 },

  // Long Tích Valley Headwaters Cascade
  { top: [11_800, 1_240, -34_200], bottom: [12_150, 460, -32_800], width: 135, arcOut: 58 },
];

export class WaterfallRenderer {
  private readonly program: ShaderProgram;
  private readonly curtainVao: WebGLVertexArrayObject;
  private readonly curtainIndexCount: number;
  private readonly curtainTriCount: number;

  private readonly mistVao: WebGLVertexArrayObject;
  private readonly mistInstanceCount: number;

  constructor(gl: WebGL2RenderingContext, defines: string[]) {
    this.program = buildProgram(
      gl,
      'waterfall',
      waterfallVertSrc,
      waterfallFragSrc,
      { 'common.glsl': commonGlsl },
      defines,
    );

    // 1. Build 3 layered parabolic curtain ribbons per waterfall tier
    const verts: number[] = [];
    const indices: number[] = [];
    const uSegs = 18;
    const vSegs = 16;

    for (const tier of WATERFALL_TIERS) {
      const dx = tier.bottom[0] - tier.top[0];
      const dz = tier.bottom[2] - tier.top[2];
      const hLen = Math.max(1, Math.hypot(dx, dz));
      const fwdX = dx / hLen;
      const fwdZ = dz / hLen;
      const rightX = -fwdZ;
      const rightZ = fwdX;

      for (let layer = 0; layer < 3; layer++) {
        const baseV = verts.length / 10;
        const layerWidth = tier.width * (1.0 + layer * 0.08);
        const layerPush = layer * 16.0;

        for (let iv = 0; iv <= vSegs; iv++) {
          const v = iv / vSegs;
          // Parabolic gravity curve: rapid drop after crest lip
          const parabolicX = lerp(tier.top[0], tier.bottom[0], Math.pow(v, 0.85));
          const parabolicZ = lerp(tier.top[2], tier.bottom[2], Math.pow(v, 0.85));
          const parabolicY = lerp(tier.top[1], tier.bottom[1], v * (0.35 + 0.65 * v));
          const bulge = Math.sin(v * Math.PI) * tier.arcOut + layerPush;

          const widthFlare = lerp(0.88, 1.24, v) * layerWidth;

          for (let iu = 0; iu <= uSegs; iu++) {
            const u = iu / uSegs;
            const side = (u - 0.5) * widthFlare;
            const curveDepth = (1.0 - Math.abs(u - 0.5) * 2.0) * 14.0;
            const px = parabolicX + rightX * side + fwdX * (bulge + curveDepth);
            const pz = parabolicZ + rightZ * side + fwdZ * (bulge + curveDepth);
            const py = parabolicY;

            const n = vec3Norm([fwdX, 0.25, fwdZ]);
            verts.push(px, py, pz, u, v, layer, 0.0, n[0], n[1], n[2]);
          }
        }

        const rowStride = uSegs + 1;
        for (let iv = 0; iv < vSegs; iv++) {
          for (let iu = 0; iu < uSegs; iu++) {
            const a = baseV + iv * rowStride + iu;
            const b = a + 1;
            const c = a + rowStride;
            const d = c + 1;
            indices.push(a, c, b, b, c, d);
          }
        }
      }
    }

    const curtainVao = gl.createVertexArray();
    const curtainVbo = gl.createBuffer();
    const curtainIbo = gl.createBuffer();
    if (!curtainVao || !curtainVbo || !curtainIbo) throw new Error('Unable to allocate waterfall buffers');

    gl.bindVertexArray(curtainVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, curtainVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);

    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 40, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 40, 28);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, curtainIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(indices), gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    this.curtainVao = curtainVao;
    this.curtainIndexCount = indices.length;
    this.curtainTriCount = indices.length / 3;

    // 2. Build instanced soft mist/spray plumes at tier impact ledges & plunge pools
    const rng = mulberry32(82173);
    const mistData: number[] = []; // center(3), radius, phase, heightNorm, isMist=1.0
    for (const tier of WATERFALL_TIERS) {
      const count = tier.width > 200 ? 14 : 9;
      for (let i = 0; i < count; i++) {
        const t = 0.86 + rng() * 0.14;
        const cx = lerp(tier.top[0], tier.bottom[0], t) + (rng() - 0.5) * tier.width * 1.1;
        const cz = lerp(tier.top[2], tier.bottom[2], t) + (rng() - 0.5) * tier.width * 0.7;
        const cy = tier.bottom[1] + 15 + rng() * 38;
        const radius = (48 + rng() * 64) * (tier.width / 220);
        mistData.push(cx, cy, cz, radius, rng(), 1.0 - t, 1.0);
      }
    }

    const quadVerts = new Float32Array([
      -1, -1, 0,
       1, -1, 0,
      -1,  1, 0,
       1,  1, 0,
    ]);

    const mistVao = gl.createVertexArray();
    const quadVbo = gl.createBuffer();
    const instVbo = gl.createBuffer();
    if (!mistVao || !quadVbo || !instVbo) throw new Error('Unable to allocate waterfall mist buffers');

    gl.bindVertexArray(mistVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mistData), gl.STATIC_DRAW);
    // location 2 = aNormal (world center)
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 28, 0);
    gl.vertexAttribDivisor(2, 1);
    // location 1 = aParams (radius, phase, heightNorm, 1.0)
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    gl.vertexAttribDivisor(1, 1);

    gl.bindVertexArray(null);

    this.mistVao = mistVao;
    this.mistInstanceCount = mistData.length / 7;
  }

  public render(
    gl: WebGL2RenderingContext,
    viewProj: Float32Array,
    camRight: Vec3,
    camUp: Vec3,
    bgDepthTex: WebGLTexture,
    vpWidth: number,
    vpHeight: number,
    near: number,
    far: number,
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
    setUniform3f(gl, this.program, 'uCamRight', camRight[0], camRight[1], camRight[2]);
    setUniform3f(gl, this.program, 'uCamUp', camUp[0], camUp[1], camUp[2]);
    setUniform2f(gl, this.program, 'uViewportSize', vpWidth, vpHeight);
    setUniform1f(gl, this.program, 'uNear', near);
    setUniform1f(gl, this.program, 'uFar', far);

    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, bgDepthTex);
    setUniform1i(gl, this.program, 'uBgDepthTex', 5);

    // Draw falling water sheets
    gl.bindVertexArray(this.curtainVao);
    gl.drawElements(gl.TRIANGLES, this.curtainIndexCount, gl.UNSIGNED_INT, 0);
    profiler.recordDraw(this.curtainTriCount);

    // Draw instanced volumetric spray & mist plumes
    gl.bindVertexArray(this.mistVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.mistInstanceCount);
    profiler.recordDraw(this.mistInstanceCount * 2);

    gl.bindVertexArray(null);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
