import {
  buildProgram,
  setUniform1f,
  setUniform3f,
  setUniform4f,
  setUniformMat4,
  type ShaderProgram,
} from '../../core/gl';
import {
  clamp,
  fbm3,
  frustumIntersectsSphere,
  type Frustum,
  type Vec3,
} from '../../core/math';
import type { Profiler } from '../../core/profiler';
import commonGlsl from '../../render/shaders/common.glsl?raw';
import landmarkFragSrc from '../../render/shaders/landmark.frag.glsl?raw';
import landmarkVertSrc from '../../render/shaders/landmark.vert.glsl?raw';
import type { TerrainSampler } from '../terrainSampler';
import { buildSurfaceNetMesh, type SculptedMesh } from './meshBuilder';

export type ArchetypeId = 'arch' | 'seastack' | 'overhang' | 'wavespire' | 'floatmonolith';

export interface LandmarkInstance {
  archetype: ArchetypeId;
  pos: Vec3;
  yaw: number;
  scale: Vec3;
  province: number;
  radius: number;
}

function createArchetypes(gl: WebGL2RenderingContext): Record<ArchetypeId, SculptedMesh> {
  // Coordinates in normalized [-1..+1] unit space scaled cleanly per instance
  // 1. Coastal Natural Stone Arch (Catenary bridge with wind-carved strata & thick buttresses)
  const arch = buildSurfaceNetMesh(
    gl,
    (x, y, z) => {
      const n = fbm3(x * 2.8, y * 3.1, z * 2.8, 3);
      const strata = Math.sin(y * 18.0 + n * 1.4) * 0.028;
      // Arch outer curve & hollow opening
      const span = 0.85;
      const archRoof = 0.62 - (x / span) * (x / span) * 0.85;
      const innerClear = 0.42 - (x / (span * 0.72)) * (x / (span * 0.72)) * 0.72;
      const dOuter = Math.max(Math.abs(z) - (0.34 - y * 0.08), y - archRoof);
      const dSpan = Math.abs(x) - 0.96;
      const buttress = Math.max(dOuter, dSpan);
      const carveUnder = Math.min(innerClear - y, 0.56 - Math.abs(x));
      const d = Math.max(buttress, carveUnder);
      return d + n * 0.095 + strata - 0.04;
    },
    [-1.15, -0.45, -0.58],
    [1.15, 0.92, 0.58],
    34,
  );

  // 2. Eroded Sea Stack / Jagged Basalt Pillar (tidal undercut base + fluted spires)
  const seastack = buildSurfaceNetMesh(
    gl,
    (x, y, z) => {
      const ang = Math.atan2(z, x);
      const n = fbm3(x * 3.2 + 1.7, y * 2.6, z * 3.2, 3);
      const flutes = Math.cos(ang * 5.0 + y * 1.5) * 0.065;
      const taper = clamp(0.46 - y * 0.24, 0.14, 0.65);
      // Tidal wave-cut notch near bottom (y around -0.55)
      const notch = Math.exp(-Math.pow((y + 0.52) / 0.16, 2.0)) * 0.11;
      const strata = Math.sin(y * 22.0 + n * 1.8) * 0.025;
      const radial = Math.hypot(x, z) - (taper - notch + flutes + n * 0.11 + strata);
      const cap = Math.abs(y) - 0.88;
      return Math.max(radial, cap);
    },
    [-0.78, -0.98, -0.78],
    [0.78, 0.98, 0.78],
    30,
  );

  // 3. Vaulted Sea Cave / Cantilevered Overhanging Cliff Promontory
  const overhang = buildSurfaceNetMesh(
    gl,
    (x, y, z) => {
      const n = fbm3(x * 2.7 + 4.1, y * 3.4, z * 2.7, 3);
      const strata = Math.sin(y * 20.0 + x * 2.0) * 0.035;
      // Forward leaning overhang (+z juts outward at higher y)
      const leanZ = z - y * 0.42;
      const box = Math.max(
        Math.abs(x) - (0.72 - y * 0.15),
        Math.abs(leanZ) - 0.46,
        Math.abs(y) - 0.78,
      );
      // Recessed cave mouth carved low in front (+z, low y)
      const cave = Math.hypot(x * 1.25, (y + 0.48) * 1.65, (z - 0.44) * 1.15) - 0.56;
      return Math.max(box, -cave) + n * 0.095 + strata;
    },
    [-0.95, -0.92, -0.88],
    [0.95, 0.92, 0.98],
    30,
  );

  // 4. Petrified-Wave Curved Spire (Sweeping cantilevered rock wave)
  const wavespire = buildSurfaceNetMesh(
    gl,
    (x, y, z) => {
      const n = fbm3(x * 2.5 - 2.1, y * 2.9, z * 2.5, 3);
      // Curved wave spine sweeping in +X as y increases
      const waveOffset = Math.pow(clamp((y + 0.8) * 0.65, 0, 1.3), 1.7) * 0.68;
      const cx = x - waveOffset;
      const thickX = 0.36 - y * 0.18;
      const thickZ = 0.68 - Math.abs(y) * 0.22;
      const d = Math.max(Math.abs(cx) - thickX, Math.abs(z) - thickZ, Math.abs(y) - 0.84);
      const strata = Math.sin((y - x * 0.45) * 19.0) * 0.03;
      return d + n * 0.09 + strata;
    },
    [-0.78, -0.95, -0.88],
    [1.15, 0.95, 0.88],
    30,
  );

  // 5. Semi-Floating Stratified Monolith (Broad eroded upper strata slab + jagged tapered root)
  const floatmonolith = buildSurfaceNetMesh(
    gl,
    (x, y, z) => {
      const n = fbm3(x * 2.9, y * 3.5, z * 2.9 + 5.2, 3);
      const strata = Math.sin(y * 26.0 + n * 1.2) * 0.04;
      // Wide upper table tapering sharply to stalactite root below y < 0
      const radiusProfile = y > 0.0
        ? 0.78 - y * 0.35
        : 0.78 * Math.pow(clamp(1.0 + y * 1.05, 0.02, 1.0), 1.35);
      const radial = Math.hypot(x * 0.9, z * 1.1) - (radiusProfile + n * 0.13 + strata);
      const cap = Math.max(y - 0.62, -0.85 - y);
      return Math.max(radial, cap);
    },
    [-0.98, -0.95, -0.95],
    [0.98, 0.78, 0.95],
    30,
  );

  return { arch, seastack, overhang, wavespire, floatmonolith };
}

