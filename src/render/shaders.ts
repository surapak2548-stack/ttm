// shader ทั้งหมด — แสงคำนวณต่อ instance ใน vertex shader, fragment = texture R8 1 ครั้ง × สี ไม่มี discard

const HEADER = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uCam;
uniform vec2 uPx;
uniform vec2 uView;
uniform vec3 uAmbient;
uniform vec4 uLights[16];
uniform vec3 uLightCol[16];
uniform int uNumLights;
uniform sampler2D uShadow;
uniform float uShadowOn;
vec2 toClip(vec2 w) { vec2 d = (w - uCam) * uPx / (uView * 0.5); return vec2(d.x, -d.y); }
vec3 lightAt(vec2 w, float shadowable) {
  vec2 suv = toClip(w) * 0.5 + 0.5;
  float s = texture(uShadow, suv).r * uShadowOn * shadowable;
  vec3 col = uAmbient * (1.0 - 0.7 * s);
  for (int i = 0; i < 16; i++) {
    if (i >= uNumLights) break;
    vec4 L = uLights[i];
    float d = length(w - L.xy);
    float f = clamp(1.0 - d / L.z, 0.0, 1.0);
    col += uLightCol[i] * (f * f * L.w) * (1.0 - 0.5 * s);
  }
  return col;
}
const vec2 ATLAS_CELL = vec2(64.0 / 1024.0, 96.0 / 1024.0);
vec2 atlasUV(float g, vec2 corner) {
  float col = mod(g, 16.0);
  float row = floor(g / 16.0);
  return (vec2(col, row) + corner) * ATLAS_CELL;
}
`;

export const GLYPH_VS = HEADER + /* glsl */ `
in vec2 aPos;
in vec2 aSize;
in float aGlyph;
in float aLit;
in vec4 aColor;
out vec2 vUV;
out vec4 vColor;
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vec2 w = aPos + (corner - 0.5) * aSize;
  gl_Position = vec4(toClip(w), 0.0, 1.0);
  vUV = atlasUV(aGlyph, corner);
  vec3 c = aColor.rgb;
  if (aLit > 0.5) c *= lightAt(aPos, aLit > 1.5 ? 0.0 : 1.0);
  vColor = vec4(c, aColor.a);
}`;

export const GLYPH_FS = /* glsl */ `#version 300 es
precision mediump float;
uniform sampler2D uAtlas;
in vec2 vUV;
in vec4 vColor;
out vec4 o;
void main() {
  float a = texture(uAtlas, vUV).r * vColor.a;
  o = vec4(vColor.rgb * a, a);
}`;

export const GRASS_VS = HEADER + /* glsl */ `
in vec2 aRoot;
in uvec4 aP;     // seg, len, lean, phase
in vec4 aColor;
uniform float uTime;
uniform float uWind;
uniform sampler2D uTrample;
uniform vec2 uField;
uniform float uGlyph[8];
uniform vec2 uSize;
out vec2 vUV;
out vec4 vColor;
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  float ph = float(aP.w) / 255.0 * 6.2831853;
  if (aP.x == 255u) { // หยดน้ำค้าง/ละออง
    float tw = 0.5 + 0.5 * sin(uTime * 1.7 + ph * 3.0);
    vec2 w = aRoot + (corner - 0.5) * uSize * 0.8;
    gl_Position = vec4(toClip(w), 0.0, 1.0);
    vUV = atlasUV(uGlyph[7], corner);
    vColor = vec4(aColor.rgb * lightAt(aRoot, 1.0) * (0.6 + 0.8 * tw), aColor.a * tw);
    return;
  }
  float seg = float(aP.x);
  float blen = float(aP.y);
  float lean = (float(aP.z) / 255.0 - 0.5) * 2.8;
  vec2 tuv = aRoot / uField;
  vec2 dt = 1.0 / vec2(textureSize(uTrample, 0));
  float t0 = texture(uTrample, tuv).r;
  vec2 grad = vec2(texture(uTrample, tuv + vec2(dt.x, 0.0)).r - texture(uTrample, tuv - vec2(dt.x, 0.0)).r,
                   texture(uTrample, tuv + vec2(0.0, dt.y)).r - texture(uTrample, tuv - vec2(0.0, dt.y)).r);
  float gl = length(grad);
  vec2 away = gl > 1e-4 ? -grad / gl : vec2(sin(ph), 0.3);
  float gust = 0.5 + 0.5 * sin(uTime * 0.55 + aRoot.x * 0.11 + aRoot.y * 0.07);
  float wind = (sin(uTime * 2.3 + ph + aRoot.x * 0.4) * 0.16 + gust * 0.42) * uWind;
  float pushAng = atan(away.x, -away.y);
  vec2 p = aRoot;
  vec2 mid = aRoot;
  float ang = 0.0;
  float segLen = uSize.y * 0.62;
  for (int i = 0; i < 5; i++) {
    if (float(i) > seg) break;
    float k = (float(i) + 1.0) / blen;
    ang = lean * 0.7 + (lean * 0.3 + wind) * k;
    ang = mix(ang, pushAng, clamp(t0 * 1.4, 0.0, 0.95) * k);
    vec2 d = vec2(sin(ang), -cos(ang)) * segLen * (1.0 - 0.55 * t0);
    mid = p + d * 0.5;
    p += d;
  }
  float a = ang;
  float g;
  if (seg >= blen - 1.0) g = a > 0.0 ? uGlyph[6] : uGlyph[5];
  else if (abs(a) < 0.24) g = uGlyph[0];
  else if (abs(a) < 1.15) g = a > 0.0 ? uGlyph[1] : uGlyph[2];
  else g = uGlyph[3];
  vec2 w = mid + (corner - 0.5) * uSize;
  gl_Position = vec4(toClip(w), 0.0, 1.0);
  vUV = atlasUV(g, corner);
  float shade = mix(0.55, 1.15, (seg + 1.0) / blen) * (1.0 - 0.4 * t0);
  vColor = vec4(aColor.rgb * shade * lightAt(mid, 1.0), aColor.a);
}`;

export const SHADOW_VS = HEADER + /* glsl */ `
in vec2 aPos;
in float aR;
in float aS;
out vec2 vC;
out float vS;
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vec2 w = aPos + (corner - 0.5) * aR * 2.0;
  gl_Position = vec4(toClip(w), 0.0, 1.0);
  vC = corner * 2.0 - 1.0;
  vS = aS;
}`;

export const SHADOW_FS = /* glsl */ `#version 300 es
precision mediump float;
in vec2 vC;
in float vS;
out vec4 o;
void main() {
  float b = 1.0 - smoothstep(0.35, 1.0, length(vC));
  o = vec4(b * vS);
}`;

export const QUAD_VS = /* glsl */ `#version 300 es
precision highp float;
out vec2 vUV;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUV = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** texture รอยเหยียบ: หักคงที่ 3k/255 ต่อเฟรม (k = จำนวน sim tick) แล้วประทับวงด้วย max */
export const TRAMPLE_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uPrev;
uniform float uDecay;
uniform vec2 uField;
uniform vec4 uStamps[16];
uniform int uNumStamps;
in vec2 vUV;
out vec4 o;
void main() {
  float v = max(0.0, texture(uPrev, vUV).r - uDecay);
  vec2 w = vUV * uField;
  for (int i = 0; i < 16; i++) {
    if (i >= uNumStamps) break;
    float d = length(w - uStamps[i].xy) / uStamps[i].z;
    v = max(v, clamp(1.0 - d, 0.0, 1.0) * uStamps[i].w);
  }
  o = vec4(floor(v * 255.0 + 0.5) / 255.0);
}`;
