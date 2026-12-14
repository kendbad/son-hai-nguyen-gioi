// Shared GLSL utilities, world heightfield sampling, planetary curvature,
// Rayleigh/Mie sky, aerial perspective, shadows, and triplanar primordial PBR.

uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uGroundAmbient;
uniform vec3 uCloudTint;
uniform vec4 uCloudParams;    // x=coverage, y=density, z=altitude, w=thickness
uniform vec4 uCloudSeaParams; // x=density, y=altitude, z=seaFogDensity, w=fogDensity
uniform vec4 uWindParams;     // xy=windDir, z=windSpeed, w=waveScale
uniform float uTime;
uniform float uWorldSize;
uniform float uWorldTexSize;
uniform float uPlanetRadius;
uniform highp int uShadowSteps;
uniform highp int uCloudSteps;

uniform sampler2D uWorldHeightTex;
uniform sampler2D uWorldNormalAoTex;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i);
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  vec4 nx0 = mix(vec4(n000, n010, n001, n011), vec4(n100, n110, n101, n111), u.x);
  vec2 nxy = mix(nx0.xz, nx0.yw, u.y);
  return mix(nxy.x, nxy.y, u.z);
}

const mat2 M_ROT2 = mat2(0.80, -0.60, 0.60, 0.80);

float fbm2_3(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    s += a * (vnoise(p) * 2.0 - 1.0);
    p = M_ROT2 * p * 2.04 + vec2(11.3, 7.1);
    a *= 0.5;
  }
  return s;
}

float fbm2_5(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * (vnoise(p) * 2.0 - 1.0);
    p = M_ROT2 * p * 2.03 + vec2(17.7, 9.3);
    a *= 0.5;
  }
  return s;
}

float fbm3_4(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise3(p);
    p = p * 2.04 + vec3(13.1, 7.7, 5.3);
    a *= 0.5;
  }
  return s;
}

float ridged2(vec2 p, int octs) {
  float s = 0.0;
  float a = 0.5;
  float w = 1.0;
  for (int i = 0; i < 5; i++) {
    if (i >= octs) break;
    float n = 1.0 - abs(vnoise(p) * 2.0 - 1.0);
    n = n * n * w;
    w = clamp(n * 1.7, 0.2, 1.0);
    s += n * a;
    p = M_ROT2 * p * 2.08 + vec2(19.3, 27.1);
    a *= 0.5;
  }
  return s;
}

vec4 fetchTexelClamped(sampler2D tex, ivec2 coord, int maxIdx) {
  return texelFetch(tex, clamp(coord, ivec2(0), ivec2(maxIdx)), 0);
}

vec4 sampleWorldBilinear(vec2 worldXZ) {
  float halfW = uWorldSize * 0.5;
  vec2 uv = clamp((worldXZ + halfW) / uWorldSize, 0.0, 1.0);

#ifdef HAS_FLOAT_LINEAR
  vec4 d = texture(uWorldHeightTex, uv);
#else
  float maxIdx = uWorldTexSize - 1.0;
  vec2 fc = uv * maxIdx;
  ivec2 i0 = ivec2(floor(fc));
  vec2 f = fract(fc);
  int m = int(maxIdx);
  vec4 d00 = fetchTexelClamped(uWorldHeightTex, i0, m);
  vec4 d10 = fetchTexelClamped(uWorldHeightTex, i0 + ivec2(1, 0), m);
  vec4 d01 = fetchTexelClamped(uWorldHeightTex, i0 + ivec2(0, 1), m);
  vec4 d11 = fetchTexelClamped(uWorldHeightTex, i0 + ivec2(1, 1), m);
  vec4 d = mix(mix(d00, d10, f.x), mix(d01, d11, f.x), f.y);
#endif

  float edgeDist = max(abs(worldXZ.x), abs(worldXZ.y)) - halfW;
  if (edgeDist > 0.0) {
    float t = smoothstep(0.0, 9000.0, edgeDist);
    float outerAbyss = -1550.0 + fbm2_3(worldXZ * 0.00006) * 140.0;
    d.r = mix(d.r, outerAbyss, t);
    d.g = mix(d.g, 0.0, t);
    d.b = mix(d.b, 0.0, t);
  }
  return d;
}

