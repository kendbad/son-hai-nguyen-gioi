#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vWorldNormal;
in float vAo;
in float vIsFoliage;
in float vHueShift;

out vec4 fragColor;

#include "common.glsl"

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(uCamPos - vWorldPos);

  vec3 barkCol = vec3(0.08, 0.058, 0.044);
  vec3 deepPine = vec3(0.016, 0.046, 0.024);
  vec3 olivePine = vec3(0.044, 0.078, 0.032);
  vec3 sunlitTip = vec3(0.078, 0.115, 0.048);

  vec3 foliage = mix(deepPine, olivePine, clamp(vHueShift, 0.0, 1.0));
  foliage = mix(foliage, sunlitTip, smoothstep(0.6, 1.0, vAo) * 0.45);
  vec3 albedo = mix(barkCol, foliage, vIsFoliage);

  float cloudVis = sampleCloudShadow(vWorldPos.xz);
  float sunVis = computeTerrainShadow(vWorldPos + vec3(0.0, 8.0, 0.0));
  float totalVis = sunVis * cloudVis;

  // Wrapped foliage diffuse + sunlit canopy translucency
  float NdotL = max(dot(N, uSunDir) * 0.65 + 0.35, 0.0);
  float translucency = pow(max(dot(-V, uSunDir), 0.0), 3.0) * vIsFoliage * 0.42;

  vec3 sunLight = uSunColor * uSunIntensity * totalVis;
  vec3 direct = albedo * 0.3183 * sunLight * (NdotL + translucency);
  vec3 amb = albedo * mix(uGroundAmbient, uSkyHorizon * 0.65, 0.4 + 0.6 * max(N.y, 0.0)) * vAo;

  vec3 col = direct + amb;
  col = applyAerialPerspective(col, vWorldPos, cloudVis);
  fragColor = vec4(col, 1.0);
}
