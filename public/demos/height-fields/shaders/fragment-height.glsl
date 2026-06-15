precision highp float;

uniform vec2      iResolution;
uniform float     iTime;
uniform int       u_render;   // 0=rim light, 1=color
uniform sampler2D u_lut;      // (H→x, L→y) max-chroma OKLCH, linear RGB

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
  return all(greaterThanEqual(rgb,vec3(-0.001))) && all(lessThanEqual(rgb,vec3(1.001)));
}
float maxChroma(float L, float H) {
  float lo=0.0, hi=0.4;
  for (int i=0; i<16; i++) { float mid=(lo+hi)*0.5; if(inGamut(oklabToLinear(L,mid*cos(H),mid*sin(H)))) lo=mid; else hi=mid; }
  return lo;
}
vec3 oklch(float L, float C, float H) { return clamp(oklabToLinear(L,C*cos(H),C*sin(H)),0.0,1.0); }
vec3 domainColor(float phase, float logmag) {
  float band=0.5+0.5*cos(logmag/log(2.0)*2.0*PI);
  float L=0.18+0.70*band; return oklch(L, maxChroma(L,phase)*0.92, phase);
}

vec2 cmul(vec2 a, vec2 b) { return vec2(a.x*b.x-a.y*b.y, a.x*b.y+a.y*b.x); }
vec2 cdiv(vec2 a, vec2 b) { float d=dot(b,b); return vec2(dot(a,b), a.y*b.x-a.x*b.y)/d; }

// --- injected per-mode functions ---
// SCALAR_FN
// COLOR_FN

float mapH(vec2 p, float t) { return scalar(p, t) * 0.26; }

vec3 calcNormal(vec2 p, float t) {
  float e = 0.005;
  return normalize(vec3(
    mapH(p-vec2(e,0.0),t) - mapH(p+vec2(e,0.0),t),
    mapH(p-vec2(0.0,e),t) - mapH(p+vec2(0.0,e),t),
    2.0*e
  ));
}

void main() {
  vec2 uv = (gl_FragCoord.xy * 2.0 - iResolution.xy) / iResolution.y;

  vec3 ro = vec3(0.0, -0.9, -1.5);
  vec3 ww = normalize(-ro);
  vec3 uu = normalize(cross(ww, vec3(0.0,1.0,0.0)));
  vec3 vv = cross(uu, ww);
  vec3 rd = normalize(uv.x*uu + uv.y*vv + 1.5*ww);

  float tt = 0.05, dt = 0.022;
  vec3 hitPos = vec3(1e9);
  float prevSign = sign(ro.z - mapH(ro.xy, iTime));
  for (int i = 0; i < 200; i++) {
    vec3 p = ro + tt*rd;
    if (p.z > 0.5) break;
    float curSign = sign(p.z - mapH(p.xy, iTime));
    if (curSign != prevSign) {
      float t0=tt-dt, t1=tt;
      for (int j=0; j<7; j++) {
        float tm=(t0+t1)*0.5;
        vec3 pm=ro+tm*rd;
        if (sign(pm.z-mapH(pm.xy,iTime))==prevSign) t0=tm; else t1=tm;
      }
      hitPos = ro+(t0+t1)*0.5*rd;
      break;
    }
    prevSign=curSign; tt+=dt;
  }

  if (hitPos.x > 1e8) { gl_FragColor = vec4(vec3(0.04), 1.0); return; }

  vec3 nor = calcNormal(hitPos.xy, iTime);

  if (u_render == 0) {
    float NdotV = abs(dot(nor, -rd));
    float rim   = pow(1.0-NdotV, 3.0);
    float sss   = pow(max(0.0, dot(rd, nor)), 3.5)*0.25;
    gl_FragColor = vec4(vec3(0.015 + rim*0.90 + sss), 1.0);
  } else {
    // Spherical normal map: azimuth → hue, elevation (nor.z) → luminosity, C = max available
    float nH   = atan(nor.y, nor.x);                          // -π … +π
    float nL   = 0.20 + 0.55 * clamp(nor.z, 0.0, 1.0);       // 0.20 (edge) … 0.75 (flat)
    vec2  luv  = vec2((nH + PI) / (2.0 * PI), nL);
    vec3  col  = texture2D(u_lut, luv).rgb;
    gl_FragColor = vec4(pow(max(col, 0.0), vec3(0.4545)), 1.0);
  }
}