// Smooth Catmull-Rom bicubic sampling to eliminate grid facets on close terrain inspection
vec4 sampleWorldBicubic(vec2 worldXZ) {
  float halfW = uWorldSize * 0.5;
  float edgeDist = max(abs(worldXZ.x), abs(worldXZ.y)) - halfW;
  if (edgeDist > 400.0) {
    return sampleWorldBilinear(worldXZ);
  }

  vec2 uv = clamp((worldXZ + halfW) / uWorldSize, 0.0, 1.0);
  int m = int(uWorldTexSize) - 1;
  vec2 fc = uv * float(m);
  ivec2 i1 = ivec2(floor(fc));
  vec2 t = fract(fc);
  vec2 t2 = t * t;
  vec2 t3 = t2 * t;

  vec2 w0 = -0.5 * t3 + t2 - 0.5 * t;
  vec2 w1 = 1.5 * t3 - 2.5 * t2 + 1.0;
  vec2 w2 = -1.5 * t3 + 2.0 * t2 + 0.5 * t;
  vec2 w3 = 0.5 * t3 - 0.5 * t2;

  vec4 rows[4];
  for (int j = -1; j <= 2; j++) {
    vec4 p0 = fetchTexelClamped(uWorldHeightTex, i1 + ivec2(-1, j), m);
    vec4 p1 = fetchTexelClamped(uWorldHeightTex, i1 + ivec2( 0, j), m);
    vec4 p2 = fetchTexelClamped(uWorldHeightTex, i1 + ivec2( 1, j), m);
    vec4 p3 = fetchTexelClamped(uWorldHeightTex, i1 + ivec2( 2, j), m);
    rows[j + 1] = p0 * w0.x + p1 * w1.x + p2 * w2.x + p3 * w3.x;
  }
  vec4 d = rows[0] * w0.y + rows[1] * w1.y + rows[2] * w2.y + rows[3] * w3.y;

  if (edgeDist > 0.0) {
    float fade = smoothstep(0.0, 9000.0, edgeDist);
    d.r = mix(d.r, -1550.0, fade);
  }
  return d;
}

vec4 sampleWorldNormalAo(vec2 worldXZ) {
  float halfW = uWorldSize * 0.5;
  vec2 uv = clamp((worldXZ + halfW) / uWorldSize, 0.0, 1.0);
  vec4 na = texture(uWorldNormalAoTex, uv);
  vec3 n = normalize(na.rgb * 2.0 - 1.0);
  float edgeDist = max(abs(worldXZ.x), abs(worldXZ.y)) - halfW;
  if (edgeDist > 0.0) {
    float t = smoothstep(0.0, 6000.0, edgeDist);
    n = normalize(mix(n, vec3(0.0, 1.0, 0.0), t));
    na.a = mix(na.a, 1.0, t);
  }
  return vec4(n, na.a);
}

// Micro/meso displacement synced between terrain vertex shader & flora/water anchors
float evalTerrainMesoDetail(vec2 worldXZ, float macroH, float macroSlope, float province) {
  float landMask = smoothstep(-50.0, 20.0, macroH);
  float ridgePower = smoothstep(120.0, 1800.0, macroH) * 0.72 + macroSlope * 0.95;
  float rocky = mix(0.75, 1.45, smoothstep(0.18, 0.72, province));
  float cragLarge = (ridged2(worldXZ * 0.0014, 3) - 0.36) * 68.0 * ridgePower * rocky;
  float cragFine  = (ridged2(worldXZ * 0.0042 + vec2(7.3, -4.1), 3) - 0.38) * 26.0 * (0.4 + macroSlope);
  float strata = sin(macroH * 0.065 + fbm2_3(worldXZ * 0.00075) * 4.2) * 7.5 * macroSlope;
  return (cragLarge + cragFine + strata) * landMask;
}

vec3 applyCurvatureCameraRel(vec3 worldPos) {
  vec2 d = worldPos.xz - uCamPos.xz;
  float drop = dot(d, d) / (2.0 * uPlanetRadius);
  return vec3(d.x, worldPos.y - uCamPos.y - drop, d.y);
}

