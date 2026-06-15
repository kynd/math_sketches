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
  // Slowly pan and zoom into a julia slice while orbit-trapping against the imaginary axis
  float zoom = 0.55 + 0.45 * cos(t * 0.05);
  vec2 c = uv * zoom * 1.4 + vec2(-0.75 + 0.12 * sin(t * 0.03), 0.0);
  vec2 z = vec2(0.0);
  float minTrap = 1e9;
  float trapAngle = 0.0;
  float iter = 0.0;
  for (int i = 0; i < 128; i++) {
    z = vec2(z.x*z.x - z.y*z.y, 2.0*z.x*z.y) + c;
    float d = abs(z.y);             // orbit trap: distance to real axis
    if (d < minTrap) { minTrap = d; trapAngle = atan(z.y, z.x); }
    if (dot(z,z) > 1024.0) {
      iter = float(i) - log2(0.5 * log2(dot(z,z)));
      break;
    }
    iter = float(i + 1);
  }
  if (dot(z,z) <= 1024.0) {
    float L = 0.08 + 0.12 * clamp(minTrap * 4.0, 0.0, 1.0);
    return oklch(L, 0.0, 0.0);
  }
  float H = mod(trapAngle + iter * 0.07 + t * 0.04, 2.0 * PI);
  float L = 0.40 + 0.30 * (0.5 + 0.5 * cos(iter * 0.45));
  return oklch(L, maxChroma(L, H) * 0.88, H);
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
