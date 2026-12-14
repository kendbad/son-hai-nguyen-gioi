export interface GLCapabilities {
  colorBufferFloat: boolean;
  colorBufferHalfFloat: boolean;
  floatLinear: boolean;
  maxTextureSize: number;
  rendererName: string;
  isSoftwareRenderer: boolean;
}

export interface ShaderProgram {
  program: WebGLProgram;
  uniforms: Map<string, WebGLUniformLocation | null>;
  name: string;
}

export interface HdrFramebuffer {
  fbo: WebGLFramebuffer;
  colorTex: WebGLTexture;
  depthTex: WebGLTexture;
  width: number;
  height: number;
}

export interface PostFramebuffer {
  fbo: WebGLFramebuffer;
  colorTex: WebGLTexture;
  width: number;
  height: number;
}

export function createWebGL2Context(canvas: HTMLCanvasElement): {
  gl: WebGL2RenderingContext;
  caps: GLCapabilities;
} {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: true,
    stencil: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });

  if (!gl) {
    throw new Error('WebGL2 is unavailable on this browser or device.');
  }

  const colorBufferFloat = Boolean(gl.getExtension('EXT_color_buffer_float'));
  const colorBufferHalfFloat = Boolean(
    colorBufferFloat || gl.getExtension('EXT_color_buffer_half_float'),
  );
  const floatLinear = Boolean(gl.getExtension('OES_texture_float_linear'));
  gl.getExtension('OES_texture_half_float_linear');

  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const rendererName = dbg
    ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
    : String(gl.getParameter(gl.RENDERER));

  const isSoftwareRenderer = /swiftshader|llvmpipe|software|microsoft basic/i.test(rendererName);
  const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096;

  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);

  return {
    gl,
    caps: {
      colorBufferFloat,
      colorBufferHalfFloat,
      floatLinear,
      maxTextureSize,
      rendererName,
      isSoftwareRenderer,
    },
  };
}

function preprocessShader(
  source: string,
  includes: Record<string, string>,
  seen = new Set<string>(),
): string {
  return source.replace(/^\s*#include\s+"([^"]+)"\s*$/gm, (_, name: string) => {
    const chunk = includes[name];
    if (chunk === undefined) {
      throw new Error(`Missing shader include "${name}"`);
    }
    if (seen.has(name)) {
      return `// already included ${name}`;
    }
    seen.add(name);
    return preprocessShader(chunk, includes, seen);
  });
}

function compileStage(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
  label: string,
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error(`Unable to allocate shader for ${label}`);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? 'unknown compile error';
    const numbered = source
      .split('\n')
      .map((line, i) => `${String(i + 1).padStart(4, ' ')}: ${line}`)
      .slice(0, 140)
      .join('\n');
    gl.deleteShader(shader);
    throw new Error(`Shader compile error in ${label}:\n${log}\n---\n${numbered}`);
  }
  return shader;
}

export function buildProgram(
  gl: WebGL2RenderingContext,
  name: string,
  vertexSrc: string,
  fragmentSrc: string,
  includes: Record<string, string> = {},
  defines: string[] = [],
): ShaderProgram {
  const defineHeader = defines.map((d) => `#define ${d}`).join('\n');
  const injectDefines = (src: string) => {
    const trimmed = src.trimStart();
    if (trimmed.startsWith('#version')) {
      const nl = trimmed.indexOf('\n');
      const versionLine = trimmed.slice(0, nl + 1);
      const rest = trimmed.slice(nl + 1);
      return `${versionLine}${defineHeader ? `${defineHeader}\n` : ''}${rest}`;
    }
    return `#version 300 es\n${defineHeader ? `${defineHeader}\n` : ''}${trimmed}`;
  };

  const vsCode = preprocessShader(injectDefines(vertexSrc), includes, new Set());
  const fsCode = preprocessShader(injectDefines(fragmentSrc), includes, new Set());

  const vs = compileStage(gl, gl.VERTEX_SHADER, vsCode, `${name}.vert`);
  const fs = compileStage(gl, gl.FRAGMENT_SHADER, fsCode, `${name}.frag`);

  const program = gl.createProgram();
  if (!program) throw new Error(`Unable to create program ${name}`);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);

  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) ?? 'unknown link error';
    gl.deleteProgram(program);
    throw new Error(`Program link error in ${name}:\n${log}`);
  }

  return {
    program,
    uniforms: new Map(),
    name,
  };
}