// ------------------------------------------------------------
// Atmosphere: Sky, Cloud Shadows, Terrain Shadows & Aerial Perspective
// ------------------------------------------------------------
vec3 computeSkyAtmosphere(vec3 dir, bool withSunDisk) {
  vec3 d = normalize(dir);
  float up = clamp(d.y, -0.2, 1.0);
  float horizonGlow = pow(1.0 - clamp(abs(d.y), 0.0, 1.0), 4.2);

  vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(clamp(up, 0.0, 1.0), 0.52));

  // Below horizon subtle atmospheric scatter bounce
  if (d.y < 0.0) {
    sky = mix(uSkyHorizon * 0.85, uGroundAmbient * 0.55, smoothstep(0.0, -0.35, d.y));
  }

  float cosTheta = max(dot(d, uSunDir), 0.0);
  // Mie forward scattering lobe around sun
  float mieWide = pow(cosTheta, 6.0) * 0.42;
  float mieTight = pow(cosTheta, 64.0) * 1.15;
  float sunHorizonWarmth = pow(1.0 - clamp(uSunDir.y, 0.0, 1.0), 2.0);
  vec3 mieTint = mix(uSunColor, vec3(1.0, 0.55, 0.25), sunHorizonWarmth * 0.45);
  sky += mieTint * (mieWide * (0.4 + 0.6 * horizonGlow) + mieTight) * (uSunIntensity * 0.16);

  if (withSunDisk) {
    float disk = smoothstep(0.99972, 0.99993, cosTheta);
    float corona = pow(cosTheta, 380.0) * 2.4;
    sky += uSunColor * (disk * uSunIntensity * 4.5 + corona * uSunIntensity * 0.35);
  }
  return max(sky, vec3(0.0));
}

float sampleCloudShadow(vec2 worldXZ) {
  vec2 wind = uWindParams.xy * uWindParams.z * 9.0 * uTime;
  vec2 p = (worldXZ + wind) * 0.00014;
  float n = fbm2_3(p) * 0.5 + 0.5;
  float cov = clamp(uCloudParams.x, 0.05, 0.92);
  float cloud = smoothstep(1.0 - cov - 0.14, 1.0 - cov + 0.24, n);
  return 1.0 - cloud * clamp(uCloudParams.y * 0.52, 0.0, 0.68);
}

float computeTerrainShadow(vec3 worldPos) {
  if (uSunDir.y <= 0.015 || uShadowSteps <= 0) return 0.22;
  if (max(abs(worldPos.x), abs(worldPos.z)) > uWorldSize * 0.49) return 1.0;

  vec3 sunStep = normalize(uSunDir);
  float dist = 95.0;
  float shadow = 1.0;
  float k = 5.5;
  for (int i = 0; i < 18; i++) {
    if (i >= uShadowSteps) break;
    vec3 p = worldPos + sunStep * dist;
    if (p.y > 4300.0) break;
    float h = sampleWorldBilinear(p.xz).r;
    float diff = p.y - h;
    if (diff < 0.0) {
      return 0.08;
    }
    shadow = min(shadow, clamp(k * diff / dist, 0.08, 1.0));
    dist *= 1.48;
  }
  return shadow;
}

vec3 applyAerialPerspective(vec3 color, vec3 worldPos, float cloudLit) {
  vec3 toFrag = worldPos - uCamPos;
  float dist = length(toFrag);
  vec3 rayDir = toFrag / max(dist, 1.0);

  // Distance Rayleigh/Mie atmospheric haze
  float fogD = uCloudSeaParams.w;
  float distFactor = 1.0 - exp(-dist * fogD);
  // Reduced haze for peaks high above cloud deck
  float altScale = exp(-max(0.0, worldPos.y - 450.0) * 0.00032);
  float scatter = clamp(distFactor * (0.35 + 0.65 * altScale), 0.0, 0.92);

  // Lowland valley & coastal sea mist (gentle atmospheric depth, never washing out nearby cliffs)
  float lowAlt = max(0.0, 1.0 - max(worldPos.y, 0.0) / 650.0);
  float seaMist = (1.0 - exp(-dist * 0.000018)) * lowAlt * uCloudSeaParams.z * 0.58;
  float totalFog = clamp(max(scatter, seaMist), 0.0, 0.92);

  vec3 fogColor = computeSkyAtmosphere(vec3(rayDir.x, max(rayDir.y, 0.02), rayDir.z), false);
  fogColor = mix(fogColor, fogColor * (0.72 + 0.28 * cloudLit), 0.35);

  // Subtle golden sun inscattering along view ray
  float sunAlign = pow(max(dot(rayDir, uSunDir), 0.0), 5.0);
  fogColor += uSunColor * sunAlign * uSunIntensity * 0.035 * totalFog;

  return mix(color, fogColor, totalFog);
}

