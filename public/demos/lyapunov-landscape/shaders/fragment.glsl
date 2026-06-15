precision highp float;

uniform vec2  iResolution;
uniform float iTime;
uniform int   u_ssaa;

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

vec3 fill(vec2 uv, float t) {
  float rx = clamp(2.5 + (uv.x + 1.0) * 0.75, 0.0, 4.0);
  float ry = clamp(2.5 + (uv.y + 1.0) * 0.75, 0.0, 4.0);
  float x  = 0.5;
  for (int i = 0; i < 10; i++) {
    int s = int(mod(float(i), 5.0));
    float r = (s == 2 || s == 4) ? ry : rx;
    x = r * x * (1.0 - x);
    x = clamp(x, 1e-6, 1.0 - 1e-6);
  }
  float lam = 0.0;
  for (int i = 0; i < 30; i++) {
    int s = int(mod(float(i), 5.0));
    float r = (s == 2 || s == 4) ? ry : rx;
    x = r * x * (1.0 - x);
    x = clamp(x, 1e-6, 1.0 - 1e-6);
    lam += log(max(abs(r * (1.0 - 2.0*x)), 1e-7));
  }
  lam /= 30.0;
  float norm = clamp(lam / 2.0, -1.0, 1.0);
  float H = norm > 0.0 ? mix(0.1, 0.6, norm) : mix(3.8, 4.5, -norm);
  float L = 0.20 + 0.50 * (0.5 + 0.5*norm);
  return oklch(L, maxChroma(L, H) * 0.85, H);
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
