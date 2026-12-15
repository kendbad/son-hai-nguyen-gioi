import {
  buildProgram,
  createHdrFramebuffer,
  createWebGL2Context,
  deleteHdrFramebuffer,
  setUniform1f,
  setUniform1i,
  setUniform2f,
  setUniform3f,
  setUniform4f,
  setUniformMat4,
  type GLCapabilities,
  type HdrFramebuffer,
  type ShaderProgram,
} from '../core/gl';
import {
  clamp,
  extractFrustum,
  mat4Invert,
  mat4LookDirAtOrigin,
  mat4Multiply,
  mat4Perspective,
  vec3Cross,
  vec3Norm,
  type Frustum,
  type Vec3,
} from '../core/math';
import { Profiler, QUALITY_PRESETS, type QualityPresetId } from '../core/profiler';
import { ForestStreamer } from '../world/flora/forestStreamer';
import { LandmarkRenderer } from '../world/geology/landmarks';
import { RiverAndLakeRenderer } from '../world/hydrology/rivers';
import { WaterfallRenderer } from '../world/hydrology/waterfalls';
import type { TerrainSampler } from '../world/terrainSampler';
import { synthesizePrimordialWorld, type SynthesizedWorld } from '../world/terrainSynthesis';
import { PLANET_RADIUS, WORLD_SIZE, type MoodId } from '../world/worldConfig';
import { computeSunDir, MOODS } from './atmosphere';
import { createClipmapMesh, type ClipmapMesh } from './clipmap';
import commonGlsl from './shaders/common.glsl?raw';
import oceanFragSrc from './shaders/ocean.frag.glsl?raw';
import oceanVertSrc from './shaders/ocean.vert.glsl?raw';
import postFragSrc from './shaders/post.glsl?raw';
import quadVertSrc from './shaders/quad.vert.glsl?raw';
import skyFragSrc from './shaders/sky.glsl?raw';
import terrainFragSrc from './shaders/terrain.frag.glsl?raw';
import terrainVertSrc from './shaders/terrain.vert.glsl?raw';

export interface CameraState {
  pos: Vec3;
  yaw: number;
  pitch: number;
  roll: number;
  fovDeg: number;
}

export class WorldRenderer {
  public readonly gl: WebGL2RenderingContext;
  public readonly caps: GLCapabilities;
  public readonly world: SynthesizedWorld;
  public readonly sampler: TerrainSampler;
  public readonly profiler = new Profiler();

  private readonly emptyVao: WebGLVertexArrayObject;
  private readonly skyProg: ShaderProgram;
  private readonly terrainProg: ShaderProgram;
  private readonly oceanProg: ShaderProgram;
  private readonly postProg: ShaderProgram;

  private readonly terrainClipmap: ClipmapMesh;
  private readonly oceanClipmap: ClipmapMesh;
  private readonly landmarks: LandmarkRenderer;
  private readonly rivers: RiverAndLakeRenderer;
  private readonly waterfalls: WaterfallRenderer;
  private readonly forest: ForestStreamer;

  private hdrFbo: HdrFramebuffer | null = null;
  private bgFbo: HdrFramebuffer | null = null;

  private moodId: MoodId = 'golden';
  private qualityId: QualityPresetId = 2;

  private readonly viewMat = new Float32Array(16);
  private readonly projMat = new Float32Array(16);
  private readonly viewProjMat = new Float32Array(16);
  private readonly invViewProjMat = new Float32Array(16);
  private readonly frustum: Frustum = { planes: new Float32Array(24) };

  private currentCamPos: Vec3 = [0, 500, 0];
  private currentSunDir: Vec3 = [0, 0.5, -0.8];
  private currentTime = 0;