// ------------------------------------------------------------
// Triplanar Primordial Geology Shading (Shared by Terrain & 3D Landmarks)
// ------------------------------------------------------------
float triplanarPattern(vec3 p, vec3 w, float freq) {
  float x = vnoise(p.yz * freq);
  float y = vnoise(p.xz * freq);
  float z = vnoise(p.xy * freq);
  return x * w.x + y * w.y + z * w.z;
}

float triplanarStrata(vec3 p, vec3 w, float tiltSeed) {
  float warp = triplanarPattern(p, w, 0.010) * 22.0 + triplanarPattern(p, w, 0.036) * 8.5;
  float tiltedY = p.y + p.x * 0.09 * sin(tiltSeed) + p.z * 0.07 * cos(tiltSeed) + warp;
  // Irregular non-periodic geological beds + vertical fracture modulation
  float bedA = vnoise(vec2(tiltedY * 0.045, p.x * 0.003 + p.z * 0.003));
  float bedB = sin(tiltedY * 0.14 + bedA * 3.6);
  float fracture = triplanarPattern(p, w, 0.085);
  return clamp(0.45 * bedA + 0.32 * (bedB * 0.5 + 0.5) + 0.23 * fracture, 0.0, 1.0);
}

vec3 computeTriplanarMicroNormal(vec3 p, vec3 macroN, float strataStrength, float roughRock, float pixelFootprint) {
  float fpFade = smoothstep(14.0, 1.1, pixelFootprint);
  float distFade = 1.0 - smoothstep(1000.0, 7500.0, length(p - uCamPos));
  float fade = fpFade * distFade;
  if (fade <= 0.01) return macroN;

  vec3 w = pow(abs(macroN), vec3(4.0));
  w /= max(w.x + w.y + w.z, 1e-4);

  // World-space rock cracks & weathered geological crevices (no moire sine stripes)
  float eps = max(0.65, pixelFootprint * 0.5);
  float c0 = triplanarPattern(p, w, 0.11) * 0.65 + triplanarPattern(p, w, 0.34) * 0.35;
  float cx = triplanarPattern(p + vec3(eps, 0.0, 0.0), w, 0.11) * 0.65 + triplanarPattern(p + vec3(eps, 0.0, 0.0), w, 0.34) * 0.35;
  float cy = triplanarPattern(p + vec3(0.0, eps, 0.0), w, 0.11) * 0.65 + triplanarPattern(p + vec3(0.0, eps, 0.0), w, 0.34) * 0.35;
  float cz = triplanarPattern(p + vec3(0.0, 0.0, eps), w, 0.11) * 0.65 + triplanarPattern(p + vec3(0.0, 0.0, eps), w, 0.34) * 0.35;

  float bedC = vnoise(vec2(p.y * 0.16 + c0 * 2.2, (p.x + p.z) * 0.02));
  float bedY = vnoise(vec2((p.y + eps) * 0.16 + cy * 2.2, (p.x + p.z) * 0.02));

  vec3 grad = vec3(cx - c0, (cy - c0) + (bedY - bedC) * 0.55 * strataStrength, cz - c0) / eps;
  grad -= macroN * dot(grad, macroN);
  return normalize(macroN - grad * (0.48 * roughRock * fade));
}

float evalSubmergedCaustics(vec3 worldPos) {
  vec2 p = worldPos.xz * 0.085 + uWindParams.xy * uTime * 0.35;
  float n1 = abs(vnoise(p) - 0.5);
  float n2 = abs(vnoise(p * 1.45 - vec2(uTime * 0.28, -uTime * 0.21)) - 0.5);
  float c = pow(clamp(1.0 - min(n1, n2) * 3.4, 0.0, 1.0), 2.5);
  float depthFade = exp(max(worldPos.y, -120.0) * 0.032);
  return c * depthFade;
}

