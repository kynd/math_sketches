precision highp float;

uniform vec2  iResolution;
uniform float iTime;
uniform int   u_ssaa;
uniform int   u_iters;

const float PI = 3.14159265359;

vec3 oklabToLinear(float L, float a, float b) {
  float l_ = L + 0.3963377774*a + 0.2158037573*b;
  float m_ = L - 0.1055613458*a - 0.0638541728*b;
  float s_ = L - 0.0894841775*a - 1.2914855480*b;
  float l = l_*l_*l_, m = m_*m_*m_, s = s_*s_*s_;
  return vec3(
     4.0767416621*l - 3.3077115913*m + 0.2309699292*s,
    -1.2684380046*l + 2.6097574011*m - 0.3413193965*s,
    -0.0041960863*l - 0.7034186147*m + 1.7076147010*s
  );
}

bool inGamut(vec3 rgb) {
  return all(greaterThanEqual(rgb, vec3(-0.001))) &&
         all(lessThanEqual(rgb,    vec3( 1.001)));
}

float maxChroma(float L, float H) {
  float lo = 0.0, hi = 0.4;
  for (int i = 0; i < 16; i++) {
    float mid = (lo + hi) * 0.5;
    if (inGamut(oklabToLinear(L, mid*cos(H), mid*sin(H)))) lo = mid; else hi = mid;
  }
  return lo;
}

vec3 oklch(float L, float C, float H) {
  return clamp(oklabToLinear(L, C*cos(H), C*sin(H)), 0.0, 1.0);
}

vec2 cmul(vec2 a, vec2 b) { return vec2(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x); }
vec2 cdiv(vec2 a, vec2 b) { float d = dot(b,b); return vec2(dot(a,b), a.y*b.x - a.x*b.y)/d; }
vec2 cpow2(vec2 z) { return cmul(z, z); }
vec2 cpow4(vec2 z) { vec2 z2 = cpow2(z); return cmul(z2, z2); }
vec2 cpow5(vec2 z) { return cmul(cpow4(z), z); }

vec3 fill(vec2 uv, float t) {
  vec2 z = uv * 1.4;
  for (int i = 0; i < 32; i++) {
    if (i >= u_iters) break;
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
  float L = 0.20 + 0.65 * exp(-minD * 6.0);
  return oklch(L, maxChroma(L, nearH) * 0.9, nearH);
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
