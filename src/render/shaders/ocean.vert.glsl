#version 300 es
precision highp float;

layout(location = 0) in vec4 aClipVert;

uniform mat4 uViewProj;
uniform float uBaseStep;
uniform float uMaxRing;

#include "common.glsl"

out vec3 vWorldPos;
out vec3 vWaveNormal;
out float vWaveCrest;
out float vSeabedY;
out float vDistFade;

// 6 directional wave components (dirX, dirZ, steepness, wavelength)
vec3 gerstnerSum(vec2 xz, float ampScale, float distFade, float stepSize, out vec3 outN, out float outCrest) {
  vec4 waves[6];
  vec2 wd = normalize(uWindParams.xy);
  vec2 perp = vec2(-wd.y, wd.x);

  // Macro swells + mid wind waves
  waves[0] = vec4(wd * 0.94 + perp * 0.34, 0.22, 165.0);
  waves[1] = vec4(wd * 0.78 - perp * 0.62, 0.18, 102.0);
  waves[2] = vec4(wd * 0.45 + perp * 0.89, 0.14, 64.0);
  waves[3] = vec4(wd * 0.98 - perp * 0.19, 0.11, 38.0);
  waves[4] = vec4(wd * 0.62 + perp * 0.78, 0.08, 22.0);
  waves[5] = vec4(wd * 0.88 - perp * 0.47, 0.06, 12.5);

  vec3 disp = vec3(0.0);
  vec3 tangX = vec3(1.0, 0.0, 0.0);
  vec3 tangZ = vec3(0.0, 0.0, 1.0);
  float crestSum = 0.0;

  float clampedScale = clamp(ampScale, 0.25, 1.35);
  for (int i = 0; i < 6; i++) {
    vec2 dir = normalize(waves[i].xy);
    float wl = waves[i].w;
    // Nyquist filter: smoothly suppress vertex waves shorter than ~3.5x grid cell spacing
    float nyquist = smoothstep(stepSize * 2.8, stepSize * 6.5, wl);
    float steep = waves[i].z * 0.78 * distFade * nyquist;
    if (steep < 0.002) continue;

    float k = 6.2831853 / wl;
    float c = sqrt(9.81 / k);
    float amp = (steep / k) * clampedScale;

    float phase = k * dot(dir, xz) - c * k * uTime * (0.78 + 0.18 * uWindParams.w);
    float s = sin(phase);
    float cs = cos(phase);

    disp.x += dir.x * (amp * cs);
    disp.z += dir.y * (amp * cs);
    disp.y += amp * s;

    float wa = k * amp;
    tangX += vec3(-dir.x * dir.x * wa * s, dir.x * wa * cs, -dir.x * dir.y * wa * s);
    tangZ += vec3(-dir.x * dir.y * wa * s, dir.y * wa * cs, -dir.y * dir.y * wa * s);
    crestSum += max(0.0, s) * steep;
  }

  outN = normalize(cross(tangZ, tangX));
  if (outN.y < 0.0) outN = -outN;
  outCrest = clamp(crestSum * 0.95, 0.0, 1.0);
  return disp;
}

void main() {
  float ring = aClipVert.z;
  float rawW = aClipVert.w;
  float isInner = step(3.5, rawW);
  float rem = rawW - isInner * 4.0;
  float isOuter = step(1.5, rem);
  float morph = clamp(rem - isOuter * 2.0, 0.0, 1.0);

  float stepSize = uBaseStep * exp2(ring);
  float nextStep = stepSize * 2.0;

  vec2 ringCenter = floor(uCamPos.xz / nextStep + 0.5) * nextStep;
  vec2 localCoord = aClipVert.xy;

  if (ring >= uMaxRing - 0.5 && isOuter > 0.5) {
    localCoord *= 9.0; // Extend outer ocean ring ~360km to planetary horizon
  }

  vec2 worldXZ = ringCenter + localCoord * stepSize;
  vec2 snappedCoarse = floor(worldXZ / nextStep + 0.5) * nextStep;
  worldXZ = mix(worldXZ, snappedCoarse, morph * (1.0 - step(uMaxRing - 0.5, ring)));

  float seabedY = sampleWorldBilinear(worldXZ).r;
  float waterDepth = max(0.0, -seabedY);
  float depthAtten = 0.18 + 0.82 * smoothstep(1.5, 42.0, waterDepth);

  float camDist = length(worldXZ - uCamPos.xz);
  float distFade = 1.0 - smoothstep(2800.0, 26000.0, camDist);

  vec3 waveN;
  float crest;
  vec3 disp = gerstnerSum(worldXZ, depthAtten * uWindParams.w, distFade, stepSize, waveN, crest);

  // Subtle tuck on hidden inner seam of coarser rings
  if (isInner > 0.5) {
    disp.y -= 0.12;
  }

  vec3 worldPos = vec3(worldXZ.x + disp.x, disp.y, worldXZ.y + disp.z);
  vWorldPos = worldPos;
  vWaveNormal = waveN;
  vWaveCrest = crest * depthAtten;
  vSeabedY = seabedY;
  vDistFade = distFade;

  vec3 camRel = applyCurvatureCameraRel(worldPos);
  gl_Position = uViewProj * vec4(camRel, 1.0);
}
