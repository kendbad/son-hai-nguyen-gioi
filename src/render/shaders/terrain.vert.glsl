#version 300 es
precision highp float;

layout(location = 0) in vec4 aClipVert; // x=gx, y=gz, z=ring, w=morph + 2.0*isBorder

uniform mat4 uViewProj;
uniform float uBaseStep;
uniform float uMaxRing;

#include "common.glsl"

out vec3 vWorldPos;
out vec3 vMacroNormal;
out float vCavityAo;
out float vMoisture;
out float vSediment;
out float vProvince;

void main() {
  float ring = aClipVert.z;
  float rawW = aClipVert.w;
  float isInner = step(3.5, rawW);
  float rem = rawW - isInner * 4.0;
  float isOuter = step(1.5, rem);
  float morph = clamp(rem - isOuter * 2.0, 0.0, 1.0);

  float stepSize = uBaseStep * exp2(ring);
  float nextStep = stepSize * 2.0;

  // Snap center to next-coarser step so transitions remain stable while moving
  vec2 ringCenter = floor(uCamPos.xz / nextStep + 0.5) * nextStep;
  vec2 localCoord = aClipVert.xy;

  // On outer ring extend smoothly past 200 km horizon
  if (ring >= uMaxRing - 0.5 && isOuter > 0.5) {
    localCoord *= 1.8;
  }

  vec2 worldXZ = ringCenter + localCoord * stepSize;

  // Smooth morph toward coarser grid positions near outer edge of each ring
  vec2 snappedCoarse = floor(worldXZ / nextStep + 0.5) * nextStep;
  worldXZ = mix(worldXZ, snappedCoarse, morph * (1.0 - step(uMaxRing - 0.5, ring)));

  vec4 wd = sampleWorldBicubic(worldXZ);
  vec4 na = sampleWorldNormalAo(worldXZ);
  float macroSlope = 1.0 - clamp(na.y, 0.0, 1.0);

  float mesoFade = 1.0 - smoothstep(1400.0, 14000.0, length(worldXZ - uCamPos.xz));
  float meso = evalTerrainMesoDetail(worldXZ, wd.r, macroSlope, wd.a) * mesoFade;
  float worldY = wd.r + meso;

  // Tuck ONLY hidden inner seam of coarser rings slightly beneath finer ring (zero visible cracks)
  if (isInner > 0.5) {
    worldY -= max(1.8, stepSize * 0.08);
  }

  vec3 worldPos = vec3(worldXZ.x, worldY, worldXZ.y);
  vWorldPos = worldPos;
  vMacroNormal = na.xyz;
  vCavityAo = na.w;
  vMoisture = wd.g;
  vSediment = wd.b;
  vProvince = wd.a;

  vec3 camRel = applyCurvatureCameraRel(worldPos);
  gl_Position = uViewProj * vec4(camRel, 1.0);
}
