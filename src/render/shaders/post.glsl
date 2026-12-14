#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneColorTex;
uniform sampler2D uSceneDepthTex;
uniform mat4 uInvViewProj;
uniform mat4 uViewProj;
uniform vec2 uViewportSize;
uniform float uNear;
uniform float uFar;
uniform float uExposure;

#include "common.glsl"

float linearizeDepth(float z) {
  float ndc = z * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / max(uFar + uNear - ndc * (uFar - uNear), 1e-4);
}

// ACES Filmic Tonemapping (Narkowicz fit)
vec3 acesFilm(vec3 x) {
  float a = 2.51;
  float b = 0.03;
  float c = 2.43;
  float d = 0.59;
  float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec3 color = texture(uSceneColorTex, vUv).rgb;
  float rawDepth = texture(uSceneDepthTex, vUv).r;
  float linDepth = rawDepth >= 0.99998 ? uFar : linearizeDepth(rawDepth);

  vec4 farH = uInvViewProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 rayDir = normalize(farH.xyz / farH.w);

  // -------------------------------------------------------
  // 1. Biển Mây (4-step Volumetric Cloud-Sea Deck)
  //    Depth-tested so mountain peaks pierce cleanly through!
  // -------------------------------------------------------
  float seaDensity = uCloudSeaParams.x;
  float seaAlt = uCloudSeaParams.y;
  if (seaDensity > 0.02 && uCamPos.y >= 0.0) {
    float seaTop = seaAlt + 290.0;
    float seaBot = seaAlt - 280.0;
    float raySlope = abs(rayDir.y);
    float slopeFade = smoothstep(0.004, 0.024, raySlope);
    if (slopeFade > 0.005) {
      float safeY = rayDir.y >= 0.0 ? max(rayDir.y, 0.004) : min(rayDir.y, -0.004);
      float tA = (seaBot - uCamPos.y) / safeY;
      float tB = (seaTop - uCamPos.y) / safeY;
      float tEnter = max(0.0, min(tA, tB));
      float tExit = min(linDepth, max(tA, tB));
      float slabThick = tExit - tEnter;

      if (slabThick > 15.0 && tEnter < 145000.0) {
        tExit = min(tExit, tEnter + 16000.0);
        float thickFade = smoothstep(15.0, 520.0, slabThick);
        vec2 wind = uWindParams.xy * uWindParams.z * 5.0 * uTime;
        float trans = 1.0;
        vec3 accum = vec3(0.0);

        for (int s = 0; s < 4; s++) {
          float frac = (float(s) + 0.5) * 0.25;
          float tS = mix(tEnter, tExit, frac);
          vec3 pS = uCamPos + rayDir * tS;
          float r2 = dot(pS.xz - uCamPos.xz, pS.xz - uCamPos.xz);
          pS.y += r2 / (2.0 * uPlanetRadius);

          float terrainUnder = sampleWorldBilinear(pS.xz).r;
          float clearance = smoothstep(-280.0, 480.0, seaAlt - terrainUnder);
          vec2 cloudCoord = (pS.xz + wind) * 0.00022;
          float cNoise = fbm2_3(cloudCoord) * 0.5 + 0.5;
          float cSun = fbm2_3(cloudCoord + uSunDir.xz * 0.165) * 0.5 + 0.5;
          float sunOcclusion = clamp(1.0 - smoothstep(0.30, 0.78, cSun) * 0.62, 0.28, 1.0);
          float billow = vnoise((pS.xz + wind * 1.4) * 0.00062);
          float deck = smoothstep(0.34, 0.78, cNoise * 0.65 + billow * 0.35) * clearance * seaDensity;

          float hNorm = clamp((pS.y - seaBot) / (seaTop - seaBot), 0.0, 1.0);
          float stepA = clamp(deck * 0.42, 0.0, 0.65);
          float litWeight = clamp(hNorm * 0.62 + sunOcclusion * 0.38, 0.0, 1.0);
          vec3 cloudLit = mix(uSkyHorizon * 0.44, uCloudTint * (0.82 + 0.42 * sunOcclusion * clamp(uSunIntensity * 0.16, 0.35, 1.25)), litWeight);
          cloudLit += uSunColor * pow(max(dot(rayDir, uSunDir), 0.0), 6.0) * (0.14 + 0.22 * sunOcclusion);

          accum += trans * cloudLit * stepA;
          trans *= (1.0 - stepA);
        }

        float distMid = 0.5 * (tEnter + tExit);
        float distFade = (1.0 - smoothstep(55000.0, 155000.0, distMid)) * smoothstep(300.0, 1600.0, distMid) * slopeFade * thickFade;
        color = color * mix(1.0, trans, distFade) + accum * distFade;
      }
    }
  }

  // -------------------------------------------------------
  // 2. Subtle Screen-Space Crepuscular Light Shafts (above water)
  // -------------------------------------------------------
  if (uCamPos.y >= 0.0 && uSunDir.y > 0.01) {
    vec4 sunClip = uViewProj * vec4(uSunDir * 10000.0, 1.0);
    if (sunClip.w > 0.0) {
      vec2 sunUv = (sunClip.xy / sunClip.w) * 0.5 + 0.5;
      float onScreen = smoothstep(-0.45, 0.05, min(sunUv.x, sunUv.y)) *
                       smoothstep(1.45, 0.95, max(sunUv.x, sunUv.y));
      if (onScreen > 0.01) {
        vec2 deltaUv = (vUv - sunUv) * 0.042;
        vec2 sampleUv = vUv;
        float shafts = 0.0;
        float weight = 0.14;
        for (int i = 0; i < 6; i++) {
          sampleUv -= deltaUv;
          float d = texture(uSceneDepthTex, clamp(sampleUv, 0.002, 0.998)).r;
          if (d >= 0.99996) {
            shafts += weight;
          }
          weight *= 0.82;
        }
        float sunForward = pow(max(dot(rayDir, uSunDir), 0.0), 3.5);
        color += uSunColor * shafts * sunForward * onScreen * uSunIntensity * 0.042;
      }
    }
  }

  // -------------------------------------------------------
  // 3. Thâm Hải Underwater Optical Absorption & Crisp Sun God-Rays
  // -------------------------------------------------------
  if (uCamPos.y < -0.1) {
    float subDepth = abs(uCamPos.y);
    float waterTravel = min(linDepth, 520.0);

    float depthDark = exp(-subDepth * 0.0065);
    vec3 abyssTint = mix(vec3(0.004, 0.022, 0.056), vec3(0.022, 0.19, 0.24), depthDark);

    // Beer-Lambert underwater scattering
    vec3 uwAbsorb = exp(-vec3(0.019, 0.0058, 0.0028) * waterTravel);
    color = color * uwAbsorb + abyssTint * (1.0 - uwAbsorb.b);

    // Crisp sun-aligned volumetric god-ray shafts descending through surface ripples
    float rayAccum = 0.0;
    for (int s = 1; s <= 14; s++) {
      float t = float(s) * 12.5;
      if (t > linDepth) break;
      vec3 p = uCamPos + rayDir * t;
      if (p.y > 0.0) continue;
      float tSurf = -p.y / max(uSunDir.y, 0.22);
      vec2 surfHit = p.xz + uSunDir.xz * tSurf;
      float nA = vnoise(surfHit * 0.095 + uWindParams.xy * uTime * 0.35);
      float nB = vnoise(surfHit * 0.21 - uWindParams.yx * uTime * 0.28);
      float beam = pow(smoothstep(0.46, 0.90, nA * 0.65 + nB * 0.35), 2.3);
      float beamAtten = exp(p.y * 0.011) * exp(-t * 0.0068);
      rayAccum += beam * beamAtten;
    }
    vec3 godRayCol = mix(vec3(0.09, 0.48, 0.56), uSunColor, 0.20);
    color += godRayCol * rayAccum * 0.16 * max(uSunDir.y, 0.18);
  }

  // -------------------------------------------------------
  // 4. Restrained Highlight Bloom + ACES Filmic + sRGB + Vignette
  // -------------------------------------------------------
  vec2 px = 1.0 / uViewportSize;
  vec3 b1 = max(vec3(0.0), texture(uSceneColorTex, vUv + vec2(px.x * 3.0, 0.0)).rgb - 1.70);
  vec3 b2 = max(vec3(0.0), texture(uSceneColorTex, vUv - vec2(px.x * 3.0, 0.0)).rgb - 1.70);
  vec3 b3 = max(vec3(0.0), texture(uSceneColorTex, vUv + vec2(0.0, px.y * 3.0)).rgb - 1.70);
  vec3 b4 = max(vec3(0.0), texture(uSceneColorTex, vUv - vec2(0.0, px.y * 3.0)).rgb - 1.70);
  color += (b1 + b2 + b3 + b4) * 0.05;

  color *= uExposure;
  vec3 mapped = acesFilm(color);

  vec2 vig = vUv * (1.0 - vUv);
  float vigFactor = clamp(pow(vig.x * vig.y * 16.0, 0.08), 0.85, 1.0);
  mapped *= vigFactor;

  vec3 srgb = pow(max(mapped, vec3(0.0)), vec3(1.0 / 2.2));
  fragColor = vec4(srgb, 1.0);
}
