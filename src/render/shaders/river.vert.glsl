#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aFlowUv; // x=uAcross (0..1), y=vAlong, z=slope, w=isLake (0 or 1)

uniform mat4 uViewProj;

#include "common.glsl"

out vec3 vWorldPos;
out vec4 vFlowUv;

void main() {
  vWorldPos = aPos;
  vFlowUv = aFlowUv;
  vec3 camRel = applyCurvatureCameraRel(aPos);
  gl_Position = uViewProj * vec4(camRel, 1.0);
}
