precision highp float;

uniform vec2  iResolution;
uniform float iTime;
uniform int   u_ssaa;
uniform int   u_render;   // 0 = Rim light, 1 = OKLCH Color

uniform float u_freq;
uniform float u_alpha;
uniform float u_beta;
uniform int   u_nesting;

const float PI = 3.14159265359;

// OKLCH pipeline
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
  return all(greaterThanEqual(rgb, vec3(-0.001))) && all(lessThanEqual(rgb, vec3(1.001)));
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

// Iterated torus map: sin(x + α·sin(y)), cos(y + β·cos(x)), repeated `nesting` times
float evaluateField(vec2 p) {
  p *= u_freq;
  for (int i = 0; i < 4; i++) {
    if (i >= u_nesting) break;
    float xn = sin(p.x + u_alpha * sin(p.y));
    float yn = cos(p.y + u_beta  * cos(p.x));
    p = vec2(xn, yn);
  }
  return p.x * p.y;
}

float mapH(vec2 p) {
  return evaluateField(p) * 0.26;
}

vec3 fill(vec2 uv) {
  // Standard height-fields oblique camera
  vec3 ro = vec3(0.0, -0.9, -1.5);
  vec3 ww = normalize(-ro);
  vec3 uu = normalize(cross(ww, vec3(0.0, 1.0, 0.0)));
  vec3 vv = cross(uu, ww);
  vec3 rd  = normalize(uv.x*uu + uv.y*vv + 1.5*ww);

  float tt = 0.02, dt = 0.022;
  vec3  hitPos   = vec3(1e9);
  float prevSign = sign(ro.z - mapH(ro.xy));
  for (int i = 0; i < 200; i++) {
    vec3 p = ro + tt * rd;
    if (p.z > 0.6) break;
    float curSign = sign(p.z - mapH(p.xy));
    if (curSign != prevSign) {
      float t0 = tt - dt, t1 = tt;
      for (int j = 0; j < 7; j++) {
        float tm = (t0 + t1) * 0.5;
        vec3  pm = ro + tm * rd;
        if (sign(pm.z - mapH(pm.xy)) == prevSign) t0 = tm; else t1 = tm;
      }
      hitPos = ro + (t0 + t1) * 0.5 * rd;
      break;
    }
    prevSign = curSign;
    tt += dt;
  }

  if (hitPos.x > 1e8) return vec3(0.0);

  float e = 0.006;
  vec3 nor = normalize(vec3(
    mapH(hitPos.xy - vec2(e, 0.0)) - mapH(hitPos.xy + vec2(e, 0.0)),
    mapH(hitPos.xy - vec2(0.0, e)) - mapH(hitPos.xy + vec2(0.0, e)),
    2.0 * e
  ));

  if (u_render == 0) {
    float NdotV = abs(dot(nor, -rd));
    float rim   = pow(1.0 - NdotV, 3.0);
    float sss   = pow(max(0.0, dot(rd, nor)), 3.5) * 0.25;
    return vec3(0.015 + rim * 0.90 + sss);
  } else {
    float nH = atan(nor.y, nor.x);
    float nL = 0.20 + 0.55 * clamp(nor.z, 0.0, 1.0);
    return oklch(nL, maxChroma(nL, nH), nH);
  }
}

vec2 toUV(vec2 fc) {
  return (fc * 2.0 - iResolution.xy) / iResolution.y;
}

void main() {
  vec3 col;
  if (u_ssaa == 1) {
    col  = fill(toUV(gl_FragCoord.xy + vec2(-0.25, -0.25)));
    col += fill(toUV(gl_FragCoord.xy + vec2( 0.25, -0.25)));
    col += fill(toUV(gl_FragCoord.xy + vec2(-0.25,  0.25)));
    col += fill(toUV(gl_FragCoord.xy + vec2( 0.25,  0.25)));
    col *= 0.25;
  } else {
    col = fill(toUV(gl_FragCoord.xy));
  }
  gl_FragColor = vec4(pow(max(col, 0.0), vec3(0.4545)), 1.0);
}
