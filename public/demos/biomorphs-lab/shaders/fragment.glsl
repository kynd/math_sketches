precision highp float;

uniform vec2  iResolution;
uniform float iTime;
uniform int   u_ssaa;

uniform float u_Lmin;
uniform float u_Lmax;
uniform float u_Cmin;
uniform float u_Cmax;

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

vec3 domainColor(float phase, float logmag) {
  float band  = 0.5 + 0.5 * cos(logmag / log(2.0) * 2.0 * PI);
  float L     = u_Lmin + (u_Lmax - u_Lmin) * band;
  float Cmult = u_Cmin + (u_Cmax - u_Cmin) * band;
  float C     = maxChroma(L, phase) * Cmult;
  return oklch(L, C, phase);
}

float hcosh(float x) { float a = exp(min(abs(x), 80.0)); return (a + 1.0/a) * 0.5; }
float hsinh(float x) { float a = exp(min(abs(x), 80.0)); return sign(x) * (a - 1.0/a) * 0.5; }
vec2  csin(vec2 z)   { return vec2(sin(z.x)*hcosh(z.y), cos(z.x)*hsinh(z.y)); }

vec3 fill(vec2 uv, float t) {
  vec2 z = uv * 1.1;
  vec2 c = 0.3 * vec2(cos(t*0.18), sin(t*0.13));
  for (int i = 0; i < 6; i++) {
    if (max(abs(z.x), abs(z.y)) > 30.0) break;
    z = csin(z) + c;
  }
  return domainColor(atan(z.y, z.x), log(max(length(z), 1e-7)));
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
