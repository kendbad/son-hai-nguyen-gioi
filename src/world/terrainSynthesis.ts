import {
  buildProgram,
  setUniform1f,
  setUniform1i,
  setUniform2f,
  type GLCapabilities,
} from '../core/gl';
import quadVertSrc from '../render/shaders/quad.vert.glsl?raw';
import terrainSynthFragSrc from '../render/shaders/terrainSynth.glsl?raw';
import { TerrainSampler } from './terrainSampler';
import { WORLD_SIZE } from './worldConfig';

export interface SynthesizedWorld {
  heightTex: WebGLTexture;
  normalAoTex: WebGLTexture;
  sampler: TerrainSampler;
  size: number;
  bakeMs: number;
}

function createSynthTarget(
  gl: WebGL2RenderingContext,
  size: number,
  useFloat32: boolean,
  linearFilter: boolean,
): { fbo: WebGLFramebuffer; tex: WebGLTexture } {
  const fbo = gl.createFramebuffer();
  const tex = gl.createTexture();
  if (!fbo || !tex) throw new Error('Unable to create terrain synthesis render target');

  gl.bindTexture(gl.TEXTURE_2D, tex);
  if (useFloat32) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, size, size, 0, gl.RGBA, gl.FLOAT, null);
  } else {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, size, size, 0, gl.RGBA, gl.HALF_FLOAT, null);
  }

  const filter = linearFilter ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);

  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    gl.deleteTexture(tex);
    gl.deleteFramebuffer(fbo);
    throw new Error(`Terrain synthesis FBO incomplete: 0x${status.toString(16)}`);
  }

  return { fbo, tex };
}

function halfToFloat(h: number): number {
  const s = (h & 0x8000) >> 15;
  const e = (h & 0x7c00) >> 10;
  const f = h & 0x03ff;
  if (e === 0) {
    return (s ? -1 : 1) * Math.pow(2, -14) * (f / Math.pow(2, 10));
  }
  if (e === 0x1f) {
    return f ? NaN : (s ? -1 : 1) * Infinity;
  }
  return (s ? -1 : 1) * Math.pow(2, e - 15) * (1 + f / Math.pow(2, 10));
}

export function synthesizePrimordialWorld(
  gl: WebGL2RenderingContext,
  caps: GLCapabilities,
): SynthesizedWorld {
  const t0 = performance.now();
  const isLowPerf = caps.isSoftwareRenderer || window.innerWidth < 768;
  const size = isLowPerf ? 512 : Math.min(1024, caps.maxTextureSize);
  const erosionIterations = isLowPerf ? 36 : 96;
  const erodeRate = isLowPerf ? 1.85 : 1.0;
  const useFloat32 = caps.colorBufferFloat;

  if (!caps.colorBufferFloat && !caps.colorBufferHalfFloat) {
    throw new Error('EXT_color_buffer_float / half_float is required to synthesize the primordial world.');
  }

  const prog = buildProgram(gl, 'terrainSynth', quadVertSrc, terrainSynthFragSrc);

  // Ping-pong targets use NEAREST during erosion and texelFetch in bicubic shaders
  const targetA = createSynthTarget(gl, size, useFloat32, false);
  const targetB = createSynthTarget(gl, size, useFloat32, false);

  const normalFbo = gl.createFramebuffer();
  const normalAoTex = gl.createTexture();
  if (!normalFbo || !normalAoTex) throw new Error('Unable to create normal+AO texture');
  gl.bindTexture(gl.TEXTURE_2D, normalAoTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, normalFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, normalAoTex, 0);

  const emptyVao = gl.createVertexArray();
  gl.bindVertexArray(emptyVao);

  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.disable(gl.BLEND);
  gl.viewport(0, 0, size, size);
  gl.useProgram(prog.program);
  setUniform2f(gl, prog, 'uTexelSize', 1 / size, 1 / size);
  setUniform1f(gl, prog, 'uWorldSize', WORLD_SIZE);
  setUniform1f(gl, prog, 'uErodeRate', erodeRate);
  setUniform1i(gl, prog, 'uPrevTex', 0);

  // Pass 0: Macro Tectonic Synthesis -> A
  gl.bindFramebuffer(gl.FRAMEBUFFER, targetA.fbo);
  setUniform1i(gl, prog, 'uMode', 0);
  setUniform1i(gl, prog, 'uIter', 0);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  // Pass 1: Ping-pong Hydraulic & Thermal Erosion
  let src = targetA;
  let dst = targetB;
  setUniform1i(gl, prog, 'uMode', 1);
  gl.activeTexture(gl.TEXTURE0);

  for (let i = 0; i < erosionIterations; i++) {
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    setUniform1i(gl, prog, 'uIter', i);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const tmp = src;
    src = dst;
    dst = tmp;
  }

  // Pass 2: Finalize normalized channels -> dst
  gl.bindTexture(gl.TEXTURE_2D, src.tex);
  gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
  setUniform1i(gl, prog, 'uMode', 2);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  // Read back heightfield for deterministic CPU queries (flora, landmarks, flight cushion)
  const floatData = new Float32Array(size * size * 4);
  if (useFloat32) {
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.FLOAT, floatData);
  } else {
    const halfBuf = new Uint16Array(size * size * 4);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.HALF_FLOAT, halfBuf);
    for (let i = 0; i < halfBuf.length; i++) {
      floatData[i] = halfToFloat(halfBuf[i]);
    }
  }

  // Pass 3: Compute macro Normal + Horizon AO -> normalAoTex
  gl.bindTexture(gl.TEXTURE_2D, dst.tex);
  gl.bindFramebuffer(gl.FRAMEBUFFER, normalFbo);
  setUniform1i(gl, prog, 'uMode', 3);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  // Set LINEAR filtering on final heightTex if supported (fallback NEAREST still works with bicubic texelFetch)
  gl.bindTexture(gl.TEXTURE_2D, dst.tex);
  const canLinear = !useFloat32 || caps.floatLinear;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, canLinear ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, canLinear ? gl.LINEAR : gl.NEAREST);

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.bindVertexArray(null);

  // Cleanup temporary FBOs and unused ping-pong texture
  gl.deleteFramebuffer(targetA.fbo);
  gl.deleteFramebuffer(targetB.fbo);
  gl.deleteFramebuffer(normalFbo);
  gl.deleteTexture(src.tex);
  gl.deleteVertexArray(emptyVao);
  gl.deleteProgram(prog.program);

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);

  const bakeMs = performance.now() - t0;
  return {
    heightTex: dst.tex,
    normalAoTex,
    sampler: new TerrainSampler(size, floatData),
    size,
    bakeMs,
  };
}
