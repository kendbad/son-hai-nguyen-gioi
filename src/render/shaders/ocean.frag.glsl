#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vWaveNormal;
in float vWaveCrest;
in float vSeabedY;
in float vDistFade;

out vec4 fragColor;

uniform sampler2D uBgColorTex;
uniform sampler2D uBgDepthTex;
uniform vec2 uViewportSize;
uniform float uNear;
uniform float uFar;

#include "common.glsl"

float linearizeDepth(float z) {
  float ndc = z * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / max(uFar + uNear - ndc * (uFar - uNear), 1e-4);
}

// Multi-scale pixel-footprint-filtered ocean normals (zero specular aliasing at any distance)
vec3 computeOceanFragmentNormal(vec2 xz, float pxSize) {
  float swellFade = smoothstep(95.0, 9.0, pxSize);
  float chopFade  = smoothstep(13.0, 1.6, pxSize);
  float fineFade  = smoothstep(3.6, 0.42, pxSize);

  vec2 wind = uWindParams.xy * uWindParams.z * 0.42;
  vec2 gradSum = vec2(0.0);
  const mat2 M_ROT_B = mat2(0.54, -0.84, 0.84, 0.54);

  if (swellFade > 0.005) {
    vec2 sp1 = M_ROT2 * (xz * 0.026) + wind * uTime * 0.34;
    vec2 sp2 = M_ROT_B * (xz * 0.045) - wind.yx * uTime * 0.26;
    float epsM = 2.2;
    float m0 = fbm2_3(sp1) * 0.62 + vnoise(sp2) * 0.38;
    float mx = fbm2_3(sp1 + M_ROT2 * vec2(epsM * 0.026, 0.0)) * 0.62 + vnoise(sp2 + M_ROT_B * vec2(epsM * 0.045, 0.0)) * 0.38;
    float mz = fbm2_3(sp1 + M_ROT2 * vec2(0.0, epsM * 0.026)) * 0.62 + vnoise(sp2 + M_ROT_B * vec2(0.0, epsM * 0.045)) * 0.38;
    gradSum += vec2((m0 - mx) / epsM, (m0 - mz) / epsM) * 2.1 * (0.65 + 0.35 * uWindParams.w) * swellFade;
  }

  if (chopFade > 0.005) {
    vec2 cp1 = M_ROT2 * (xz * 0.13) + wind * uTime * 0.92;
    vec2 cp2 = M_ROT_B * (xz * 0.24) - wind.yx * uTime * 1.1;
    float epsC = 0.65;
    float c0 = vnoise(cp1) * 0.62 + vnoise(cp2) * 0.38;
    float cx = vnoise(cp1 + M_ROT2 * vec2(epsC * 0.13, 0.0)) * 0.62 + vnoise(cp2 + M_ROT_B * vec2(epsC * 0.24, 0.0)) * 0.38;
    float cz = vnoise(cp1 + M_ROT2 * vec2(0.0, epsC * 0.13)) * 0.62 + vnoise(cp2 + M_ROT_B * vec2(0.0, epsC * 0.24)) * 0.38;
    gradSum += vec2((c0 - cx) / epsC, (c0 - cz) / epsC) * 0.42 * (0.65 + 0.35 * uWindParams.w) * chopFade;
  }

  if (fineFade > 0.005) {
    vec2 fp1 = xz * 0.46 + wind * uTime * 1.45;
    vec2 fp2 = M_ROT2 * (xz * 0.88) - wind.yx * uTime * 1.85;
    float epsF = 0.22;
    float f0 = vnoise(fp1) * 0.6 + vnoise(fp2) * 0.4;
    float fx = vnoise(fp1 + vec2(epsF * 0.46, 0.0)) * 0.6 + vnoise(fp2 + M_ROT2 * vec2(epsF * 0.88, 0.0)) * 0.4;
    float fz = vnoise(fp1 + vec2(0.0, epsF * 0.46)) * 0.6 + vnoise(fp2 + M_ROT2 * vec2(0.0, epsF * 0.88)) * 0.4;
    gradSum += vec2((f0 - fx) / epsF, (f0 - fz) / epsF) * 0.10 * fineFade;
  }

  return normalize(vec3(gradSum.x, 1.0, gradSum.y));
}