vec3 shadePrimordialSurface(
  vec3 worldPos,
  vec3 macroN,
  float cavityAo,
  float moisture,
  float sediment,
  float province,
  bool isLandmark,
  float pixelFootprint
) {
  vec3 viewVec = uCamPos - worldPos;
  float viewDist = length(viewVec);
  vec3 V = viewVec / max(viewDist, 1e-4);

  vec3 w = pow(abs(macroN), vec3(4.0));
  w /= max(w.x + w.y + w.z, 1e-4);

  float slope = 1.0 - clamp(macroN.y, 0.0, 1.0);
  float strata = triplanarStrata(worldPos, w, province * 6.28 + worldPos.x * 0.00004);
  float grain = triplanarPattern(worldPos, w, 0.14);
  float microGrain = mix(0.5, triplanarPattern(worldPos, w, 0.55), smoothstep(16.0, 1.5, pixelFootprint));

  // Geological rock palettes (rich contrast between dark fractured crevices and sunlit rock strata)
  vec3 sedDark = vec3(0.095, 0.075, 0.065);
  vec3 sedMid  = vec3(0.28, 0.20, 0.14);
  vec3 sedWarm = vec3(0.46, 0.32, 0.21);
  vec3 sedRock = mix(sedDark, sedMid, smoothstep(0.18, 0.62, strata));
  sedRock = mix(sedRock, sedWarm, smoothstep(0.68, 0.94, strata) * 0.72);

  // Volcanic columnar basalt & obsidian
  vec3 basaltDark = vec3(0.048, 0.054, 0.064);
  vec3 basaltMid  = vec3(0.135, 0.142, 0.158);
  float columnLine = vnoise(vec2(worldPos.x * 0.18 + grain * 1.6, worldPos.z * 0.18 - grain * 1.4));
  vec3 basaltRock = mix(basaltDark, basaltMid, smoothstep(0.18, 0.82, strata * 0.55 + columnLine * 0.45));

  // Alpine metamorphic slate & pale granite
  vec3 alpineDark = vec3(0.085, 0.095, 0.115);
  vec3 alpinePale = vec3(0.34, 0.36, 0.39);
  vec3 alpineRock = mix(alpineDark, alpinePale, smoothstep(0.22, 0.85, strata * 0.65 + grain * 0.35));

  // Rift canyon mineral strata (oxidized ochre, jade-copper, iron slate)
  vec3 riftIron = vec3(0.38, 0.15, 0.09);
  vec3 riftJade = vec3(0.12, 0.24, 0.21);
  vec3 riftRock = mix(sedRock, riftIron, smoothstep(0.42, 0.82, sin(strata * 5.2) * 0.5 + 0.5) * 0.68);
  riftRock = mix(riftRock, riftJade, smoothstep(0.60, 0.92, cos(strata * 7.8 + grain * 2.0) * 0.5 + 0.5) * 0.45);

  vec3 bedrock = sedRock;
  bedrock = mix(bedrock, alpineRock, smoothstep(0.22, 0.42, province) * (1.0 - smoothstep(0.48, 0.62, province)));
  bedrock = mix(bedrock, basaltRock, smoothstep(0.45, 0.62, province) * (1.0 - smoothstep(0.66, 0.78, province)));
  bedrock = mix(bedrock, riftRock, smoothstep(0.68, 0.84, province));
  bedrock *= 0.82 + 0.36 * microGrain;

  vec3 albedo = bedrock;
  float roughness = mix(0.86, 0.66, strata * 0.5 + microGrain * 0.5);

  // Coastal Sand & Volcanic Shingle near sea level (-8m..+10m) on gentle slopes
  float beachMask = smoothstep(-10.0, 2.0, worldPos.y) * (1.0 - smoothstep(4.0, 12.0, worldPos.y)) * (1.0 - smoothstep(0.08, 0.22, slope));
  vec3 coastSand = mix(vec3(0.42, 0.38, 0.30), vec3(0.11, 0.11, 0.12), smoothstep(0.42, 0.65, province));
  albedo = mix(albedo, coastSand, beachMask * 0.88);

  // Moss, Ancient Valley Forest Ground & Highland Meadow (keep sheer cliffs strictly rocky!)
  float vegAlt = smoothstep(5.0, 52.0, worldPos.y) * (1.0 - smoothstep(1820.0, 2480.0, worldPos.y));
  float vegSlope = 1.0 - smoothstep(0.15, 0.36, slope);
  float barrenVolcano = smoothstep(0.52, 0.64, province) * smoothstep(850.0, 2000.0, worldPos.y);
  float vegMask = vegAlt * vegSlope * (1.0 - barrenVolcano * 0.88) * smoothstep(0.04, 0.35, moisture + 0.24);

  vec3 valleyEmerald = vec3(0.032, 0.078, 0.034);
  vec3 highlandOlive = vec3(0.075, 0.112, 0.048);
  vec3 mossTint = mix(valleyEmerald, highlandOlive, smoothstep(420.0, 1600.0, worldPos.y) * 0.75 + grain * 0.35);
  mossTint *= 0.74 + 0.52 * fbm2_3(worldPos.xz * 0.0085);
  albedo = mix(albedo, mossTint, vegMask * 0.92);
  roughness = mix(roughness, 0.92, vegMask * 0.75);

  // Riverbed Silt & Moisture Darkening
  float riverBed = smoothstep(0.46, 0.82, moisture) * (1.0 - smoothstep(0.15, 0.45, slope)) * smoothstep(15.0, 120.0, worldPos.y);
  albedo = mix(albedo, vec3(0.09, 0.10, 0.085), riverBed * 0.52);

  // High-Altitude Snow & Alpine Ice (> 2,150 m)
  float snowAlt = smoothstep(2120.0, 2780.0, worldPos.y + fbm2_3(worldPos.xz * 0.0012) * 240.0);
  float snowSlope = 1.0 - smoothstep(0.32, 0.65, slope);
  float snowMask = clamp(snowAlt * snowSlope + smoothstep(3100.0, 3650.0, worldPos.y) * 0.48, 0.0, 1.0);
  albedo = mix(albedo, vec3(0.84, 0.88, 0.93), snowMask);
  roughness = mix(roughness, 0.38, snowMask);

  // Wet Glossy Coastal Splash Zone (-2m .. +7.5m)
  float wetZone = smoothstep(-2.0, 0.5, worldPos.y) * (1.0 - smoothstep(2.5, 8.2, worldPos.y));
  albedo *= mix(1.0, 0.48, wetZone);
  roughness = mix(roughness, 0.15, wetZone);

  // Compute pixel-filtered micro-normal
  float microStrata = mix(1.0, 0.15, vegMask + snowMask * 0.8);
  vec3 N = computeTriplanarMicroNormal(worldPos, macroN, microStrata, mix(1.0, 0.35, vegMask), pixelFootprint);

  // Lighting: GGX specular + wrapped diffuse + sky/ground ambient + terrain/cloud shadows
  float sunVis = isLandmark ? 0.92 : computeTerrainShadow(worldPos + macroN * 8.0);
  float cloudVis = sampleCloudShadow(worldPos.xz);
  float totalSunVis = sunVis * cloudVis;

  vec3 L = uSunDir;
  vec3 H = normalize(L + V);
  float NdotL = max(dot(N, L), 0.0);
  float NdotV = max(dot(N, V), 0.001);
  float NdotH = max(dot(N, H), 0.0);
  float VdotH = max(dot(V, H), 0.0);

  // Cook-Torrance GGX
  float a = max(roughness * roughness, 0.04);
  float a2 = a * a;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  float D = a2 / (3.14159265 * denom * denom);
  float k = (roughness + 1.0);
  k = (k * k) * 0.125;
  float G = (NdotV / (NdotV * (1.0 - k) + k)) * (NdotL / (NdotL * (1.0 - k) + k));
  vec3 F0 = mix(vec3(0.035), vec3(0.06), wetZone);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - VdotH, 5.0);
  vec3 spec = (D * G * F) / max(4.0 * NdotV * NdotL, 0.001);

  vec3 sunLight = uSunColor * uSunIntensity * totalSunVis;
  vec3 direct = (albedo * 0.31830988 + spec) * sunLight * NdotL;

  // Hemisphere sky & ground bounce ambient
  float skyFill = 0.5 + 0.5 * N.y;
  vec3 skyAmb = mix(uGroundAmbient, mix(uSkyHorizon, uSkyZenith, 0.45) * 0.65, skyFill);
  vec3 ambient = albedo * skyAmb * cavityAo * (0.65 + 0.35 * cloudVis);

  vec3 lit = direct + ambient;

  // 10. Submerged Reef & Abyssal Seabed Caustics (y < 0)
  if (worldPos.y < 0.0) {
    float caustics = evalSubmergedCaustics(worldPos) * cloudVis * max(uSunDir.y, 0.08);
    lit += albedo * uSunColor * caustics * 2.1;
    // Slight seabed turquoise mineral scatter on shallow shelves
    float shallow = smoothstep(-85.0, -2.0, worldPos.y);
    lit = mix(lit * vec3(0.55, 0.72, 0.92), lit, shallow);
  }

  // Only apply aerial perspective above water (ocean pass handles underwater optical scattering)
  if (worldPos.y >= -0.5 || uCamPos.y >= 0.0) {
    if (uCamPos.y >= 0.0 && worldPos.y >= 0.0) {
      lit = applyAerialPerspective(lit, worldPos, cloudVis);
    }
  }
  return lit;
}
