#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform int uMode; // 0 = macro synthesis, 1 = erode step, 2 = finalize, 3 = normal+ao
uniform sampler2D uPrevTex;
uniform vec2 uTexelSize;
uniform float uWorldSize;
uniform int uIter;
uniform float uErodeRate;

// ------------------------------------------------------------
// Deterministic noise & math utilities
// ------------------------------------------------------------
float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

const mat2 ROT2 = mat2(0.80, -0.60, 0.60, 0.80);

float fbm5(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += amp * (vnoise(p) * 2.0 - 1.0);
    p = ROT2 * p * 2.03 + vec2(13.7, 7.3);
    amp *= 0.5;
  }
  return sum;
}

float fbm3(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 3; i++) {
    sum += amp * (vnoise(p) * 2.0 - 1.0);
    p = ROT2 * p * 2.05 + vec2(5.1, 11.9);
    amp *= 0.5;
  }
  return sum;
}

float ridgedFbm(vec2 p, int octaves) {
  float sum = 0.0;
  float amp = 0.5;
  float weight = 1.0;
  for (int i = 0; i < 6; i++) {
    if (i >= octaves) break;
    float n = 1.0 - abs(vnoise(p) * 2.0 - 1.0);
    n = n * n * weight;
    weight = clamp(n * 1.8, 0.15, 1.0);
    sum += n * amp;
    p = ROT2 * p * 2.11 + vec2(17.1, 29.3);
    amp *= 0.5;
  }
  return sum;
}

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}

// Winding spline center for Huyền Uyên Rift Canyon (in kilometers)
float canyonSpineX(float zKm) {
  float t = clamp((zKm - (-16.0)) / 26.0, 0.0, 1.0);
  float base = mix(22.0, 9.2, t);
  float bend = sin(t * 7.2) * 2.1 + sin(t * 14.5 + 0.7) * 0.75;
  return base + bend;
}