void main() {
  vec2 screenUv = gl_FragCoord.xy / uViewportSize;
  float bgRawDepth = texture(uBgDepthTex, screenUv).r;
  float bgLin = linearizeDepth(bgRawDepth);
  float surfLin = linearizeDepth(gl_FragCoord.z);

  vec3 viewVec = uCamPos - vWorldPos;
  float viewDist = length(viewVec);
  vec3 V = viewVec / max(viewDist, 1e-4);

  // Screen-space world footprint in meters per pixel for Toksvig roughness & ripple AA
  float pxSize = max(length(dFdx(vWorldPos.xz)), length(dFdy(vWorldPos.xz)));
  vec3 fragN = computeOceanFragmentNormal(vWorldPos.xz, pxSize);
  vec3 N = normalize(vec3(vWaveNormal.x + fragN.x, vWaveNormal.y * fragN.y, vWaveNormal.z + fragN.z));

  float cloudVis = sampleCloudShadow(vWorldPos.xz);

  // -------------------------------------------------------
  // Underwater Backface Mode (Snell's Window + TIR)
  // -------------------------------------------------------
  if (!gl_FrontFacing || uCamPos.y < -0.25) {
    vec3 Ndown = -N;
    vec3 I = -V;
    float n1 = 1.333;
    float cosI = clamp(dot(-I, Ndown), 0.0, 1.0);
    float snellWindow = smoothstep(0.62, 0.74, cosI);
    vec3 refrDir = refract(I, Ndown, n1);
    vec3 aboveSky = computeSkyAtmosphere(normalize(vec3(refrDir.x, max(abs(refrDir.y), 0.06), refrDir.z)), true);
    vec3 tirColor = vec3(0.008, 0.048, 0.095) * (0.55 + 0.45 * max(uSunDir.y, 0.1));
    vec3 col = mix(tirColor, aboveSky * vec3(0.55, 0.88, 0.96), snellWindow);
    float sparkle = pow(max(dot(reflect(I, Ndown), -uSunDir), 0.0), 32.0) * 0.45;
    col += uSunColor * sparkle * cloudVis;
    fragColor = vec4(col, 1.0);
    return;
  }

  // Exact bicubic heightfield depth eliminates bilinear coastline grid creases
  float seabedExact = sampleWorldBicubic(vWorldPos.xz).r;
  float verticalDepth = max(0.0, vWorldPos.y - seabedExact);
  float rayWaterDepth = bgRawDepth < 0.99998 ? max(0.0, bgLin - surfLin) : verticalDepth * 1.4;
  float nearShoreBlend = smoothstep(3200.0, 500.0, viewDist) * smoothstep(42.0, 4.0, verticalDepth);
  float opticalDepth = mix(max(verticalDepth * 1.35, 0.12), min(rayWaterDepth, max(verticalDepth * 1.8, 0.12)), nearShoreBlend);

  // Refracted background sample (shallow reefs & coastal boulders)
  vec2 refractOffset = N.xz * clamp(opticalDepth * 0.0022, 0.0, 0.020) / max(viewDist * 0.008, 1.0);
  vec2 refrUv = clamp(screenUv + refractOffset, vec2(0.002), vec2(0.998));
  float refrDepth = linearizeDepth(texture(uBgDepthTex, refrUv).r);
  if (refrDepth < surfLin) refrUv = screenUv;
  vec3 seabedCol = texture(uBgColorTex, refrUv).rgb;

  // Beer-Lambert wavelength absorption (turquoise coast -> sapphire mid -> dark indigo abyss)
  vec3 absorbSigma = vec3(0.32, 0.092, 0.048);
  vec3 transmittance = exp(-absorbSigma * min(opticalDepth, 180.0));

  vec3 shallowScatter = vec3(0.024, 0.25, 0.28) * (0.45 + 0.55 * max(uSunDir.y, 0.10));
  vec3 deepScatter = vec3(0.004, 0.025, 0.068) * (0.42 + 0.58 * max(uSunDir.y, 0.14));
  vec3 waterBodyColor = mix(deepScatter, shallowScatter, exp(-opticalDepth * 0.036)) * cloudVis;
  vec3 refractedBody = mix(waterBodyColor, seabedCol, transmittance);

  // Subsurface Scattering (jade-cyan glow through backlit wave crests)
  float sssForward = pow(max(dot(-V, uSunDir + N * 0.45), 0.0), 4.0);
  float waveThick = clamp(vWaveCrest * 0.78 + max(0.0, vWorldPos.y) * 0.16, 0.0, 1.0);
  vec3 sssCol = vec3(0.02, 0.30, 0.29) * uSunColor * (sssForward * 1.15 + 0.16) * waveThick * cloudVis * uSunIntensity * 0.16;

  // Fresnel sky + cloud reflection
  float NdotV = max(dot(N, V), 0.001);
  float fresnel = 0.020 + 0.980 * pow(1.0 - NdotV, 5.0);
  vec3 R = reflect(-V, N);
  R.y = max(R.y, 0.015);
  vec3 skyRefl = computeSkyAtmosphere(R, false);
  float cloudReflNoise = fbm2_3((vWorldPos.xz + R.xz * 2400.0) * 0.00018 + uWindParams.xy * uTime * 0.04);
  float cloudRefl = smoothstep(0.65 - uCloudParams.x * 0.45, 0.95 - uCloudParams.x * 0.3, cloudReflNoise * 0.5 + 0.5);
  skyRefl = mix(skyRefl, uCloudTint * max(uSunDir.y + 0.25, 0.42) * 0.95, cloudRefl * 0.36 * (1.0 - R.y));

  // Footprint-filtered GGX sun glitter with swell slope dispersion (smooth silky ocean highlights)
  vec3 H = normalize(uSunDir + V);
  float NdotH = max(dot(N, H), 0.0);
  float slopeDisp = (1.0 - clamp(vWaveNormal.y, 0.0, 1.0)) * 0.16;
  float rough = clamp(0.105 + slopeDisp + smoothstep(1.2, 34.0, pxSize) * 0.28 + (1.0 - NdotV) * 0.10, 0.105, 0.44);
  float a2 = rough * rough;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  float specD = a2 / (3.14159265 * denom * denom);
  float sunCoastalVis = viewDist < 16000.0 && verticalDepth < 85.0 ? computeTerrainShadow(vWorldPos + vec3(0.0, 4.0, 0.0)) : 1.0;
  vec3 sunGlitter = uSunColor * uSunIntensity * specD * fresnel * cloudVis * sunCoastalVis * 0.22;

  vec3 oceanCol = mix(refractedBody + sssCol, skyRefl, fresnel) + sunGlitter;

  // -------------------------------------------------------
  // Foam: Feathered Coastal Surf, Waterfall Plunge Pool & Crisp Whitecaps
  // -------------------------------------------------------
  float foamMaskFade = smoothstep(42.0, 3.0, pxSize);
  float foamNoise = vnoise(vWorldPos.xz * 0.14 + uWindParams.xy * uTime * 0.55) * 0.65
                  + vnoise(vWorldPos.xz * 0.48 - uTime * 0.35) * 0.35;

  // 1. Feathered organic shoreline surf with domain warp (hides seabed grid creases)
  float coastPerturb = fbm2_3(vWorldPos.xz * 0.018) * 2.4 + (foamNoise - 0.5) * 1.4;
  float surfDepth = max(0.0, opticalDepth + coastPerturb);
  float shoreEnvelope = smoothstep(0.35, 1.8, surfDepth) * (1.0 - smoothstep(2.6, 8.8, surfDepth));
  float surfWave = sin(surfDepth * 1.8 - uTime * 2.2 + foamNoise * 3.4) * 0.5 + 0.5;
  float shoreFoam = shoreEnvelope * smoothstep(0.46, 0.84, surfWave * 0.52 + foamNoise * 0.60) * 0.82;

  // 2. Thiên Hà Đại Bộc waterfall plunge pool churning foam around (-11520, +8740)
  float dPlunge = length(vWorldPos.xz - vec2(-11520.0, 8740.0));
  float plungeMask = 1.0 - smoothstep(140.0, 480.0, dPlunge);
  float plungeRing = sin(dPlunge * 0.08 - uTime * 4.5 + foamNoise * 4.0) * 0.5 + 0.5;
  float plungeFoam = plungeMask * smoothstep(0.35, 0.78, plungeRing * 0.45 + foamNoise * 0.65 + plungeMask * 0.28);

  // 3. Restrained open-ocean breaking whitecaps
  float pixelWaveCrest = max(vWaveCrest, max(0.0, fragN.x * uWindParams.x + fragN.z * uWindParams.y) * 1.35);
  float crestFoam = smoothstep(0.78, 0.98, pixelWaveCrest * 0.84 + foamNoise * 0.36) * vDistFade * foamMaskFade;

  float totalFoam = clamp(max(max(shoreFoam, plungeFoam), crestFoam * clamp(uWindParams.w * 0.62, 0.18, 1.0)), 0.0, 1.0);
  vec3 foamAlbedo = mix(vec3(0.55, 0.64, 0.68), vec3(0.94, 0.97, 0.99), max(uSunDir.y, 0.25)) * (0.45 + 0.55 * cloudVis);
  oceanCol = mix(oceanCol, foamAlbedo, totalFoam * 0.82);

  oceanCol = applyAerialPerspective(oceanCol, vWorldPos, cloudVis);

  fragColor = vec4(oceanCol, 1.0);
}
