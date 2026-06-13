precision highp float;

uniform vec2  iResolution;
uniform float iTime;
uniform int   u_ssaa;

const float PI = 3.14159265359;

const float EPSILON = 216.0 / 24389.0;
const float KAPPA   = 24389.0 / 27.0;
const vec3  D65     = vec3(0.9504492182750991, 1.0, 1.0889166484304715);

vec3 labToXYZ(float L, float a, float b) {
  float fy = (L + 16.0) / 116.0;
  float fx = a / 500.0 + fy;
  float fz = fy - b / 200.0;
  float rx = (fx*fx*fx > EPSILON) ? fx*fx*fx : (116.0*fx - 16.0) / KAPPA;
  float ry = (L > KAPPA*EPSILON)  ? pow((L+16.0)/116.0, 3.0) : L / KAPPA;
  float rz = (fz*fz*fz > EPSILON) ? fz*fz*fz : (116.0*fz - 16.0) / KAPPA;
  return D65 * vec3(rx, ry, rz);
}

vec3 xyzToRGB(vec3 xyz) {
  return mat3( 3.2404542, -0.9692660,  0.0556434,
              -1.5371385,  1.8760108, -0.2040259,
              -0.4985314,  0.0415560,  1.0572252) * xyz;
}

bool inGamut(vec3 rgb) {
  return all(greaterThanEqual(rgb, vec3(-0.001))) &&
         all(lessThanEqual(rgb,    vec3( 1.001)));
}

float maxChroma(float L, float H) {
  float lo = 0.0, hi = 200.0;
  for (int i = 0; i < 20; i++) {
    float mid = (lo + hi) * 0.5;
    if (inGamut(xyzToRGB(labToXYZ(L, mid*cos(H), mid*sin(H))))) lo = mid;
    else hi = mid;
  }
  return lo;
}

vec3 lch(float L, float C, float H) {
  return clamp(xyzToRGB(labToXYZ(L, C*cos(H), C*sin(H))), 0.0, 1.0);
}

vec2 cmul(vec2 a, vec2 b) { return vec2(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x); }
vec2 cdiv(vec2 a, vec2 b) { float d = dot(b,b); return vec2(dot(a,b), a.y*b.x - a.x*b.y)/d; }
vec2 cpow2(vec2 z) { return cmul(z, z); }
vec2 cpow4(vec2 z) { vec2 z2 = cpow2(z); return cmul(z2, z2); }
vec2 cpow5(vec2 z) { return cmul(cpow4(z), z); }

vec3 fill(vec2 uv, float t) {
  vec2 z = uv * 1.4;
  for (int i = 0; i < 5; i++) {
    vec2 denom = 5.0 * cpow4(z);
    if (dot(denom,denom) < 1e-12) break;
    z = z - cdiv(cpow5(z) - vec2(1.0,0.0), denom);
  }
  float minD  = 1e9;
  float nearH = 0.0;
  for (int k = 0; k < 5; k++) {
    float ang = 2.0*PI*float(k)/5.0;
    float d   = length(z - vec2(cos(ang), sin(ang)));
    if (d < minD) { minD = d; nearH = ang; }
  }
  float L = 20.0 + 65.0 * exp(-minD * 6.0);
  return lch(L, maxChroma(L, nearH) * 0.9, nearH);
}

vec2 toUV(vec2 fc) {
  return (fc * 2.0 - iResolution.xy) / iResolution.y;
}

void main() {
  vec3 col;
  if (u_ssaa == 1) {
    col  = fill(toUV(gl_FragCoord.xy + vec2(-0.25,-0.25)), iTime);
    col += fill(toUV(gl_FragCoord.xy + vec2( 0.25,-0.25)), iTime);
    col += fill(toUV(gl_FragCoord.xy + vec2(-0.25, 0.25)), iTime);
    col += fill(toUV(gl_FragCoord.xy + vec2( 0.25, 0.25)), iTime);
    col *= 0.25;
  } else {
    col = fill(toUV(gl_FragCoord.xy), iTime);
  }
  gl_FragColor = vec4(pow(max(col, 0.0), vec3(0.4545)), 1.0);
}