// ------------------------------------------------------------
// Mode 0: Primordial Macro Geography & Geological Provinces
// ------------------------------------------------------------
vec4 synthesizeMacro(vec2 uv) {
  vec2 xz = (uv - 0.5) * uWorldSize;
  vec2 km = xz * 0.001;

  // 1. Continental Tectonic Footprint (Đại Lục Côn Luân)
  // Covers roughly x in [-32km, +64km], z in [-72km, +10.2km]
  vec2 warp = vec2(fbm3(km * 0.055), fbm3(km * 0.055 + vec2(31.4, -18.2))) * 5.8;
  vec2 cKm = km + warp;

  float southEdge = 9.8 + sin(cKm.x * 0.11) * 1.8 + fbm3(vec2(cKm.x * 0.19, 2.3)) * 1.5;
  float westEdge = -32.0 + sin(cKm.y * 0.09) * 3.5 + fbm3(vec2(1.4, cKm.y * 0.16)) * 2.2;
  float eastEdge = 63.0 + sin(cKm.y * 0.08) * 4.5;
  float northEdge = -72.0;

  float dSouth = southEdge - cKm.y;
  float dWest = cKm.x - westEdge;
  float dEast = eastEdge - cKm.x;
  float dNorth = cKm.y - northEdge;

  float edgeDist = min(min(dSouth, dWest), min(dEast, dNorth));
  // Steep continental shelf drop-off at coastline (0..1.4km transition)
  float contMask = smoothstep(-1.4, 0.9, edgeDist);
  float shelfMask = smoothstep(-6.5, 0.2, edgeDist);

  // Province weighting
  // 0.12 = Sedimentary plateau/cliff, 0.35 = Petrified alpine slate, 0.58 = Volcanic basalt,
  // 0.78 = Mineral rift canyon, 0.94 = Reef/coastal sand
  float province = 0.14;

  // Base seafloor bathymetry outside continent
  float abyssNoise = fbm5(km * 0.08) * 160.0 + ridgedFbm(km * 0.045, 4) * 260.0;
  float seabed = mix(-1450.0, -38.0, shelfMask) + abyssNoise * (1.0 - shelfMask * 0.85);

  // Vô Đáy Hải Câu — Abyssal Rift Trench off southern shelf (x in [-22km,-3km], z in [+13.5km,+30km])
  float dTrenchLine = sdSegment(km, vec2(-18.5, 15.2), vec2(-5.5, 25.5));
  float trenchWarp = fbm3(km * 0.22) * 1.4;
  float trenchMask = 1.0 - smoothstep(1.2, 5.2, dTrenchLine + trenchWarp);
  float subRidges = ridgedFbm(km * 0.28 + vec2(4.0, 9.0), 4);
  seabed -= trenchMask * (820.0 - subRidges * 290.0);
  // Ensure dramatic submarine cliff edge right around (-13.4, 15.9)
  float subShelf = smoothstep(11.5, 14.8, km.y + fbm3(km * 0.3) * 0.8);
  seabed = mix(seabed, seabed - 210.0, subShelf * (1.0 - contMask));

  // Base continental elevation
  float landBase = 240.0 + fbm5(km * 0.06) * 220.0;

  // 2. Thiên Trụ Cao Nguyên & Đại Vách Đá (x in [-24..+6km], z in [-14..+9.8km])
  float plateauDistX = min(cKm.x - (-23.5), 7.5 - cKm.x);
  float plateauDistZ = min(cKm.y - (-13.0), southEdge - cKm.y);
  float plateauMask = smoothstep(-2.5, 2.2, min(plateauDistX, plateauDistZ));
  float plateauRelief = fbm5(km * 0.14) * 340.0 + ridgedFbm(km * 0.25, 4) * 580.0;
  float plateauH = 920.0 + sin(km.x * 0.24) * 210.0 + plateauRelief;
  float strataStep = floor(plateauH / 95.0) * 95.0 + smoothstep(0.22, 0.86, fract(plateauH / 95.0)) * 95.0;
  plateauH = mix(plateauH, strataStep, 0.36);
  landBase = mix(landBase, plateauH, plateauMask);

  // Smooth sheer coastal cliff wall with serrated rock spurs along southern Thiên Trụ coast
  float coastZone = smoothstep(-25.0, -19.0, cKm.x) * smoothstep(10.0, 2.0, cKm.x);
  float wallEdge = southEdge + fbm3(vec2(km.x * 0.45, 4.1)) * 0.65 + (ridgedFbm(km * 0.6, 3) - 0.5) * 0.42;
  float sheerStep = smoothstep(wallEdge + 0.52, wallEdge - 0.52, km.y);
  float cliffBelt = smoothstep(-0.4, 0.5, dSouth) * smoothstep(3.4, 0.4, dSouth);

  float h = mix(seabed, landBase, mix(contMask, sheerStep, coastZone * 0.86));
  province = mix(province, 0.56, cliffBelt * coastZone * 0.55);

  // Towering flanking coastal mountain horns & jagged spires framing Thiên Trụ & eastern coastline
  float westHorn = exp(-pow(length((km - vec2(-18.5, 1.8)) * vec2(0.18, 0.22)), 2.0));
  float centralMassif = exp(-pow(length((km - vec2(-4.5, -2.5)) * vec2(0.14, 0.20)), 2.0));
  float eastCoastalRange = exp(-pow(length((km - vec2(17.5, -0.5)) * vec2(0.08, 0.17)), 2.0)) * contMask;
  float spurRidges = ridgedFbm(km * 0.22 + vec2(fbm3(km * 0.1) * 1.4), 5);
  h += (westHorn * 2150.0 + centralMassif * 2450.0 + eastCoastalRange * 2250.0) * (0.35 + 0.85 * spurRidges);

  // 3. Long Tích Sơn Mạch (Petrified-Wave Folded Mountain Chain, up to ~4,200 m)
  vec2 arcCenter = vec2(15.0, -21.0);
  vec2 relArc = km - arcCenter;
  float arcAngle = atan(relArc.y, relArc.x);
  float arcRadius = length(relArc * vec2(0.86, 1.08));
  float targetRadius = 23.5 + sin(arcAngle * 2.0 + 0.6) * 3.8 + fbm3(km * 0.08) * 3.2;
  float chainMask = exp(-pow((arcRadius - targetRadius) / 10.2, 2.0));
  float arcSector = smoothstep(0.75, -0.1, sin(arcAngle)) * 0.78 + 0.22;
  chainMask *= arcSector;

  float wavePhase = arcRadius * 0.56 + fbm5(km * 0.11) * 2.6;
  float petrifiedWave = pow(1.0 - abs(sin(wavePhase)), 1.65);
  float alpineSharp = ridgedFbm(km * 0.16 + vec2(fbm3(km * 0.08) * 1.4), 6);
  float ridgePeak = (2300.0 + petrifiedWave * 1450.0 + alpineSharp * 1750.0) * chainMask;
  h = max(h, mix(h, h * 0.35 + ridgePeak, smoothstep(0.10, 0.72, chainMask)));
  province = mix(province, 0.36, smoothstep(0.22, 0.68, chainMask));

  // Secondary western ridge connecting north of Inland Sea
  float westSpine = exp(-pow((km.x - (-10.0 + sin(km.y * 0.1) * 4.0)) / 7.2, 2.0))
                  * smoothstep(-4.0, -18.0, km.y) * smoothstep(-60.0, -42.0, km.y);
  h += westSpine * (1650.0 + ridgedFbm(km * 0.18, 5) * 1350.0);

  // 4. Thương Lâm Nguyên Cốc (Sheltered Primordial Valley at +14.5km, -23.5km)
  vec2 vRel = (km - vec2(14.5, -23.5)) / vec2(11.5, 9.2);
  float valleyR = length(vRel + vec2(fbm3(km * 0.15) * 0.14));
  float valleyMask = 1.0 - smoothstep(0.45, 1.02, valleyR);
  float valleyFloor = 455.0 + fbm5(km * 0.25) * 95.0;
  float lakeR = length((km - vec2(16.5, -23.0)) / vec2(3.6, 2.4)) + fbm3(km * 0.45) * 0.18;
  float lakeMask = 1.0 - smoothstep(0.45, 1.0, lakeR);
  valleyFloor = mix(valleyFloor, 355.0, lakeMask);
  h = mix(h, valleyFloor, valleyMask * 0.92);
  province = mix(province, 0.16, valleyMask * 0.85);

  // 5. Viêm Cốc Cổ Hỏa Sơn (Ancient Basalt Caldera at +43km, -27km)
  float calR = length(km - vec2(43.0, -27.0)) + fbm3(km * 0.25) * 0.75;
  float coneProfile = exp(-pow(calR / 6.2, 1.85)) * 2880.0;
  float rimBoost = exp(-pow((calR - 3.6) / 1.15, 2.0)) * 820.0;
  float craterCarve = (1.0 - smoothstep(1.2, 3.1, calR)) * 1240.0;
  float calderaH = max(h, 280.0 + coneProfile + rimBoost) - craterCarve;
  float calderaMask = 1.0 - smoothstep(5.5, 10.5, calR);
  h = mix(h, calderaH, calderaMask);
  province = mix(province, 0.58, calderaMask);

  // 6. Thiên Hải Nội Trì (Inland Tectonic Sea Basin at -24km, -28km)
  float seaR = length((km - vec2(-24.0, -28.0)) / vec2(8.5, 7.2)) + fbm3(km * 0.2) * 0.18;
  float inlandSeaCarve = 1.0 - smoothstep(0.65, 1.05, seaR);
  float inlandRim = exp(-pow((seaR - 1.12) / 0.22, 2.0)) * 880.0;
  h += inlandRim * smoothstep(-48.0, -14.0, km.y);
  h = mix(h, -62.0 + fbm3(km * 0.4) * 16.0, inlandSeaCarve);

  // 7. Huyền Uyên Đại Hẻm Vực (26km Rift Canyon from (22,-16) to (9.2,+10), smooth rim blend)
  float spineX = canyonSpineX(km.y);
  float distSpine = abs(km.x - spineX);
  float canyonFade = smoothstep(-18.5, -13.5, km.y) * smoothstep(11.2, 7.2, km.y) * smoothstep(6.2, 2.2, distSpine);
  if (canyonFade > 0.002) {
    float canyonT = clamp((km.y + 16.0) / 26.0, 0.0, 1.0);
    float canyonHalfW = mix(0.68, 1.15, canyonT) + fbm3(km * 0.48) * 0.18;
    float canyonMask = (1.0 - smoothstep(canyonHalfW * 0.42, canyonHalfW * 1.48, distSpine)) * canyonFade;
    float canyonRim = mix(1180.0, 960.0, canyonT) + ridgedFbm(km * 0.28, 3) * 210.0;
    float canyonFloor = mix(220.0, 26.0, smoothstep(0.0, 0.85, canyonT)) - smoothstep(0.86, 1.0, canyonT) * 40.0 + fbm3(km * 0.6) * 10.0;
    float rimShoulder = exp(-pow((distSpine - canyonHalfW * 1.45) / 0.95, 2.0)) * 220.0 * canyonFade;
    float targetRimH = max(h, canyonRim * 0.86) + rimShoulder;
    float blendedRimH = mix(h, targetRimH, canyonFade);
    float wallProfile = smoothstep(canyonHalfW * 0.42, canyonHalfW * 1.48, distSpine);
    float steppedWall = floor(wallProfile * 4.0) / 4.0 * 0.35 + wallProfile * 0.65;
    h = mix(canyonFloor, blendedRimH, mix(1.0, steppedWall, canyonFade));
    province = mix(province, 0.78, canyonMask);
  }

  // 8. Thiên Hà Đại Bộc (Sky-Drop Waterfall Horseshoe Cove at x=-11.52km, z=+8.74km)
  vec2 coveCenter = vec2(-11.52, 8.74);
  float coveDist = length((km - coveCenter) * vec2(1.05, 0.95));
  // Horseshoe bay carved into coast opening south
  float bayMask = 1.0 - smoothstep(0.45, 1.25, length((km - vec2(-11.52, 9.25)) * vec2(1.15, 0.85)));
  if (km.y > 8.72 && coveDist < 2.2) {
    h = mix(h, -26.0, bayMask);
  }
  // 3-tier stepped waterfall gorge descending north->south from z=7.42km to z=8.74km
  float gorgeDistX = abs(km.x - mix(-11.25, -11.52, clamp((km.y - 7.42) / 1.32, 0.0, 1.0)));
  if (km.y > 6.3 && km.y < 8.95 && gorgeDistX < 1.1) {
    float gorgeMask = 1.0 - smoothstep(0.28, 0.95, gorgeDistX);
    float fallT = clamp((km.y - 7.42) / 1.32, 0.0, 1.0);
    // 3 explicit ledges: 820 -> 510 -> 230 -> -18
    float tier1 = mix(820.0, 510.0, smoothstep(0.05, 0.25, fallT));
    float tier2 = mix(tier1, 230.0, smoothstep(0.38, 0.56, fallT));
    float tier3 = mix(tier2, -22.0, smoothstep(0.72, 0.92, fallT));
    // Feeder river channel on plateau north of z=7.42km
    float feederH = mix(850.0, 820.0, clamp((km.y - 6.3) / 1.12, 0.0, 1.0));
    float cascadeH = km.y < 7.42 ? feederH : tier3;
    h = mix(h, cascadeH, gorgeMask);
    province = mix(province, 0.56, gorgeMask * 0.8);
  }

  // 9. Cổ Hải Quần Đảo (Mid-Ocean Basalt Archipelago around (-31.5km, +38.5km))
  vec2 archBase = vec2(-31.5, 38.5);
  float archDist = length(km - archBase);
  if (archDist < 14.5) {
    float lagoonMask = 1.0 - smoothstep(4.5, 12.5, archDist);
    float reefShelf = mix(h, -12.0 + fbm3(km * 0.45) * 6.0, lagoonMask * 0.88);
    // 5 distinct steep volcanic spires & crescent atoll ridges
    vec2 peaks[5];
    peaks[0] = vec2(-31.2, 37.8);
    peaks[1] = vec2(-27.8, 36.2);
    peaks[2] = vec2(-33.6, 35.1);
    peaks[3] = vec2(-29.2, 41.4);
    peaks[4] = vec2(-34.8, 40.3);
    float heights[5];
    heights[0] = 610.0;
    heights[1] = 430.0;
    heights[2] = 520.0;
    heights[3] = 360.0;
    heights[4] = 295.0;
    float isl = reefShelf;
    for (int i = 0; i < 5; i++) {
      float d = length((km - peaks[i]) * vec2(1.0 + float(i) * 0.12, 0.92)) + fbm3(km * 0.7 + float(i)) * 0.42;
      float spire = exp(-pow(d / 1.35, 1.6)) * heights[i] * (0.72 + 0.45 * ridgedFbm(km * 0.85, 3));
      isl = max(isl, spire - 28.0);
    }
    h = mix(h, isl, smoothstep(14.5, 10.5, archDist));
    province = mix(province, 0.58, lagoonMask * 0.9);
  }

  // Fine geological micro-detail before erosion
  float landAmp = smoothstep(-20.0, 200.0, h);
  h += fbm5(km * 0.42) * (18.0 + 48.0 * landAmp);

  return vec4(clamp(h, -1800.0, 4400.0), 0.025, 0.0, province);
}

