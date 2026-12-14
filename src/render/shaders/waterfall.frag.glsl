#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vNormal;
in vec4 vParams;
in vec2 vQuadUv;

out vec4 fragColor;

uniform sampler2D uBgDepthTex;
uniform vec2 uViewportSize;
uniform float uNear;
uniform float uFar;

#include "common.glsl"

float linearizeDepth(float z) {
  float ndc = z * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / max(uFar + uNear - ndc * (uFar - uNear), 1e-4);
}

void main() {
  vec2 screenUv = gl_FragCoord.xy / uViewportSize;
  float sceneLin = linearizeDepth(texture(uBgDepthTex, screenUv).r);
  float fragLin = linearizeDepth(gl_FragCoord.z);
  float depthDiff = max(0.0, sceneLin - fragLin);

  float cloudVis = sampleCloudShadow(vWorldPos.xz);
  vec3 V = normalize(uCamPos - vWorldPos);

  if (vParams.w > 0.5) {
    // Delicate translucent spray & mist plume (never obscures falling water sheets)
    float r = length(vQuadUv);
    if (r > 1.0) discard;

    float cycle = vParams.x;
    float lifeAlpha = smoothstep(0.0, 0.25, cycle) * (1.0 - smoothstep(0.42, 1.0, cycle));
    float radial = pow(clamp(1.0 - r * r, 0.0, 1.0), 2.1);
    float swirl = fbm2_3(vQuadUv * 2.6 + vec2(uTime * 0.25, -uTime * 0.35 + vParams.z * 7.0)) * 0.5 + 0.5;
    float softDepth = smoothstep(0.0, 56.0, depthDiff);

    float alpha = radial * lifeAlpha * softDepth * (0.35 + 0.65 * swirl) * 0.11;
    if (alpha < 0.004) discard;

    float forwardSun = pow(max(dot(-V, uSunDir), 0.0), 3.0);
    vec3 mistLit = mix(uSkyHorizon * 0.62, vec3(0.76, 0.85, 0.90), 0.42) * (0.45 + 0.55 * cloudVis);
    mistLit += uSunColor * uSunIntensity * (0.06 + 0.12 * forwardSun) * cloudVis;
    mistLit = applyAerialPerspective(mistLit, vWorldPos, cloudVis);

    fragColor = vec4(mistLit, alpha);
    return;
  }

  // Multi-layered falling waterfall curtains with braided rock channels & turquoise core
  float u = vParams.x;
  float v = vParams.y;
  float layer = vParams.z;

  float channel = vnoise(vec2(u * 13.0 + layer * 2.3, v * 2.2)) * 0.72 + 0.28;
  float edgeMask = smoothstep(0.0, 0.12, u) * smoothstep(1.0, 0.88, u);
  float sideBreak = smoothstep(0.28, 0.68, channel * edgeMask + 0.08 * (1.0 - v));

  float accelV = v + 0.38 * v * v;
  vec2 streakUv1 = vec2(u * 22.0 + layer * 3.7, accelV * 6.0 - uTime * 2.6);
  vec2 streakUv2 = vec2(u * 52.0 - layer * 1.9, accelV * 13.0 - uTime * 4.1);
  float streakA = fbm2_3(streakUv1) * 0.5 + 0.5;
  float streakB = vnoise(streakUv2);

  float bottomBreak = 1.0 - smoothstep(0.86, 1.0, v) * (1.0 - streakA * 0.6);
  float coreDensity = smoothstep(0.22, 0.78, streakA * 0.62 + streakB * 0.38);

  float softEdge = smoothstep(0.0, 8.0, depthDiff);
  float alpha = clamp(sideBreak * bottomBreak * (0.48 + 0.52 * coreDensity) * softEdge * (0.90 - layer * 0.16), 0.0, 0.96);
  if (alpha < 0.01) discard;

  vec3 N = normalize(vNormal + vec3((streakA - 0.5) * 0.42, 0.0, (streakB - 0.5) * 0.42));
  float NdotL = max(dot(N, uSunDir), 0.0);
  float backScatter = pow(max(dot(-V, uSunDir), 0.0), 2.5);

  vec3 waterCore = vec3(0.16, 0.42, 0.49);
  vec3 foamWhite = vec3(0.88, 0.94, 0.98);
  vec3 albedo = mix(waterCore, foamWhite, smoothstep(0.30, 0.76, coreDensity + v * 0.22));

  vec3 ambient = mix(uGroundAmbient, uSkyHorizon, 0.58) * 0.52;
  vec3 sunLit = uSunColor * uSunIntensity * (NdotL * 0.24 + backScatter * 0.20 + 0.06) * cloudVis;
  vec3 col = albedo * (ambient + sunLit);
  col = applyAerialPerspective(col, vWorldPos, cloudVis);

  fragColor = vec4(col, alpha);
}
