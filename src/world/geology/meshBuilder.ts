import { clamp, vec3Cross, vec3Norm, vec3Sub, type Vec3 } from '../../core/math';

export interface SculptedMesh {
  vao: WebGLVertexArrayObject;
  vbo: WebGLBuffer;
  ibo: WebGLBuffer;
  indexCount: number;
  triangleCount: number;
  boundingRadius: number;
}

export type SdfFn = (x: number, y: number, z: number) => number;

/**
 * Generates a manifold, overhang-capable 3D rock mesh via Surface Nets from a bounded SDF.
 * Vertex layout (7 floats): px, py, pz, nx, ny, nz, cavityAo.
 */
export function buildSurfaceNetMesh(
  gl: WebGL2RenderingContext,
  sdf: SdfFn,
  boundsMin: Vec3,
  boundsMax: Vec3,
  gridRes: number,
): SculptedMesh {
  const N = gridRes;
  const N1 = N + 1;
  const sizeX = boundsMax[0] - boundsMin[0];
  const sizeY = boundsMax[1] - boundsMin[1];
  const sizeZ = boundsMax[2] - boundsMin[2];
  const dx = sizeX / N;
  const dy = sizeY / N;
  const dz = sizeZ / N;

  // Evaluate scalar field on (N+1)^3 corners
  const field = new Float32Array(N1 * N1 * N1);
  const idxCorner = (x: number, y: number, z: number) => (z * N1 + y) * N1 + x;

  for (let z = 0; z <= N; z++) {
    const wz = boundsMin[2] + z * dz;
    for (let y = 0; y <= N; y++) {
      const wy = boundsMin[1] + y * dy;
      for (let x = 0; x <= N; x++) {
        const wx = boundsMin[0] + x * dx;
        // Keep boundary outside (>= +epsilon) so meshes close cleanly
        const onBoundary = x === 0 || x === N || y === 0 || y === N || z === 0 || z === N;
        const val = sdf(wx, wy, wz);
        field[idxCorner(x, y, z)] = onBoundary ? Math.max(val, 0.04) : val;
      }
    }
  }

  // Cell vertices map (-1 = empty)
  const cellVert = new Int32Array(N * N * N).fill(-1);
  const idxCell = (x: number, y: number, z: number) => (z * N + y) * N + x;

  const positions: number[] = [];
  const edges: [number, number][] = [
    [0, 1], [2, 3], [4, 5], [6, 7],
    [0, 2], [1, 3], [4, 6], [5, 7],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];

  // Create one vertex per surface-crossing cell at average edge zero crossing
  for (let z = 0; z < N; z++) {
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const c = [
          field[idxCorner(x, y, z)],
          field[idxCorner(x + 1, y, z)],
          field[idxCorner(x, y + 1, z)],
          field[idxCorner(x + 1, y + 1, z)],
          field[idxCorner(x, y, z + 1)],
          field[idxCorner(x + 1, y, z + 1)],
          field[idxCorner(x, y + 1, z + 1)],
          field[idxCorner(x + 1, y + 1, z + 1)],
        ];

        let mask = 0;
        for (let i = 0; i < 8; i++) {
          if (c[i] < 0) mask |= 1 << i;
        }
        if (mask === 0 || mask === 255) continue;

        let sx = 0, sy = 0, sz = 0, hits = 0;
        for (const [a, b] of edges) {
          const va = c[a];
          const vb = c[b];
          if ((va < 0) === (vb < 0)) continue;
          const t = clamp(va / (va - vb), 0.05, 0.95);
          const ax = a & 1, ay = (a >> 1) & 1, az = (a >> 2) & 1;
          const bx = b & 1, by = (b >> 1) & 1, bz = (b >> 2) & 1;
          sx += ax + (bx - ax) * t;
          sy += ay + (by - ay) * t;
          sz += az + (bz - az) * t;
          hits += 1;
        }

        const vx = boundsMin[0] + (x + sx / hits) * dx;
        const vy = boundsMin[1] + (y + sy / hits) * dy;
        const vz = boundsMin[2] + (z + sz / hits) * dz;

        cellVert[idxCell(x, y, z)] = positions.length / 3;
        positions.push(vx, vy, vz);
      }
    }
  }

  const indices: number[] = [];

  // Emit quads for interior crossing grid edges
  for (let z = 1; z < N; z++) {
    for (let y = 1; y < N; y++) {
      for (let x = 1; x < N; x++) {
        const s0 = field[idxCorner(x, y, z)] < 0;

        // X-edge: (x, y, z) -> (x+1, y, z)
        if (x < N - 1) {
          const s1 = field[idxCorner(x + 1, y, z)] < 0;
          if (s0 !== s1) {
            const v0 = cellVert[idxCell(x, y - 1, z - 1)];
            const v1 = cellVert[idxCell(x, y, z - 1)];
            const v2 = cellVert[idxCell(x, y, z)];
            const v3 = cellVert[idxCell(x, y - 1, z)];
            if (v0 >= 0 && v1 >= 0 && v2 >= 0 && v3 >= 0) {
              if (s0) {
                indices.push(v0, v1, v2, v0, v2, v3);
              } else {
                indices.push(v0, v2, v1, v0, v3, v2);
              }
            }
          }
        }

        // Y-edge: (x, y, z) -> (x, y+1, z)
        if (y < N - 1) {
          const s1 = field[idxCorner(x, y + 1, z)] < 0;
          if (s0 !== s1) {
            const v0 = cellVert[idxCell(x - 1, y, z - 1)];
            const v1 = cellVert[idxCell(x - 1, y, z)];
            const v2 = cellVert[idxCell(x, y, z)];
            const v3 = cellVert[idxCell(x, y, z - 1)];
            if (v0 >= 0 && v1 >= 0 && v2 >= 0 && v3 >= 0) {
              if (s0) {
                indices.push(v0, v1, v2, v0, v2, v3);
              } else {
                indices.push(v0, v2, v1, v0, v3, v2);
              }
            }
          }
        }

        // Z-edge: (x, y, z) -> (x, y, z+1)
        if (z < N - 1) {
          const s1 = field[idxCorner(x, y, z + 1)] < 0;
          if (s0 !== s1) {
            const v0 = cellVert[idxCell(x - 1, y - 1, z)];
            const v1 = cellVert[idxCell(x, y - 1, z)];
            const v2 = cellVert[idxCell(x, y, z)];
            const v3 = cellVert[idxCell(x - 1, y, z)];
            if (v0 >= 0 && v1 >= 0 && v2 >= 0 && v3 >= 0) {
              if (s0) {
                indices.push(v0, v1, v2, v0, v2, v3);
              } else {
                indices.push(v0, v2, v1, v0, v3, v2);
              }
            }
          }
        }
      }
    }
  }

  // Accumulate smooth triangle vertex normals + compute SDF cavity AO & bounding radius
  const vertCount = positions.length / 3;
  const normals = new Float32Array(vertCount * 3);
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 3;
    const i1 = indices[i + 1] * 3;
    const i2 = indices[i + 2] * 3;
    const p0: Vec3 = [positions[i0], positions[i0 + 1], positions[i0 + 2]];
    const p1: Vec3 = [positions[i1], positions[i1 + 1], positions[i1 + 2]];
    const p2: Vec3 = [positions[i2], positions[i2 + 1], positions[i2 + 2]];
    const n = vec3Cross(vec3Sub(p1, p0), vec3Sub(p2, p0));
    normals[i0] += n[0]; normals[i0 + 1] += n[1]; normals[i0 + 2] += n[2];
    normals[i1] += n[0]; normals[i1 + 1] += n[1]; normals[i1 + 2] += n[2];
    normals[i2] += n[0]; normals[i2 + 1] += n[1]; normals[i2 + 2] += n[2];
  }

  const interleaved = new Float32Array(vertCount * 7);
  let maxR = 1;
  const aoStep = Math.max(dx, dy, dz) * 1.8;

  for (let v = 0; v < vertCount; v++) {
    const px = positions[v * 3];
    const py = positions[v * 3 + 1];
    const pz = positions[v * 3 + 2];
    maxR = Math.max(maxR, Math.hypot(px, py, pz));

    const n = vec3Norm([normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]]);
    // Multi-step SDF cavity occlusion along outward normal
    const s1 = sdf(px + n[0] * aoStep, py + n[1] * aoStep, pz + n[2] * aoStep);
    const s2 = sdf(px + n[0] * aoStep * 2.4, py + n[1] * aoStep * 2.4, pz + n[2] * aoStep * 2.4);
    const ao = clamp(0.32 + 0.68 * ((s1 / aoStep + s2 / (aoStep * 2.4)) * 0.5), 0.28, 1.0);

    const o = v * 7;
    interleaved[o] = px;
    interleaved[o + 1] = py;
    interleaved[o + 2] = pz;
    interleaved[o + 3] = n[0];
    interleaved[o + 4] = n[1];
    interleaved[o + 5] = n[2];
    interleaved[o + 6] = ao;
  }

  const vao = gl.createVertexArray();
  const vbo = gl.createBuffer();
  const ibo = gl.createBuffer();
  if (!vao || !vbo || !ibo) throw new Error('Failed to create sculpted rock buffers');

  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, interleaved, gl.STATIC_DRAW);

  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(indices), gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  return {
    vao,
    vbo,
    ibo,
    indexCount: indices.length,
    triangleCount: indices.length / 3,
    boundingRadius: maxR,
  };
}
