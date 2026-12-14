import { clamp, mulberry32, vec3Cross, vec3Norm, vec3Sub, type Vec3 } from '../../core/math';

export interface TreeGeometry {
  vao: WebGLVertexArrayObject;
  vbo: WebGLBuffer;
  ibo: WebGLBuffer;
  instVbo: WebGLBuffer;
  indexCount: number;
  triangleCount: number;
}

/**
 * Generates an organic, asymmetric gnarled ancient mountain conifer / cypress mesh.
 * NOT a toy cone: builds a curved tapering trunk plus windswept irregular layered bough tiers
 * with vertex normal shading, bark vs foliage material flag, and canopy interior AO.
 * Vertex layout (8 floats): px, py, pz, nx, ny, nz, ao, isFoliage (0=bark, 1=needles).
 */
export function buildAncientTreeGeometry(
  gl: WebGL2RenderingContext,
  highDetail: boolean,
): TreeGeometry {
  const rng = mulberry32(highDetail ? 4019 : 9907);
  const pos: number[] = [];
  const aoAttr: number[] = [];
  const matAttr: number[] = [];
  const indices: number[] = [];

  const pushTriMesh = (
    verts: Vec3[],
    tris: number[],
    aos: number[],
    isFoliage: number,
  ) => {
    const base = pos.length / 3;
    for (let i = 0; i < verts.length; i++) {
      pos.push(verts[i][0], verts[i][1], verts[i][2]);
      aoAttr.push(aos[i]);
      matAttr.push(isFoliage);
    }
    for (const idx of tris) indices.push(base + idx);
  };

  // 1. Gnarled leaning trunk (height 0 .. 0.92)
  const trunkSegs = highDetail ? 6 : 4;
  const trunkRings = highDetail ? 5 : 3;
  const trunkVerts: Vec3[] = [];
  const trunkAos: number[] = [];
  const trunkTris: number[] = [];
  const leanX = 0.045;
  const leanZ = -0.025;

  for (let r = 0; r < trunkRings; r++) {
    const t = r / (trunkRings - 1);
    const y = -0.08 + t * 0.92;
    const rad = (1 - t * 0.78) * 0.068;
    const cx = Math.sin(t * 2.4) * leanX;
    const cz = Math.cos(t * 2.0) * leanZ - leanZ;

    for (let s = 0; s < trunkSegs; s++) {
      const a = (s / trunkSegs) * Math.PI * 2;
      trunkVerts.push([cx + Math.cos(a) * rad, y, cz + Math.sin(a) * rad]);
      trunkAos.push(0.45 + 0.3 * (1 - t));
    }
  }
  for (let r = 0; r < trunkRings - 1; r++) {
    for (let s = 0; s < trunkSegs; s++) {
      const s1 = (s + 1) % trunkSegs;
      const a = r * trunkSegs + s;
      const b = r * trunkSegs + s1;
      const c = (r + 1) * trunkSegs + s;
      const d = (r + 1) * trunkSegs + s1;
      trunkTris.push(a, c, b, b, c, d);
    }
  }
  pushTriMesh(trunkVerts, trunkTris, trunkAos, 0.0);

  // 2. Organic asymmetric multi-lobed sweeping bough pads (tall mountain conifer silhouette)
  const tierCount = highDetail ? 7 : 4;
  for (let tier = 0; tier < tierCount; tier++) {
    const u = tier / (tierCount - 1);
    const baseH = 0.28 + u * 0.68;
    const lobeCount = highDetail ? (tier === tierCount - 1 ? 1 : 3) : 1;

    for (let lobe = 0; lobe < lobeCount; lobe++) {
      const boughAng = lobe * ((Math.PI * 2) / lobeCount) + tier * 1.15 + (rng() - 0.5) * 0.5;
      const reach = lobeCount === 1 ? 0.015 : (0.08 + (1 - u) * 0.11);
      const cx = Math.sin(u * 2.4) * leanX + Math.cos(boughAng) * reach;
      const cz = Math.cos(u * 2.0) * leanZ - leanZ + Math.sin(boughAng) * reach;
      const cy = baseH + (rng() - 0.5) * 0.04;

      const radX = (0.24 - u * 0.14) * (0.85 + rng() * 0.3);
      const radY = (0.10 - u * 0.025) * (highDetail ? 1.0 : 1.3);

      const segs = highDetail ? 9 : 6;
      const vList: Vec3[] = [];
      const aList: number[] = [];
      const tList: number[] = [];

      // Center crown apex & recessed shadowed underside center
      vList.push([cx, cy + radY * 0.85, cz]);
      aList.push(0.98);
      vList.push([cx, cy - radY * 0.45, cz]);
      aList.push(0.28);

      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const ragged = 0.72 + 0.45 * (0.5 + 0.5 * Math.sin(a * 3.0 + tier * 2.1 + lobe)) + rng() * 0.18;
        const droop = -radY * (0.35 + rng() * 0.3);
        vList.push([
          cx + Math.cos(a) * radX * ragged,
          cy + droop,
          cz + Math.sin(a) * radX * ragged,
        ]);
        aList.push(0.68 + 0.28 * u);
      }

      for (let s = 0; s < segs; s++) {
        const s1 = (s + 1) % segs;
        const p0 = 2 + s;
        const p1 = 2 + s1;
        tList.push(0, p1, p0); // Top sunlit needles
        tList.push(1, p0, p1); // Underside shaded boughs
      }
      pushTriMesh(vList, tList, aList, 1.0);
    }
  }

  // Compute smooth normals across triangles
  const vertCount = pos.length / 3;
  const normals = new Float32Array(vertCount * 3);
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 3;
    const i1 = indices[i + 1] * 3;
    const i2 = indices[i + 2] * 3;
    const p0: Vec3 = [pos[i0], pos[i0 + 1], pos[i0 + 2]];
    const p1: Vec3 = [pos[i1], pos[i1 + 1], pos[i1 + 2]];
    const p2: Vec3 = [pos[i2], pos[i2 + 1], pos[i2 + 2]];
    const n = vec3Cross(vec3Sub(p1, p0), vec3Sub(p2, p0));
    normals[i0] += n[0]; normals[i0 + 1] += n[1]; normals[i0 + 2] += n[2];
    normals[i1] += n[0]; normals[i1 + 1] += n[1]; normals[i1 + 2] += n[2];
    normals[i2] += n[0]; normals[i2 + 1] += n[1]; normals[i2 + 2] += n[2];
  }

  const interleaved = new Float32Array(vertCount * 8);
  for (let v = 0; v < vertCount; v++) {
    const n = vec3Norm([normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]]);
    const o = v * 8;
    interleaved[o] = pos[v * 3];
    interleaved[o + 1] = pos[v * 3 + 1];
    interleaved[o + 2] = pos[v * 3 + 2];
    interleaved[o + 3] = n[0];
    interleaved[o + 4] = n[1];
    interleaved[o + 5] = n[2];
    interleaved[o + 6] = clamp(aoAttr[v], 0.2, 1.0);
    interleaved[o + 7] = matAttr[v];
  }

  const vao = gl.createVertexArray();
  const vbo = gl.createBuffer();
  const ibo = gl.createBuffer();
  const instVbo = gl.createBuffer();
  if (!vao || !vbo || !ibo || !instVbo) {
    throw new Error('Unable to allocate tree geometry buffers');
  }

  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, interleaved, gl.STATIC_DRAW);

  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24); // x = ao, y = isFoliage

  // Per-instance attributes:
  // loc 3: vec4(x, z, scaleH, scaleR)
  // loc 4: vec4(yaw, hueShift, seed, 0)
  gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, 0);
  gl.vertexAttribDivisor(3, 1);

  gl.enableVertexAttribArray(4);
  gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 16);
  gl.vertexAttribDivisor(4, 1);

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  return {
    vao,
    vbo,
    ibo,
    instVbo,
    indexCount: indices.length,
    triangleCount: indices.length / 3,
  };
}
