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
  // Turing-instability approximation: fine-scale activator minus coarse-scale inhibitor
  vec2 p = uv * 3.2;
  float act = 0.0;
  // Activator: 6 waves at fine scale (spacing ≈ activation wavelength)
  for (int k = 0; k < 6; k++) {
    float a = float(k) * PI / 3.0 + t * 0.04;
    vec2  d = vec2(cos(a), sin(a));
    act += cos(dot(d, p) * 4.8 + float(k) * 2.094);  // 2.094 ≈ 2π/3 step
  }
  // Inhibitor: 4 waves at coarse scale (longer range suppression)
  float inh = 0.0;
  for (int k = 0; k < 4; k++) {
    float a = float(k) * PI * 0.5 + t * 0.025 + 0.4;
    vec2  d = vec2(cos(a), sin(a));
    inh += cos(dot(d, p) * 1.85 + float(k) * 1.571);
  }
  float v  = (act / 6.0) - (inh / 4.0) * 0.75;
  float H  = mod(v * 2.8 + t * 0.04, 2.0 * PI);
  float L  = 0.35 + 0.42 * clamp(v * 0.7 + 0.5, 0.0, 1.0);
  return oklch(L, maxChroma(L, H) * 0.84, H);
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