export function getUniform(
  gl: WebGL2RenderingContext,
  prog: ShaderProgram,
  name: string,
): WebGLUniformLocation | null {
  let loc = prog.uniforms.get(name);
  if (loc === undefined) {
    loc = gl.getUniformLocation(prog.program, name);
    prog.uniforms.set(name, loc);
  }
  return loc;
}

export function setUniform1f(
  gl: WebGL2RenderingContext,
  prog: ShaderProgram,
  name: string,
  x: number,
): void {
  const loc = getUniform(gl, prog, name);
  if (loc !== null) gl.uniform1f(loc, x);
}

export function setUniform1i(
  gl: WebGL2RenderingContext,
  prog: ShaderProgram,
  name: string,
  x: number,
): void {
  const loc = getUniform(gl, prog, name);
  if (loc !== null) gl.uniform1i(loc, x);
}

export function setUniform2f(
  gl: WebGL2RenderingContext,
  prog: ShaderProgram,
  name: string,
  x: number,
  y: number,
): void {
  const loc = getUniform(gl, prog, name);
  if (loc !== null) gl.uniform2f(loc, x, y);
}

export function setUniform3f(
  gl: WebGL2RenderingContext,
  prog: ShaderProgram,
  name: string,
  x: number,
  y: number,
  z: number,
): void {
  const loc = getUniform(gl, prog, name);
  if (loc !== null) gl.uniform3f(loc, x, y, z);
}

export function setUniform4f(
  gl: WebGL2RenderingContext,
  prog: ShaderProgram,
  name: string,
  x: number,
  y: number,
  z: number,
  w: number,
): void {
  const loc = getUniform(gl, prog, name);
  if (loc !== null) gl.uniform4f(loc, x, y, z, w);
}

export function setUniformMat4(
  gl: WebGL2RenderingContext,
  prog: ShaderProgram,
  name: string,
  mat: Float32Array,
): void {
  const loc = getUniform(gl, prog, name);
  if (loc !== null) gl.uniformMatrix4fv(loc, false, mat);
}

export function createHdrFramebuffer(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  useFloat16: boolean,
): HdrFramebuffer {
  const fbo = gl.createFramebuffer();
  const colorTex = gl.createTexture();
  const depthTex = gl.createTexture();
  if (!fbo || !colorTex || !depthTex) {
    throw new Error('Failed to create HDR framebuffer resources');
  }

  gl.bindTexture(gl.TEXTURE_2D, colorTex);
  if (useFloat16) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
  } else {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  gl.bindTexture(gl.TEXTURE_2D, depthTex);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.DEPTH_COMPONENT24,
    width,
    height,
    0,
    gl.DEPTH_COMPONENT,
    gl.UNSIGNED_INT,
    null,
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colorTex, 0);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTex, 0);

  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);

  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error(`Incomplete HDR framebuffer status: 0x${status.toString(16)}`);
  }

  return { fbo, colorTex, depthTex, width, height };
}

export function createCopyDepthFramebuffer(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  useFloat16: boolean,
): PostFramebuffer {
  const fbo = gl.createFramebuffer();
  const colorTex = gl.createTexture();
  if (!fbo || !colorTex) throw new Error('Failed to create intermediate FBO');

  gl.bindTexture(gl.TEXTURE_2D, colorTex);
  if (useFloat16) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
  } else {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colorTex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);

  return { fbo, colorTex, width, height };
}

export function deleteHdrFramebuffer(gl: WebGL2RenderingContext, fb: HdrFramebuffer | null): void {
  if (!fb) return;
  gl.deleteTexture(fb.colorTex);
  gl.deleteTexture(fb.depthTex);
  gl.deleteFramebuffer(fb.fbo);
}

export function deletePostFramebuffer(gl: WebGL2RenderingContext, fb: PostFramebuffer | null): void {
  if (!fb) return;
  gl.deleteTexture(fb.colorTex);
  gl.deleteFramebuffer(fb.fbo);
}