  constructor(
    canvas: HTMLCanvasElement,
    onProgress?: (status: string, pct: number) => void,
  ) {
    onProgress?.('Khởi tạo bộ dựng hình WebGL2...', 12);
    const { gl, caps } = createWebGL2Context(canvas);
    this.gl = gl;
    this.caps = caps;
    this.profiler.rendererName = caps.rendererName;
    this.profiler.isSoftwareRenderer = caps.isSoftwareRenderer;

    // Default to Medium quality on mobile/software rasterizer for smooth responsiveness
    if (caps.isSoftwareRenderer || window.innerWidth < 768) {
      this.qualityId = 1;
    }

    onProgress?.('Kiến tạo địa tầng & xói mòn thủy lực nguyên thủy...', 30);
    this.world = synthesizePrimordialWorld(gl, caps);
    this.sampler = this.world.sampler;
    this.profiler.bakeMs = this.world.bakeMs;

    const defines = caps.floatLinear ? ['HAS_FLOAT_LINEAR'] : [];
    const includes = { 'common.glsl': commonGlsl };

    onProgress?.('Biên dịch hệ thống khí quyển, địa chất & đại dương...', 55);
    const compileStart = performance.now();

    const emptyVao = gl.createVertexArray();
    if (!emptyVao) throw new Error('Unable to create fullscreen VAO');
    this.emptyVao = emptyVao;

    this.skyProg = buildProgram(gl, 'sky', quadVertSrc, skyFragSrc, includes, defines);
    this.terrainProg = buildProgram(gl, 'terrain', terrainVertSrc, terrainFragSrc, includes, defines);
    this.oceanProg = buildProgram(gl, 'ocean', oceanVertSrc, oceanFragSrc, includes, defines);
    this.postProg = buildProgram(gl, 'post', quadVertSrc, postFragSrc, includes, defines);

    this.terrainClipmap = createClipmapMesh(gl, 64, 12);
    this.oceanClipmap = createClipmapMesh(gl, 64, 11);

    onProgress?.('Điêu khắc vòm đá, hải trụ, thác nước & rừng cổ sơ...', 78);
    this.landmarks = new LandmarkRenderer(gl, this.sampler, defines);
    this.rivers = new RiverAndLakeRenderer(gl, this.sampler, defines);
    this.waterfalls = new WaterfallRenderer(gl, defines);
    this.forest = new ForestStreamer(gl, defines);

    this.profiler.compileMs = performance.now() - compileStart;
    onProgress?.('Hoàn tất khai mở Sơn Hải Nguyên Giới', 100);
  }

  public setMood(moodId: MoodId): void {
    this.moodId = moodId;
  }

  public getMood(): MoodId {
    return this.moodId;
  }

  public setQuality(qualityId: QualityPresetId): void {
    this.qualityId = qualityId;
  }

  public getQuality(): QualityPresetId {
    return this.qualityId;
  }

  private ensureFramebuffers(cssWidth: number, cssHeight: number, dpr: number): {
    rw: number;
    rh: number;
    hdr: HdrFramebuffer;
    bg: HdrFramebuffer;
  } {
    const preset = QUALITY_PRESETS[this.qualityId];
    const effectiveDpr = Math.min(dpr, 2.0) * preset.renderScale;
    const rw = Math.max(320, Math.round(cssWidth * effectiveDpr));
    const rh = Math.max(180, Math.round(cssHeight * effectiveDpr));

    if (!this.hdrFbo || this.hdrFbo.width !== rw || this.hdrFbo.height !== rh) {
      deleteHdrFramebuffer(this.gl, this.hdrFbo);
      deleteHdrFramebuffer(this.gl, this.bgFbo);
      const useFloat16 = this.caps.colorBufferHalfFloat;
      this.hdrFbo = createHdrFramebuffer(this.gl, rw, rh, useFloat16);
      this.bgFbo = createHdrFramebuffer(this.gl, rw, rh, useFloat16);
    }

    this.profiler.renderWidth = rw;
    this.profiler.renderHeight = rh;
    return { rw, rh, hdr: this.hdrFbo, bg: this.bgFbo! };
  }

  private bindCommonUniforms = (prog: ShaderProgram): void => {
    const gl = this.gl;
    const mood = MOODS[this.moodId];
    const quality = QUALITY_PRESETS[this.qualityId];

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.world.heightTex);
    setUniform1i(gl, prog, 'uWorldHeightTex', 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.world.normalAoTex);
    setUniform1i(gl, prog, 'uWorldNormalAoTex', 1);

    setUniform3f(gl, prog, 'uCamPos', this.currentCamPos[0], this.currentCamPos[1], this.currentCamPos[2]);
    setUniform3f(gl, prog, 'uSunDir', this.currentSunDir[0], this.currentSunDir[1], this.currentSunDir[2]);
    setUniform3f(gl, prog, 'uSunColor', mood.sunColor[0], mood.sunColor[1], mood.sunColor[2]);
    setUniform1f(gl, prog, 'uSunIntensity', mood.sunIntensity);
    setUniform3f(gl, prog, 'uSkyZenith', mood.skyZenithColor[0], mood.skyZenithColor[1], mood.skyZenithColor[2]);
    setUniform3f(gl, prog, 'uSkyHorizon', mood.skyHorizonColor[0], mood.skyHorizonColor[1], mood.skyHorizonColor[2]);
    setUniform3f(gl, prog, 'uGroundAmbient', mood.groundAmbientColor[0], mood.groundAmbientColor[1], mood.groundAmbientColor[2]);
    setUniform3f(gl, prog, 'uCloudTint', mood.cloudTint[0], mood.cloudTint[1], mood.cloudTint[2]);