function createLandmarkInstances(sampler: TerrainSampler): LandmarkInstance[] {
  const list: LandmarkInstance[] = [];

  const seatAtCoast = (
    archetype: ArchetypeId,
    x: number,
    z: number,
    yaw: number,
    scale: Vec3,
    province: number,
    yOffset = 0,
  ) => {
    const groundY = sampler.sampleHeight(x, z);
    const baseY = Math.max(groundY, -16) + yOffset;
    list.push({
      archetype,
      pos: [x, baseY, z],
      yaw,
      scale,
      province,
      radius: Math.max(scale[0], scale[1], scale[2]) * 1.3,
    });
  };

  // --- Vòm Đá Khai Thiên (Monumental Coastal Stone Arches) ---
  seatAtCoast('arch', -7_200, 10_250, 0.42, [340, 260, 220], 0.54, 48);
  seatAtCoast('arch', -14_800, 9_850, -0.35, [290, 220, 190], 0.18, 42);
  seatAtCoast('arch', -32_200, 39_100, 0.95, [280, 210, 180], 0.58, 36);

  // --- Thạch Trụ Thương Hải (Eroded Sea Stacks off Cliffs & Archipelago) ---
  const stacks: Array<[number, number, number, number, number, number]> = [
    [-5_800, 11_100, 0.3, 145, 220, 0.55],
    [-6_450, 11_420, 1.4, 115, 175, 0.55],
    [-9_300, 10_400, 2.2, 160, 245, 0.52],
    [-12_900, 10_200, 0.8, 175, 265, 0.18],
    [-13_450, 10_580, 1.9, 120, 185, 0.18],
    [-17_200, 10_600, 2.6, 150, 230, 0.54],
    [-20_400, 10_900, 1.1, 180, 280, 0.58],
    [6_800, 10_800, 0.4, 140, 210, 0.74],
    // Archipelago sea stacks
    [-28_600, 36_800, 0.5, 180, 290, 0.58],
    [-29_400, 37_500, 1.8, 130, 210, 0.58],
    [-31_800, 36_100, 2.4, 165, 270, 0.58],
    [-33_100, 38_900, 0.9, 140, 240, 0.58],
    [-34_400, 39_600, 1.7, 195, 315, 0.58],
    [-30_200, 41_900, 2.9, 150, 235, 0.58],
    [-35_100, 35_400, 0.2, 135, 215, 0.58],
    // Inland sea dramatic rock pillars
    [-22_500, -26_800, 1.2, 160, 260, 0.36],
    [-25_800, -29_100, 2.5, 140, 225, 0.36],
  ];
  for (const [x, z, yaw, sx, sy, prov] of stacks) {
    seatAtCoast('seastack', x, z, yaw, [sx, sy, sx * 0.92], prov, sy * 0.28);
  }

  // --- Hang Động & Vách Treo Ven Biển (Vaulted Sea Caves & Cliff Overhangs) ---
  seatAtCoast('overhang', -8_300, 9_350, 0.12, [310, 260, 280], 0.54, 120);
  seatAtCoast('overhang', -15_800, 9_150, -0.25, [280, 240, 260], 0.18, 95);
  seatAtCoast('overhang', -10_820, 7_680, -0.55, [260, 240, 240], 0.56, 165); // Flanking Mega Waterfall cove
  seatAtCoast('overhang', -12_180, 7_720, 0.52, [270, 250, 245], 0.56, 180);

  // --- Sóng Đá Hóa Thạch (Petrified-Wave Spires crowning Long Tích Ridge) ---
  const waveSpires: Array<[number, number, number, number]> = [
    [5_200, -41_500, 0.5, 380],
    [13_800, -45_200, 0.15, 440],
    [22_600, -44_800, -0.35, 420],
    [32_500, -37_600, -0.85, 390],
    [18_200, -39_200, 0.22, 340],
  ];
  for (const [x, z, yaw, s] of waveSpires) {
    const gy = sampler.sampleHeight(x, z);
    list.push({
      archetype: 'wavespire',
      pos: [x, gy - s * 0.12, z],
      yaw,
      scale: [s * 0.85, s * 1.1, s * 0.72],
      province: 0.36,
      radius: s * 1.4,
    });
  }

  // --- Phù Thạch Địa Tầng (Rare Semi-Floating Stratified Monoliths above Huyền Uyên Rift Canyon) ---
  const monoliths: Array<[number, number, number, number, number]> = [
    [10_400, 2_100, 690, 0.6, 260],
    [14_250, -2_000, 820, 1.8, 310],
    [19_480, -8_600, 760, -0.9, 240],
  ];
  for (const [x, z, y, yaw, s] of monoliths) {
    list.push({
      archetype: 'floatmonolith',
      pos: [x, y, z],
      yaw,
      scale: [s, s * 0.95, s * 0.86],
      province: 0.76,
      radius: s * 1.3,
    });
  }

  // --- Thâm Hải Địa Tầng (Submerged Basalt Pillars & Sunken Arch on Vô Đáy Abyssal Shelf) ---
  const subY1 = Math.min(-95, sampler.sampleHeight(-14_350, 15_750));
  list.push({
    archetype: 'arch',
    pos: [-14_350, Math.max(subY1, -95) + 42, 15_750],
    yaw: 0.32,
    scale: [110, 82, 72],
    province: 0.56,
    radius: 160,
  });
  const subY2 = Math.min(-110, sampler.sampleHeight(-14_550, 15_500));
  list.push({
    archetype: 'seastack',
    pos: [-14_550, Math.max(subY2, -95) + 48, 15_500],
    yaw: 1.1,
    scale: [68, 108, 66],
    province: 0.58,
    radius: 150,
  });

  return list;
}