// ------------------------------------------------------------
// Mode 1: GPU Hydraulic Stream-Power + Thermal Talus Erosion
// ------------------------------------------------------------
vec4 erodeStep(vec2 uv) {
  vec4 center = texture(uPrevTex, uv);
  float h = center.r;
  float water = center.g;
  float sed = center.b;
  float prov = center.a;

  // Preserve open ocean deep trenches & borders untouched
  vec2 border = min(uv, 1.0 - uv);
  if (min(border.x, border.y) < uTexelSize.x * 2.0) {
    return center;
  }

  // Sample 8 neighbors
  float cellSize = uWorldSize * uTexelSize.x; // ~156.25m
  vec2 offs[8];
  offs[0] = vec2(-1.0,  0.0);
  offs[1] = vec2( 1.0,  0.0);
  offs[2] = vec2( 0.0, -1.0);
  offs[3] = vec2( 0.0,  1.0);
  offs[4] = vec2(-1.0, -1.0);
  offs[5] = vec2( 1.0, -1.0);
  offs[6] = vec2(-1.0,  1.0);
  offs[7] = vec2( 1.0,  1.0);

  float dists[8];
  dists[0] = 1.0; dists[1] = 1.0; dists[2] = 1.0; dists[3] = 1.0;
  dists[4] = 1.4142; dists[5] = 1.4142; dists[6] = 1.4142; dists[7] = 1.4142;

  float hN[8];
  float wN[8];
  float maxDrop = 0.0;
  float sumInflow = 0.0;
  float avgH = 0.0;
  float lowestH = h;

  for (int i = 0; i < 8; i++) {
    vec4 nb = texture(uPrevTex, uv + offs[i] * uTexelSize);
    hN[i] = nb.r;
    wN[i] = nb.g;
    avgH += nb.r;
    lowestH = min(lowestH, nb.r);
    float drop = (h - nb.r) / dists[i];
    maxDrop = max(maxDrop, drop);

    // Collect approximate uphill water flowing into this cell
    if (nb.r > h) {
      float slopeIn = (nb.r - h) / (dists[i] * cellSize);
      sumInflow += nb.g * clamp(slopeIn * 2.2, 0.05, 0.45);
    }
  }
  avgH *= 0.125;

  // Rain falls on land above sea level (stronger orographic rain in mountains)
  float orographicRain = h > 5.0 ? (0.015 + 0.025 * smoothstep(300.0, 2800.0, h)) : 0.001;
  float newWater = clamp(water * 0.48 + sumInflow * 0.62 + orographicRain, 0.0, 24.0);

  float slope = maxDrop / cellSize;

  // Protect canyon cliffs & mega waterfall lips slightly via province resistance
  float rockHardness = mix(0.85, 1.35, smoothstep(0.3, 0.85, prov));
  float aboveSea = smoothstep(-25.0, 35.0, h);

  // Stream-power incision (carves sharp dendritic valleys while preserving ridge spines)
  float streamPower = pow(max(newWater, 1e-4), 0.52) * clamp(slope, 0.0, 1.8);
  float incision = 0.44 * uErodeRate * streamPower * aboveSea / rockHardness;

  // Deposition in flat valley floors & coastal shelves
  float capacity = newWater * smoothstep(0.01, 0.14, slope) * 1.1;
  float newSed = sed;
  float deltaH = 0.0;

  if (incision > 0.0 && slope > 0.045) {
    float er = min(incision, max(0.0, (h - lowestH) * 0.22));
    deltaH -= er;
    newSed = clamp(sed + er * 0.35, 0.0, 45.0);
  } else if (sed > capacity && h > -30.0) {
    float dep = min((sed - capacity) * 0.18, 1.6);
    deltaH += dep;
    newSed = max(0.0, sed - dep);
  }

  // Gentle thermal talus smoothing ONLY where slope exceeds critical angle (~48 degrees)
  // while leaving stratified cliffs crisp
  float talusThresh = cellSize * 1.15;
  if (maxDrop > talusThresh && h > -80.0) {
    float excess = (maxDrop - talusThresh) / cellSize;
    deltaH += clamp((avgH - h) * 0.085 * min(excess, 1.0), -3.5, 3.5);
  }

  float finalH = clamp(h + deltaH, -1900.0, 4500.0);
  return vec4(finalH, newWater, newSed, prov);
}

