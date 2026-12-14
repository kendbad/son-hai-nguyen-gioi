#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aMatAo;    // x=ao, y=isFoliage
layout(location = 3) in vec4 iPlacement; // x=worldX, y=worldZ, z=heightScale, w=radiusScale
layout(location = 4) in vec4 iMeta;      // x=yaw, y=hueShift, z=windSeed, w=unused

uniform mat4 uViewProj;

#include "common.glsl"

out vec3 vWorldPos;
out vec3 vWorldNormal;
out float vAo;
out float vIsFoliage;
out float vHueShift;

void main() {
  vec2 baseXZ = iPlacement.xy;
  vec4 wd = sampleWorldBicubic(baseXZ);
  vec4 na = sampleWorldNormalAo(baseXZ);
  float macroSlope = 1.0 - clamp(na.y, 0.0, 1.0);
  float mesoFade = 1.0 - smoothstep(1400.0, 14000.0, length(baseXZ - uCamPos.xz));
  float groundY = wd.r + evalTerrainMesoDetail(baseXZ, wd.r, macroSlope, wd.a) * mesoFade;

  float yaw = iMeta.x;
  float c = cos(yaw);
  float s = sin(yaw);

  vec3 local = vec3(aPos.x * iPlacement.w, aPos.y * iPlacement.z, aPos.z * iPlacement.w);
  // Gentle wind sway near tree crown
  float swayPhase = uTime * (1.15 + uWindParams.z * 0.05) + iMeta.z * 6.2831;
  float swayAmt = max(0.0, aPos.y) * max(0.0, aPos.y) * (0.35 + 0.04 * uWindParams.z);
  local.x += uWindParams.x * sin(swayPhase) * swayAmt;
  local.z += uWindParams.y * cos(swayPhase * 0.87) * swayAmt;

  vec3 rotated = vec3(local.x * c - local.z * s, local.y, local.x * s + local.z * c);
  vec3 worldPos = vec3(baseXZ.x, groundY - 0.8, baseXZ.y) + rotated;

  vec3 nRot = normalize(vec3(aNormal.x * c - aNormal.z * s, aNormal.y, aNormal.x * s + aNormal.z * c));
  vWorldPos = worldPos;
  vWorldNormal = nRot;
  vAo = aMatAo.x * na.w;
  vIsFoliage = aMatAo.y;
  vHueShift = iMeta.y;

  vec3 camRel = applyCurvatureCameraRel(worldPos);
  gl_Position = uViewProj * vec4(camRel, 1.0);
}