export class LandmarkRenderer {
  private readonly program: ShaderProgram;
  private readonly archetypes: Record<ArchetypeId, SculptedMesh>;
  public readonly instances: LandmarkInstance[];

  constructor(gl: WebGL2RenderingContext, sampler: TerrainSampler, defines: string[]) {
    this.program = buildProgram(
      gl,
      'landmark',
      landmarkVertSrc,
      landmarkFragSrc,
      { 'common.glsl': commonGlsl },
      defines,
    );
    this.archetypes = createArchetypes(gl);
    this.instances = createLandmarkInstances(sampler);
  }

  public render(
    gl: WebGL2RenderingContext,
    viewProj: Float32Array,
    frustum: Frustum,
    camPos: Vec3,
    bindCommonUniforms: (prog: ShaderProgram) => void,
    profiler: Profiler,
  ): void {
    gl.useProgram(this.program.program);
    bindCommonUniforms(this.program);
    setUniformMat4(gl, this.program, 'uViewProj', viewProj);

    let boundArchetype: ArchetypeId | null = null;
    for (const inst of this.instances) {
      const rx = inst.pos[0] - camPos[0];
      const ry = inst.pos[1] - camPos[1];
      const rz = inst.pos[2] - camPos[2];
      if (Math.hypot(rx, ry, rz) > 95_000) continue;
      if (!frustumIntersectsSphere(frustum, rx, ry, rz, inst.radius)) continue;

      const mesh = this.archetypes[inst.archetype];
      if (boundArchetype !== inst.archetype) {
        gl.bindVertexArray(mesh.vao);
        boundArchetype = inst.archetype;
      }

      setUniform4f(gl, this.program, 'uInstOriginYaw', inst.pos[0], inst.pos[1], inst.pos[2], inst.yaw);
      setUniform3f(gl, this.program, 'uInstScale', inst.scale[0], inst.scale[1], inst.scale[2]);
      setUniform1f(gl, this.program, 'uInstProvince', inst.province);

      gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_INT, 0);
      profiler.recordDraw(mesh.triangleCount);
    }

    if (boundArchetype !== null) {
      gl.bindVertexArray(null);
    }
  }
}