// ------------------------------------------------------------
// Mode 2: Normalize flow moisture & sediment channels
// ------------------------------------------------------------
vec4 finalizeTerrain(vec2 uv) {
  vec4 d = texture(uPrevTex, uv);
  float flowMoisture = clamp(log2(1.0 + d.g * 2.8) * 0.28, 0.0, 1.0);
  float sediment = clamp(d.b * 0.08, 0.0, 1.0);
  return vec4(d.r, flowMoisture, sediment, d.a);
}

// ------------------------------------------------------------
// Mode 3: Macro Surface Normal + Horizon Cavity Ambient Occlusion
// ------------------------------------------------------------
vec4 computeNormalAndAo(vec2 uv) {
  float stepM = uWorldSize * uTexelSize.x;
  float hC = texture(uPrevTex, uv).r;
  float hL = texture(uPrevTex, uv - vec2(uTexelSize.x, 0.0)).r;
  float hR = texture(uPrevTex, uv + vec2(uTexelSize.x, 0.0)).r;
  float hD = texture(uPrevTex, uv - vec2(0.0, uTexelSize.y)).r;
  float hU = texture(uPrevTex, uv + vec2(0.0, uTexelSize.y)).r;

  vec3 n = normalize(vec3((hL - hR) / (2.0 * stepM), 1.0, (hD - hU) / (2.0 * stepM)));

  // 8-direction multi-radius horizon AO
  float occ = 0.0;
  for (int i = 0; i < 8; i++) {
    float ang = float(i) * 0.78539816;
    vec2 dir = vec2(cos(ang), sin(ang));
    float maxH = 0.0;
    for (int s = 1; s <= 4; s++) {
      float radTex = float(s) * 2.2;
      float hS = texture(uPrevTex, clamp(uv + dir * uTexelSize * radTex, 0.0, 1.0)).r;
      float angleH = atan(max(0.0, hS - hC), radTex * stepM);
      maxH = max(maxH, angleH);
    }
    occ += clamp(sin(maxH), 0.0, 1.0);
  }
  float ao = clamp(1.0 - (occ * 0.125) * 0.85, 0.22, 1.0);
  return vec4(n * 0.5 + 0.5, ao);
}

void main() {
  if (uMode == 0) {
    fragColor = synthesizeMacro(vUv);
  } else if (uMode == 1) {
    fragColor = erodeStep(vUv);
  } else if (uMode == 2) {
    fragColor = finalizeTerrain(vUv);
  } else {
    fragColor = computeNormalAndAo(vUv);
  }
}