    setUniform4f(
      gl,
      prog,
      'uCloudParams',
      mood.cloudCoverage,
      mood.cloudDensity,
      mood.cloudAltitude,
      mood.cloudThickness,
    );
    setUniform4f(
      gl,
      prog,
      'uCloudSeaParams',
      mood.cloudSeaDensity,
      mood.cloudSeaAltitude,
      mood.seaFogDensity,
      mood.fogDensity,
    );
    setUniform4f(
      gl,
      prog,
      'uWindParams',
      mood.windDir[0],
      mood.windDir[1],
      mood.windSpeed,
      mood.waveScale,
    );

    setUniform1f(gl, prog, 'uTime', this.currentTime);
    setUniform1f(gl, prog, 'uWorldSize', WORLD_SIZE);
    setUniform1f(gl, prog, 'uWorldTexSize', this.world.size);
    setUniform1f(gl, prog, 'uPlanetRadius', PLANET_RADIUS);
    setUniform1i(gl, prog, 'uShadowSteps', quality.shadowSteps);
    setUniform1i(gl, prog, 'uCloudSteps', quality.cloudSteps);
  };

  public renderFrame(
    cam: CameraState,
    timeSec: number,
    canvas: HTMLCanvasElement,
    frameIntervalMs?: number,
  ): void {
    const t0 = performance.now();
    const gl = this.gl;
    this.profiler.beginFrame();

    const cssW = Math.max(320, canvas.clientWidth || window.innerWidth);
    const cssH = Math.max(180, canvas.clientHeight || window.innerHeight);
    const dpr = window.devicePixelRatio || 1;
    const { rw, rh, hdr, bg } = this.ensureFramebuffers(cssW, cssH, dpr);

    // Ensure backing canvas matches display pixels cleanly (at most 2x dpr)
    const displayW = Math.round(cssW * Math.min(dpr, 2.0));
    const displayH = Math.round(cssH * Math.min(dpr, 2.0));
    if (canvas.width !== displayW || canvas.height !== displayH) {
      canvas.width = displayW;
      canvas.height = displayH;
    }

    this.currentCamPos = cam.pos;
    this.currentTime = timeSec;
    const mood = MOODS[this.moodId];
    this.currentSunDir = computeSunDir(mood);

    // Compute camera basis vectors including subtle roll bank
    const cp = Math.cos(cam.pitch);
    const sp = Math.sin(cam.pitch);
    const sy = Math.sin(cam.yaw);
    const cy = Math.cos(cam.yaw);
    const forward: Vec3 = [sy * cp, sp, -cy * cp];

    const baseRight = vec3Norm(vec3Cross(forward, [0, 1, 0]));
    const baseUp = vec3Cross(baseRight, forward);
    const cr = Math.cos(cam.roll);
    const sr = Math.sin(cam.roll);
    const camRight: Vec3 = [
      baseRight[0] * cr + baseUp[0] * sr,
      baseRight[1] * cr + baseUp[1] * sr,
      baseRight[2] * cr + baseUp[2] * sr,
    ];
    const camUp = vec3Norm(vec3Cross(camRight, forward));

    // Adaptive near plane preserves 24-bit depth accuracy near water/cliffs & at 4 km altitude
    const groundY = this.sampler.sampleHeight(cam.pos[0], cam.pos[2]);
    const terrainClearance = Math.max(4, Math.abs(cam.pos[1] - groundY));
    const surfaceClearance = Math.max(3, Math.abs(cam.pos[1]));
    const clearance = Math.min(terrainClearance, surfaceClearance);
    const near = clamp(clearance * 0.14, 1.8, 18.0);
    const far = 360_000.0;

    mat4LookDirAtOrigin(forward, camUp, this.viewMat);
    mat4Perspective((cam.fovDeg * Math.PI) / 180, rw / rh, near, far, this.projMat);
    mat4Multiply(this.projMat, this.viewMat, this.viewProjMat);
    mat4Invert(this.viewProjMat, this.invViewProjMat);
    extractFrustum(this.viewProjMat, this.frustum);

    // =======================================================
    // PASS 1: Sky & Volumetric Clouds -> HDR FBO
    // =======================================================
    gl.bindFramebuffer(gl.FRAMEBUFFER, hdr.fbo);
    gl.viewport(0, 0, rw, rh);
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 1);
    gl.clearDepth(1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.skyProg.program);
    this.bindCommonUniforms(this.skyProg);
    setUniformMat4(gl, this.skyProg, 'uInvViewProj', this.invViewProjMat);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.profiler.recordDraw(2);

    // =======================================================
    // PASS 2: Opaque Terrain, Sculpted Landmarks & Forests
    // =======================================================
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    // 2a. Clipmap Terrain
    gl.useProgram(this.terrainProg.program);
    this.bindCommonUniforms(this.terrainProg);
    setUniformMat4(gl, this.terrainProg, 'uViewProj', this.viewProjMat);
    setUniform1f(gl, this.terrainProg, 'uBaseStep', 2.0);
    setUniform1f(gl, this.terrainProg, 'uMaxRing', this.terrainClipmap.rings - 1);
    gl.bindVertexArray(this.terrainClipmap.vao);
    gl.drawElements(gl.TRIANGLES, this.terrainClipmap.indexCount, gl.UNSIGNED_INT, 0);
    this.profiler.recordDraw(this.terrainClipmap.triangleCount);
    gl.bindVertexArray(null);

    // 2b. 3D Sculpted Landmarks
    this.landmarks.render(
      gl,
      this.viewProjMat,
      this.frustum,
      cam.pos,
      this.bindCommonUniforms,
      this.profiler,
    );

    // 2c. Spatial Chunked Primordial Forests
    this.forest.render(
      gl,
      this.viewProjMat,
      this.frustum,
      cam.pos,
      this.sampler,
      QUALITY_PRESETS[this.qualityId],
      this.bindCommonUniforms,
      this.profiler,
    );

    // =======================================================
    // Copy Opaque Color + Depth to bgFbo for Ocean Refraction & Soft Mist
    // =======================================================
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, hdr.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, bg.fbo);
    gl.blitFramebuffer(0, 0, rw, rh, 0, 0, rw, rh, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.blitFramebuffer(0, 0, rw, rh, 0, 0, rw, rh, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, hdr.fbo);

    // =======================================================
    // PASS 3: Rivers, Elevated Lakes & Primordial Ocean
    // =======================================================
    this.rivers.render(gl, this.viewProjMat, this.bindCommonUniforms, this.profiler);

    // Ocean Clipmap (disable cull face so underwater surface renders Snell's window cleanly)
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.oceanProg.program);
    this.bindCommonUniforms(this.oceanProg);
    setUniformMat4(gl, this.oceanProg, 'uViewProj', this.viewProjMat);
    setUniform1f(gl, this.oceanProg, 'uBaseStep', 1.2);
    setUniform1f(gl, this.oceanProg, 'uMaxRing', this.oceanClipmap.rings - 1);
    setUniform2f(gl, this.oceanProg, 'uViewportSize', rw, rh);
    setUniform1f(gl, this.oceanProg, 'uNear', near);
    setUniform1f(gl, this.oceanProg, 'uFar', far);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, bg.colorTex);
    setUniform1i(gl, this.oceanProg, 'uBgColorTex', 3);

    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, bg.depthTex);
    setUniform1i(gl, this.oceanProg, 'uBgDepthTex', 4);

    gl.bindVertexArray(this.oceanClipmap.vao);
    gl.drawElements(gl.TRIANGLES, this.oceanClipmap.indexCount, gl.UNSIGNED_INT, 0);
    this.profiler.recordDraw(this.oceanClipmap.triangleCount);
    gl.bindVertexArray(null);
    gl.enable(gl.CULL_FACE);

    // Copy updated depth (including ocean water surface) to bg.depthTex for waterfall mist soft fade
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, hdr.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, bg.fbo);
    gl.blitFramebuffer(0, 0, rw, rh, 0, 0, rw, rh, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, hdr.fbo);

    // =======================================================
    // PASS 4: Volumetric Waterfalls & Billowing Spray Plumes
    // =======================================================
    this.waterfalls.render(
      gl,
      this.viewProjMat,
      camRight,
      camUp,
      bg.depthTex,
      rw,
      rh,
      near,
      far,
      this.bindCommonUniforms,
      this.profiler,
    );

    // =======================================================
    // PASS 5: Post-Process (Cloud Sea, Underwater God-Rays, Bloom, ACES)
    // =======================================================
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, displayW, displayH);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);

    gl.useProgram(this.postProg.program);
    this.bindCommonUniforms(this.postProg);
    setUniformMat4(gl, this.postProg, 'uInvViewProj', this.invViewProjMat);
    setUniformMat4(gl, this.postProg, 'uViewProj', this.viewProjMat);
    setUniform2f(gl, this.postProg, 'uViewportSize', rw, rh);
    setUniform1f(gl, this.postProg, 'uNear', near);
    setUniform1f(gl, this.postProg, 'uFar', far);
    setUniform1f(gl, this.postProg, 'uExposure', mood.exposure);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, hdr.colorTex);
    setUniform1i(gl, this.postProg, 'uSceneColorTex', 3);

    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, hdr.depthTex);
    setUniform1i(gl, this.postProg, 'uSceneDepthTex', 4);

    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.profiler.recordDraw(2);
    gl.bindVertexArray(null);

    this.profiler.endFrame(performance.now() - t0, frameIntervalMs);
  }
}
