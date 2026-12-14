#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec4 vFlowUv; // x=uAcross, y=vAlong, z=slope, w=isLake

out vec4 fragColor;

#include "common.glsl"

void main() {
  vec3 V = normalize(uCamPos - vWorldPos);
  float isLake = vFlowUv.w;
  float edgeFade = isLake > 0.5
    ? smoothstep(0.0, 0.10, vFlowUv.x)
    : smoothstep(0.04, 0.26, vFlowUv.x) * smoothstep(0.96, 0.74, vFlowUv.x);

  // World-space current ripples (avoids coarse cross-channel ladder stripes on canyon river)
  vec2 ripUv1 = isLake > 0.5
    ? vWorldPos.xz * 0.028 + uWindParams.xy * uTime * 0.22
    : vWorldPos.xz * 0.036 - vec2(0.0, uTime * (0.9 + vFlowUv.z * 2.4) * 0.35);
  vec2 ripUv2 = isLake > 0.5
    ? M_ROT2 * (vWorldPos.xz * 0.068) - uWindParams.yx * uTime * 0.35
    : M_ROT2 * (vWorldPos.xz * 0.072) + vec2(vFlowUv.x * 2.2, -uTime * (0.9 + vFlowUv.z * 2.4) * 0.62);

  float eps = 0.14;
  float n0 = fbm2_3(ripUv1) * 0.65 + vnoise(ripUv2) * 0.35;
  float nx = fbm2_3(ripUv1 + vec2(eps, 0.0)) * 0.65 + vnoise(ripUv2 + vec2(eps * 1.8, 0.0)) * 0.35;
  float nz = fbm2_3(ripUv1 + vec2(0.0, eps)) * 0.65 + vnoise(ripUv2 + vec2(0.0, eps * 1.8)) * 0.35;

  float distFade = 1.0 - smoothstep(900.0, 6500.0, length(uCamPos - vWorldPos));
  float ripAmp = (isLake > 0.5 ? 0.085 : 0.115) * distFade;
  vec3 N = normalize(vec3((n0 - nx) / eps * ripAmp, 1.0, (n0 - nz) / eps * ripAmp));

  float ndotv = clamp(dot(N, V), 0.08, 1.0);
  float fresnel = 0.025 + 0.68 * pow(1.0 - ndotv, 5.0);
  vec3 R = reflect(-V, N);
  R.y = max(R.y, 0.02);

  float cloudVis = sampleCloudShadow(vWorldPos.xz);
  vec3 skyRefl = computeSkyAtmosphere(R, false);

  vec3 H = normalize(uSunDir + V);
  float spec = pow(max(dot(N, H), 0.0), 140.0) * uSunIntensity * 0.38 * cloudVis;

  // Deep jade alpine lake vs rich emerald-teal mountain river
  vec3 deepWater = isLake > 0.5 ? vec3(0.012, 0.095, 0.105) : vec3(0.014, 0.108, 0.116);
  vec3 body = deepWater * (0.42 + 0.58 * max(uSunDir.y, 0.12)) * cloudVis;
  vec3 col = mix(body, skyRefl, fresnel) + uSunColor * spec;

  // Subtle rapids foam strictly on steeper river slopes
  float rapid = smoothstep(0.06, 0.22, vFlowUv.z) * (1.0 - isLake);
  float foamNoise = fbm2_3(ripUv2 * 1.8) * 0.5 + 0.5;
  float foam = smoothstep(0.66, 0.94, rapid * 0.80 + foamNoise * 0.32) * (1.0 - isLake);
  vec3 foamCol = vec3(0.76, 0.86, 0.90) * (0.45 + 0.55 * cloudVis);
  col = mix(col, foamCol, foam * 0.42);

  col = applyAerialPerspective(col, vWorldPos, cloudVis);
  float alpha = clamp(edgeFade * (0.88 + foam * 0.08), 0.0, 0.95);
  fragColor = vec4(col, alpha);
}
