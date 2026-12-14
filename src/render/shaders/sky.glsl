#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform mat4 uInvViewProj;

#include "common.glsl"

// Cloud FBM density at world position p
float sampleCloudDensity(vec3 p) {
  vec2 wind = uWindParams.xy * uWindParams.z * 9.0 * uTime;
  vec2 q = (p.xz + wind) * 0.00014;
  float base = fbm2_3(q) * 0.5 + 0.5;
  float detail = vnoise(q * 3.8 - wind * 0.00025) * 0.28;
  float cov = clamp(uCloudParams.x, 0.05, 0.92);
  float d = smoothstep(1.0 - cov - 0.14, 1.0 - cov + 0.22, base + (detail - 0.14) * 0.45);
  return d * uCloudParams.y;
}

float henyeyGreenstein(float cosTheta, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(1.0 + g2 - 2.0 * g * cosTheta, 0.05), 1.5));
}

void main() {
  vec4 farH = uInvViewProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 dir = normalize(farH.xyz / farH.w);

  vec3 col = computeSkyAtmosphere(dir, true);

  // Volumetric high/mid cloud layer raymarch
  float altLow = uCloudParams.z;
  float altHigh = altLow + uCloudParams.w;
  if (dir.y > 0.015 && uCamPos.y < altHigh + 6000.0 && uCloudSteps > 0) {
    float tStart = max(0.0, (altLow - uCamPos.y) / dir.y);
    float tEnd = max(tStart, (altHigh - uCamPos.y) / dir.y);
    tStart = min(tStart, 95000.0);
    tEnd = min(tEnd, 130000.0);

    if (tEnd > tStart + 10.0) {
      int steps = clamp(uCloudSteps, 6, 32);
      float stepLen = (tEnd - tStart) / float(steps);
      float jitter = hash21(vUv * 913.7 + fract(uTime) * 17.3);
      float t = tStart + jitter * stepLen;

      float transmittance = 1.0;
      vec3 cloudAccum = vec3(0.0);
      float cosTheta = dot(dir, uSunDir);
      float phase = mix(henyeyGreenstein(cosTheta, 0.58), henyeyGreenstein(cosTheta, -0.22), 0.35);

      for (int i = 0; i < 32; i++) {
        if (i >= steps || transmittance < 0.03) break;
        vec3 p = uCamPos + dir * t;
        // Apply inverse curvature approximation so distant clouds follow planetary horizon
        float r2 = dot(p.xz - uCamPos.xz, p.xz - uCamPos.xz);
        p.y += r2 / (2.0 * uPlanetRadius);

        float hNorm = clamp((p.y - altLow) / max(uCloudParams.w, 1.0), 0.0, 1.0);
        float heightProfile = smoothstep(0.0, 0.22, hNorm) * (1.0 - smoothstep(0.55, 1.0, hNorm));
        float dens = sampleCloudDensity(p) * heightProfile;

        if (dens > 0.002) {
          // Directional sun light occlusion inside cloud
          float dSun = sampleCloudDensity(p + uSunDir * 440.0);
          float optical = dSun * 1.55;
          float beer = exp(-optical);
          float powder = 1.0 - exp(-dens * 2.8);
          float lightEnergy = mix(beer, beer * (0.45 + 0.85 * powder), 0.5);

          vec3 sunLit = uSunColor * uSunIntensity * 0.48 * (0.28 + 1.45 * phase) * lightEnergy;
          vec3 skyFill = mix(uSkyHorizon, uSkyZenith, 0.35) * (0.42 + 0.38 * hNorm);
          vec3 sampleCol = (sunLit + skyFill) * uCloudTint;

          float alpha = 1.0 - exp(-dens * stepLen * 0.0018);
          cloudAccum += transmittance * sampleCol * alpha;
          transmittance *= (1.0 - alpha);
        }
        t += stepLen;
      }

      // Distance horizon blend into atmospheric haze
      float avgDist = 0.5 * (tStart + tEnd);
      float horizonFade = exp(-avgDist * 0.000014);
      col = mix(col, cloudAccum + col * transmittance, horizonFade);
    }
  }

  fragColor = vec4(col, 1.0);
}
