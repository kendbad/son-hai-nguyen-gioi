#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aAo;

uniform mat4 uViewProj;
uniform vec4 uInstOriginYaw; // xyz = world origin, w = yaw radians
uniform vec3 uInstScale;
uniform float uInstProvince;

#include "common.glsl"

out vec3 vWorldPos;
out vec3 vWorldNormal;
out float vAo;
out float vProvince;

void main() {
  float c = cos(uInstOriginYaw.w);
  float s = sin(uInstOriginYaw.w);

  vec3 localScaled = aPos * uInstScale;
  vec3 rotatedPos = vec3(
    localScaled.x * c - localScaled.z * s,
    localScaled.y,
    localScaled.x * s + localScaled.z * c
  );
  vec3 worldPos = uInstOriginYaw.xyz + rotatedPos;

  vec3 invS = aNormal / max(uInstScale, vec3(1e-3));
  vec3 worldN = normalize(vec3(
    invS.x * c - invS.z * s,
    invS.y,
    invS.x * s + invS.z * c
  ));

  vWorldPos = worldPos;
  vWorldNormal = worldN;
  vAo = aAo;
  vProvince = uInstProvince;

  vec3 camRel = applyCurvatureCameraRel(worldPos);
  gl_Position = uViewProj * vec4(camRel, 1.0);
}
