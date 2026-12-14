#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vMacroNormal;
in float vCavityAo;
in float vMoisture;
in float vSediment;
in float vProvince;

out vec4 fragColor;

#include "common.glsl"

void main() {
  // Smooth finite-difference meso detail normal to eliminate flat clipmap triangle facets
  float pxFoot = length(fwidth(vWorldPos));
  float nearFade = 1.0 - smoothstep(1800.0, 12000.0, length(vWorldPos - uCamPos));
  vec3 macroN = normalize(vMacroNormal);
  if (nearFade > 0.01) {
    float eps = max(3.5, pxFoot * 0.75);
    float baseH = sampleWorldBilinear(vWorldPos.xz).r;
    float macroSlope = clamp(1.0 - macroN.y, 0.0, 1.0);
    float mC = evalTerrainMesoDetail(vWorldPos.xz, baseH, macroSlope, vProvince);
    float mX = evalTerrainMesoDetail(vWorldPos.xz + vec2(eps, 0.0), baseH, macroSlope, vProvince);
    float mZ = evalTerrainMesoDetail(vWorldPos.xz + vec2(0.0, eps), baseH, macroSlope, vProvince);
    vec2 grad = clamp(vec2(mX - mC, mZ - mC) / eps, vec2(-1.4), vec2(1.4));
    macroN = normalize(macroN + vec3(-grad.x, 0.0, -grad.y) * 0.58 * nearFade);
  }

  vec3 color = shadePrimordialSurface(
    vWorldPos,
    macroN,
    vCavityAo,
    vMoisture,
    vSediment,
    vProvince,
    false,
    pxFoot
  );
  fragColor = vec4(color, 1.0);
}
