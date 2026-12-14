#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aParams; // x=uAcross (0..1), y=vDown (0..1), z=layer (0..2), w=isMist (0=curtain, 1=mist sprite)
layout(location = 2) in vec3 aNormal;

// For instanced mist plumes: aPos = unit quad offset (-1..1), aNormal = instance world center, aParams = (radius, phase, heightNorm, 1.0)
uniform mat4 uViewProj;
uniform vec3 uCamRight;
uniform vec3 uCamUp;

#include "common.glsl"

out vec3 vWorldPos;
out vec3 vNormal;
out vec4 vParams;
out vec2 vQuadUv;

void main() {
  if (aParams.w > 0.5) {
    // Volumetric mist billboard sprite centered at aNormal
    float radius = aParams.x;
    float phase = aParams.y;
    vec3 center = aNormal;

    // Gentle turbulent billowing motion
    float cycle = fract(uTime * 0.16 + phase);
    float rise = cycle * radius * 0.85;
    vec2 drift = uWindParams.xy * cycle * radius * 0.55;
    center += vec3(drift.x, rise, drift.y);

    float grow = radius * (0.72 + cycle * 0.78);
    vec3 worldPos = center + uCamRight * (aPos.x * grow) + uCamUp * (aPos.y * grow);

    vWorldPos = worldPos;
    vNormal = normalize(uCamPos - worldPos);
    vParams = vec4(cycle, aParams.z, phase, 1.0);
    vQuadUv = aPos.xy;

    vec3 camRel = applyCurvatureCameraRel(worldPos);
    gl_Position = uViewProj * vec4(camRel, 1.0);
  } else {
    vWorldPos = aPos;
    vNormal = normalize(aNormal);
    vParams = aParams;
    vQuadUv = vec2(0.0);

    vec3 camRel = applyCurvatureCameraRel(aPos);
    gl_Position = uViewProj * vec4(camRel, 1.0);
  }
}
