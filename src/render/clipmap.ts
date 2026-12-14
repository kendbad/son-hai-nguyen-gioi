export interface ClipmapMesh {
  vao: WebGLVertexArrayObject;
  vbo: WebGLBuffer;
  ibo: WebGLBuffer;
  indexCount: number;
  triangleCount: number;
  rings: number;
  gridN: number;
}

/**
 * Generates a single GPU geometry clipmap mesh containing `rings` concentric grid rings.
 * Each vertex stores: (gx, gz, ringIndex, edgeMorphMask).
 * Ring 0 is a solid grid [-half..+half] with step 1.
 * Rings 1..N-1 have an inner cutout [-innerHalf..+innerHalf] leaving a seamless hollow square ring
 * with step = 2^ringIndex. Outermost ring extends smoothly to horizon.
 */
export function createClipmapMesh(
  gl: WebGL2RenderingContext,
  gridN: number, // divisible by 4 (e.g. 64 -> 65 vertices per side)
  rings: number,
): ClipmapMesh {
  const half = gridN / 2;
  const innerHalf = gridN / 4 - 2; // 2-cell coarse overlap fully covers snap offset

  const verts: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rings; r++) {
    const baseVertex = verts.length / 4;
    const isOuter = r > 0;
    const vertsPerRow = gridN + 1;

    for (let z = 0; z <= gridN; z++) {
      const gz = z - half;
      for (let x = 0; x <= gridN; x++) {
        const gx = x - half;
        const maxC = Math.max(Math.abs(gx), Math.abs(gz));
        const cheb = maxC / half;
        const morph = Math.max(0, Math.min(1, (cheb - 0.68) / 0.28));
        const isOuterBorder = maxC >= half - 0.01 ? 1.0 : 0.0;
        const isInnerBorder = isOuter && maxC <= innerHalf + 0.01 ? 1.0 : 0.0;
        verts.push(gx, gz, r, morph * 0.99 + isOuterBorder * 2.0 + isInnerBorder * 4.0);
      }
    }

    for (let z = 0; z < gridN; z++) {
      const cz = z - half + 0.5;
      for (let x = 0; x < gridN; x++) {
        const cx = x - half + 0.5;
        if (isOuter && Math.abs(cx) < innerHalf && Math.abs(cz) < innerHalf) {
          continue;
        }
        const i0 = baseVertex + z * vertsPerRow + x;
        const i1 = i0 + 1;
        const i2 = i0 + vertsPerRow;
        const i3 = i2 + 1;

        // Alternate quad diagonal for cleaner terrain silhouette symmetry
        if (((x + z) & 1) === 0) {
          indices.push(i0, i2, i1);
          indices.push(i1, i2, i3);
        } else {
          indices.push(i0, i2, i3);
          indices.push(i0, i3, i1);
        }
      }
    }
  }

  const vao = gl.createVertexArray();
  const vbo = gl.createBuffer();
  const ibo = gl.createBuffer();
  if (!vao || !vbo || !ibo) throw new Error('Unable to allocate clipmap WebGL buffers');

  gl.bindVertexArray(vao);

  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);

  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  const indexArray = new Uint32Array(indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indexArray, gl.STATIC_DRAW);

  gl.bindVertexArray(null);

  return {
    vao,
    vbo,
    ibo,
    indexCount: indices.length,
    triangleCount: indices.length / 3,
    rings,
    gridN,
  };
}
