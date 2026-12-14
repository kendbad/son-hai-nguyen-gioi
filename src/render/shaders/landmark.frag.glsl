#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vWorldNormal;
in float vAo;
in float vProvince;

out vec4 fragColor;

#include "common.glsl"

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 col = shadePrimordialSurface(
    vWorldPos,
    N,
    vAo,
    0.16,
    0.22,
    vProvince,
    true,
    length(fwidth(vWorldPos))
  );
  fragColor = vec4(col, 1.0);
}
