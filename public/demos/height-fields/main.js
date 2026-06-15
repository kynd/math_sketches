import * as THREE from 'three';

const PLAY_ICON  = '<svg viewBox="0 0 10 12" fill="currentColor" width="14" height="14"><polygon points="1,0 10,6 1,12"/></svg>';
const PAUSE_ICON = '<svg viewBox="0 0 10 12" fill="currentColor" width="14" height="14"><rect x="0" y="0" width="3.5" height="12"/><rect x="6.5" y="0" width="3.5" height="12"/></svg>';

const REC_DURATION = 16;

// Each mode: { name, scalar: glsl string, color: glsl string }
// scalar(vec2 p, float t) → float in [-1,1]  (called inside ray march — keep fast)
// colorFn(vec2 p, float t) → vec3 linear RGB  (called once at hit point)
const MODES = [
  { name: 'Blaschke Product',
    scalar: `float scalar(vec2 p, float t) {
  vec2 z=p, w=vec2(1,0); float r=0.65+0.1*sin(t*0.07);
  for(int k=0;k<6;k++){
    float a=float(k)*PI/3.0+t*(k<3?0.08:-0.08);
    vec2 ak=r*vec2(cos(a),sin(a));
    vec2 den=vec2(1,0)-cmul(vec2(ak.x,-ak.y),z);
    float d2=dot(den,den); if(d2<1e-8)return 0.0;
    w=cmul(w,cdiv(z-ak,den));
  }
  return tanh(log(max(length(w),1e-7))*0.5);
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  vec2 z=p, w=vec2(1,0); float r=0.65+0.1*sin(t*0.07);
  for(int k=0;k<6;k++){
    float a=float(k)*PI/3.0+t*(k<3?0.08:-0.08);
    vec2 ak=r*vec2(cos(a),sin(a));
    vec2 den=vec2(1,0)-cmul(vec2(ak.x,-ak.y),z);
    float d2=dot(den,den); if(d2<1e-8)return vec3(0);
    w=cmul(w,cdiv(z-ak,den));
  }
  return domainColor(atan(w.y,w.x),log(max(length(w),1e-7)));
}`},

  { name: 'Complex Biomorphs',
    scalar: `float scalar(vec2 p, float t) {
  vec2 z=p;
  for(int i=0;i<32;i++){
    vec2 s=vec2(sin(z.x)*cosh(z.y),cos(z.x)*sinh(z.y));
    z=s+p; if(dot(z,z)>4.0) return float(i)/16.0-1.0;
  }
  return -1.0;
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  vec2 z=p;
  for(int i=0;i<60;i++){
    vec2 s=vec2(sin(z.x)*cosh(z.y),cos(z.x)*sinh(z.y));
    z=s+p;
    if(dot(z,z)>4.0){
      float H=mod(atan(z.y,z.x)+t*0.04,2.0*PI);
      return oklch(0.50+0.20*sin(float(i)*0.5),maxChroma(0.55,H)*0.85,H);
    }
  }
  return oklch(0.08,0.0,0.0);
}`},

  { name: 'Newton Fractal',
    scalar: `float scalar(vec2 p, float t) {
  vec2 z=p*1.2;
  for(int i=0;i<32;i++){
    vec2 z2=cmul(z,z),z3=cmul(z2,z),z4=cmul(z3,z);
    vec2 df=4.0*z3; float d2=dot(df,df); if(d2<1e-10)return 1.0;
    z-=cdiv(z4-vec2(1,0),df);
    if(dot(z-vec2(1,0),z-vec2(1,0))<0.001||dot(z+vec2(1,0),z+vec2(1,0))<0.001||
       dot(z-vec2(0,1),z-vec2(0,1))<0.001||dot(z+vec2(0,1),z+vec2(0,1))<0.001)
      return float(i)/16.0-1.0;
  }
  return 1.0;
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  vec2 z=p*1.2;
  for(int i=0;i<60;i++){
    vec2 z2=cmul(z,z),z3=cmul(z2,z),z4=cmul(z3,z);
    vec2 df=4.0*z3; float d2=dot(df,df); if(d2<1e-10)break;
    z-=cdiv(z4-vec2(1,0),df);
    float L=0.35+0.30*(1.0-float(i)/30.0);
    if(dot(z-vec2(1,0),z-vec2(1,0))<0.001){float H=0.3+t*0.03; return oklch(L,maxChroma(L,H)*0.88,H);}
    if(dot(z+vec2(1,0),z+vec2(1,0))<0.001){float H=PI+t*0.03; return oklch(L,maxChroma(L,H)*0.88,H);}
    if(dot(z-vec2(0,1),z-vec2(0,1))<0.001){float H=PI*0.5+t*0.03; return oklch(L,maxChroma(L,H)*0.88,H);}
    if(dot(z+vec2(0,1),z+vec2(0,1))<0.001){float H=PI*1.5+t*0.03; return oklch(L,maxChroma(L,H)*0.88,H);}
  }
  return oklch(0.10,0.0,0.0);
}`},

  { name: 'Lp Metric',
    scalar: `float scalar(vec2 p, float t) {
  float pe=2.0+1.5*sin(t*0.09);
  float lp=pow(pow(abs(p.x),pe)+pow(abs(p.y),pe),1.0/pe);
  return clamp(1.0-lp*1.2,-1.0,1.0);
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  float pe=2.0+1.5*sin(t*0.09);
  float lp=pow(pow(abs(p.x),pe)+pow(abs(p.y),pe),1.0/pe);
  float H=mod(lp*4.5+atan(p.y,p.x)*0.3+t*0.05,2.0*PI);
  float L=0.30+0.45*(0.5+0.5*cos(lp*PI*2.0));
  return oklch(L,maxChroma(L,H)*0.85,H);
}`},

  { name: 'Sevenfold Interference',
    scalar: `float scalar(vec2 p, float t) {
  vec2 q=p*3.5; float s=0.0;
  for(int k=0;k<7;k++){float a=float(k)*PI/3.5+t*0.05; s+=cos(dot(vec2(cos(a),sin(a)),q)+t*0.07);}
  return s/7.0;
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  vec2 q=p*3.5; float s=0.0;
  for(int k=0;k<7;k++){float a=float(k)*PI/3.5+t*0.05; s+=cos(dot(vec2(cos(a),sin(a)),q)+t*0.07);}
  s/=7.0;
  float H=mod(s*PI*1.5+t*0.05,2.0*PI);
  float L=0.35+0.42*(0.5+0.5*s);
  return oklch(L,maxChroma(L,H)*0.88,H);
}`},

  { name: 'Chladni Figures',
    scalar: `float scalar(vec2 p, float t) {
  float m=floor(3.0+1.5*sin(t*0.06)), n=floor(4.0+1.5*cos(t*0.08));
  float px=p.x*PI*0.9, py=p.y*PI*0.9;
  return clamp(cos(m*px)*cos(n*py)-cos(n*px)*cos(m*py),-1.0,1.0);
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  float m=floor(3.0+1.5*sin(t*0.06)), n=floor(4.0+1.5*cos(t*0.08));
  float px=p.x*PI*0.9, py=p.y*PI*0.9;
  float v=cos(m*px)*cos(n*py)-cos(n*px)*cos(m*py);
  float H=mod(v*PI+t*0.04,2.0*PI);
  float L=0.20+0.55*(0.5+0.5*v);
  return oklch(L,maxChroma(L,H)*0.9,H);
}`},

  { name: 'Log-Spiral Field',
    scalar: `float scalar(vec2 p, float t) {
  float r=length(p); if(r<0.01)return 0.0;
  float theta=atan(p.y,p.x)+t*0.08, lr=log(r);
  return tanh((lr*lr-theta*theta)*0.15);
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  float r=length(p); if(r<0.01)return oklch(0.50,0.0,0.0);
  float theta=atan(p.y,p.x)+t*0.08, lr=log(r);
  vec2 w=vec2(lr*lr-theta*theta,2.0*lr*theta);
  return domainColor(atan(w.y,w.x),log(max(length(w),1e-7)));
}`},

  { name: 'Lyapunov Landscape',
    scalar: `float scalar(vec2 p, float t) {
  float rx=clamp(2.5+(p.x+1.0)*0.75,0.0,4.0), ry=clamp(2.5+(p.y+1.0)*0.75,0.0,4.0);
  float x=0.5;
  for(int i=0;i<10;i++){int s=int(mod(float(i),5.0));float r2=(s==2||s==4)?ry:rx; x=r2*x*(1.0-x); x=clamp(x,1e-6,1.0-1e-6);}
  float lam=0.0;
  for(int i=0;i<30;i++){int s=int(mod(float(i),5.0));float r2=(s==2||s==4)?ry:rx; x=r2*x*(1.0-x); x=clamp(x,1e-6,1.0-1e-6); lam+=log(max(abs(r2*(1.0-2.0*x)),1e-7));}
  return clamp(lam/30.0/2.0,-1.0,1.0);
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  float rx=clamp(2.5+(p.x+1.0)*0.75,0.0,4.0), ry=clamp(2.5+(p.y+1.0)*0.75,0.0,4.0);
  float x=0.5;
  for(int i=0;i<10;i++){int s=int(mod(float(i),5.0));float r2=(s==2||s==4)?ry:rx; x=r2*x*(1.0-x); x=clamp(x,1e-6,1.0-1e-6);}
  float lam=0.0;
  for(int i=0;i<30;i++){int s=int(mod(float(i),5.0));float r2=(s==2||s==4)?ry:rx; x=r2*x*(1.0-x); x=clamp(x,1e-6,1.0-1e-6); lam+=log(max(abs(r2*(1.0-2.0*x)),1e-7));}
  lam/=30.0;
  float norm=clamp(lam/2.0,-1.0,1.0);
  float H=norm>0.0?mix(0.1,0.6,norm):mix(3.8,4.5,-norm);
  float L=0.20+0.50*(0.5+0.5*norm);
  return oklch(L,maxChroma(L,H)*0.85,H);
}`},

  { name: 'Jacobi Torus',
    scalar: `float scalar(vec2 p, float t) {
  vec2 q=p*3.2; float al=0.5+0.5*sin(t*0.70), be=0.6+0.5*cos(t*0.55);
  return sin(q.x+al*sin(q.y))*cos(q.y+be*cos(q.x));
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  vec2 q=p*3.2; float al=0.5+0.5*sin(t*0.70), be=0.6+0.5*cos(t*0.55);
  float re=sin(q.x+al*sin(q.y))*cos(q.y+be*cos(q.x));
  float im=cos(q.x+be*cos(q.y))*sin(q.y+al*sin(q.x));
  return domainColor(atan(im,re),log(max(length(vec2(re,im)),1e-7)));
}`},

  { name: 'Fresnel Rings',
    scalar: `float scalar(vec2 p, float t) {
  float r2=dot(p,p);
  float k=6.0+1.5*sin(t*0.12);
  float phi=PI*r2*k+t*0.4+1.5*sin(atan(p.y,p.x)*3.0+t*0.2);
  return cos(phi*sqrt(2.0));
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  float r2=dot(p,p);
  float k=6.0+1.5*sin(t*0.12);
  float phi=PI*r2*k+t*0.4+1.5*sin(atan(p.y,p.x)*3.0+t*0.2);
  float H=mod(phi,2.0*PI);
  float L=0.30+0.50*(0.5+0.5*cos(phi*sqrt(2.0)));
  return oklch(L,maxChroma(L,H)*0.9,H);
}`},

  { name: 'Mandelbrot Orbit Trap',
    scalar: `float scalar(vec2 p, float t) {
  float zoom=0.55+0.45*cos(t*0.05);
  vec2 c=p*zoom*1.4+vec2(-0.75+0.12*sin(t*0.03),0), z=vec2(0);
  float iter=0.0;
  for(int i=0;i<64;i++){
    z=vec2(z.x*z.x-z.y*z.y,2.0*z.x*z.y)+c;
    if(dot(z,z)>1024.0){iter=float(i)-log2(0.5*log2(dot(z,z)));break;}
    iter=float(i+1);
  }
  if(dot(z,z)<=1024.0)return -1.0;
  return clamp(iter/32.0-1.0,-1.0,1.0);
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  float zoom=0.55+0.45*cos(t*0.05);
  vec2 c=p*zoom*1.4+vec2(-0.75+0.12*sin(t*0.03),0), z=vec2(0);
  float minTrap=1e9, trapAngle=0.0, iter=0.0;
  for(int i=0;i<80;i++){
    z=vec2(z.x*z.x-z.y*z.y,2.0*z.x*z.y)+c;
    float d=abs(z.y); if(d<minTrap){minTrap=d;trapAngle=atan(z.y,z.x);}
    if(dot(z,z)>1024.0){iter=float(i)-log2(0.5*log2(dot(z,z)));break;}
    iter=float(i+1);
  }
  if(dot(z,z)<=1024.0)return oklch(0.08,0.0,0.0);
  float H=mod(trapAngle+iter*0.07+t*0.04,2.0*PI);
  float L=0.40+0.30*(0.5+0.5*cos(iter*0.45));
  return oklch(L,maxChroma(L,H)*0.88,H);
}`},

  { name: 'Julia Dynamics',
    scalar: `float scalar(vec2 p, float t) {
  vec2 c=0.7885*vec2(cos(t*0.10),sin(t*0.10)), z=p*1.4; float iter=0.0;
  for(int i=0;i<64;i++){
    z=vec2(z.x*z.x-z.y*z.y,2.0*z.x*z.y)+c;
    if(dot(z,z)>1024.0){iter=float(i)-log2(0.5*log2(dot(z,z)));break;}
    iter=float(i+1);
  }
  if(dot(z,z)<=1024.0)return -1.0;
  return clamp(iter/32.0-1.0,-1.0,1.0);
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  vec2 c=0.7885*vec2(cos(t*0.10),sin(t*0.10)), z=p*1.4; float iter=0.0;
  for(int i=0;i<80;i++){
    z=vec2(z.x*z.x-z.y*z.y,2.0*z.x*z.y)+c;
    if(dot(z,z)>1024.0){iter=float(i)-log2(0.5*log2(dot(z,z)));break;}
    iter=float(i+1);
  }
  if(dot(z,z)<=1024.0)return oklch(0.06,0.0,0.0);
  float H=mod(iter*0.14+t*0.035,2.0*PI);
  float L=0.45+0.28*(0.5+0.5*sin(iter*0.38));
  return oklch(L,maxChroma(L,H)*0.90,H);
}`},

  { name: 'Penrose Quasicrystal',
    scalar: `float scalar(vec2 p, float t) {
  vec2 q=p*5.5; float s=0.0;
  for(int k=0;k<5;k++){float a=float(k)*PI*0.4; s+=cos(dot(vec2(cos(a),sin(a)),q)+float(k)*1.2566+t*0.07);}
  return s/5.0;
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  vec2 q=p*5.5; float s=0.0;
  for(int k=0;k<5;k++){float a=float(k)*PI*0.4; s+=cos(dot(vec2(cos(a),sin(a)),q)+float(k)*1.2566+t*0.07);}
  s/=5.0;
  float H=mod(s*PI+atan(p.y,p.x)*0.4+t*0.04,2.0*PI);
  float L=0.35+0.40*(0.5+0.5*s);
  return oklch(L,maxChroma(L,H)*0.86,H);
}`},

  { name: 'Rational Flow',
    scalar: `float scalar(vec2 p, float t) {
  vec2 z=p*1.5, z2=cmul(z,z), z3=cmul(z2,z);
  vec2 denom=z3-vec2(cos(t*0.08),sin(t*0.08));
  if(dot(denom,denom)<1e-8)return 0.0;
  vec2 w=cdiv(z2,denom);
  return tanh(log(max(length(w),1e-7))*0.4);
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  vec2 z=p*1.5, z2=cmul(z,z), z3=cmul(z2,z);
  vec2 denom=z3-vec2(cos(t*0.08),sin(t*0.08));
  if(dot(denom,denom)<1e-8)return vec3(0);
  vec2 w=cdiv(z2,denom);
  return domainColor(atan(w.y,w.x),log(max(length(w),1e-7)));
}`},

  { name: 'Orbit Trap',
    scalar: `float scalar(vec2 p, float t) {
  float cx=-0.4+0.35*cos(t*0.09), cy=0.6*sin(t*0.09);
  vec2 c=vec2(cx,cy), z=p*1.5; float minTrap=1e9;
  for(int i=0;i<64;i++){
    z=vec2(z.x*z.x-z.y*z.y,2.0*z.x*z.y)+c;
    minTrap=min(minTrap,abs(length(z)-1.0));
    if(dot(z,z)>1024.0)break;
  }
  return exp(-minTrap*5.0)*2.0-1.0;
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  float cx=-0.4+0.35*cos(t*0.09), cy=0.6*sin(t*0.09);
  vec2 c=vec2(cx,cy), z=p*1.5; float minTrap=1e9, trapAngle=0.0;
  for(int i=0;i<80;i++){
    z=vec2(z.x*z.x-z.y*z.y,2.0*z.x*z.y)+c;
    float d=abs(length(z)-1.0); if(d<minTrap){minTrap=d;trapAngle=atan(z.y,z.x);}
    if(dot(z,z)>1024.0)break;
  }
  float glow=exp(-minTrap*5.0);
  float H=mod(trapAngle+t*0.04,2.0*PI);
  float L=0.12+0.62*glow;
  return oklch(L,maxChroma(L,H)*glow*0.90,H);
}`},

  { name: 'Wave Sources',
    scalar: `float scalar(vec2 p, float t) {
  vec2 z=p*2.2; vec2 sum=vec2(0);
  for(int k=0;k<7;k++){
    float fk=float(k+1), a=t*0.07*fk+float(k)*0.897;
    float r2=0.55+0.15*sin(float(k)*1.3);
    float dist=length(z-r2*vec2(cos(a),sin(a)));
    float phi=dist*5.0-t*0.18*fk;
    sum+=vec2(cos(phi),sin(phi))/(1.0+dist*dist*1.5);
  }
  return tanh(sum.x * 0.30);
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  vec2 z=p*2.2; vec2 sum=vec2(0);
  for(int k=0;k<7;k++){
    float fk=float(k+1), a=t*0.07*fk+float(k)*0.897;
    float r2=0.55+0.15*sin(float(k)*1.3);
    float dist=length(z-r2*vec2(cos(a),sin(a)));
    float phi=dist*5.0-t*0.18*fk;
    sum+=vec2(cos(phi),sin(phi))/(1.0+dist*dist*1.5);
  }
  return domainColor(atan(sum.y,sum.x),log(max(length(sum),1e-7)));
}`},

  { name: 'Voronoi Tiling',
    scalar: `float scalar(vec2 p, float t) {
  vec2 q=p*2.0; float d0=1e9, d1=1e9;
  for(int k=0;k<12;k++){
    float fk=float(k), ring=fk<6.0?0.75:1.4, dir=fk<6.0?1.0:-1.0;
    float a=fk*PI/6.0+t*0.04*dir+(fk<6.0?0.0:PI/6.0);
    float d=length(q-ring*vec2(cos(a),sin(a)));
    if(d<d0){d1=d0;d0=d;} else if(d<d1)d1=d;
  }
  return (1.0-exp(-(d1-d0)*6.0))*2.0-1.0;
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  vec2 q=p*2.0; float d0=1e9, d1=1e9, bestA=0.0;
  for(int k=0;k<12;k++){
    float fk=float(k), ring=fk<6.0?0.75:1.4, dir=fk<6.0?1.0:-1.0;
    float a=fk*PI/6.0+t*0.04*dir+(fk<6.0?0.0:PI/6.0);
    float d=length(q-ring*vec2(cos(a),sin(a)));
    if(d<d0){d1=d0;d0=d;bestA=a;} else if(d<d1)d1=d;
  }
  float H=mod(bestA+t*0.025,2.0*PI);
  float L=0.28+0.40*(1.0-exp(-(d1-d0)*6.0));
  return oklch(L,maxChroma(L,H)*0.82,H);
}`},

  { name: 'Burning Ship',
    scalar: `float scalar(vec2 p, float t) {
  float zoom=0.65+0.35*cos(t*0.06);
  vec2 c=p*zoom*1.5+vec2(-0.5,-0.5), z=vec2(0); float iter=0.0;
  for(int i=0;i<64;i++){
    z=abs(z); z=vec2(z.x*z.x-z.y*z.y,2.0*z.x*z.y)+c;
    if(dot(z,z)>1024.0){iter=float(i)-log2(0.5*log2(dot(z,z)));break;}
    iter=float(i+1);
  }
  if(dot(z,z)<=1024.0)return -1.0;
  return clamp(iter/32.0-1.0,-1.0,1.0);
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  float zoom=0.65+0.35*cos(t*0.06);
  vec2 c=p*zoom*1.5+vec2(-0.5,-0.5), z=vec2(0); float iter=0.0;
  for(int i=0;i<80;i++){
    z=abs(z); z=vec2(z.x*z.x-z.y*z.y,2.0*z.x*z.y)+c;
    if(dot(z,z)>1024.0){iter=float(i)-log2(0.5*log2(dot(z,z)));break;}
    iter=float(i+1);
  }
  if(dot(z,z)<=1024.0)return oklch(0.05,0.0,0.0);
  float H=mod(iter*0.09+t*0.035,2.0*PI);
  float L=0.38+0.35*(0.5+0.5*cos(iter*0.42));
  return oklch(L,maxChroma(L,H)*0.86,H);
}`},

  { name: 'Turing Spots',
    scalar: `float scalar(vec2 p, float t) {
  vec2 q=p*3.2; float act=0.0;
  for(int k=0;k<6;k++){float a=float(k)*PI/3.0+t*0.04; act+=cos(dot(vec2(cos(a),sin(a)),q)*4.8+float(k)*2.094);}
  float inh=0.0;
  for(int k=0;k<4;k++){float a=float(k)*PI*0.5+t*0.025+0.4; inh+=cos(dot(vec2(cos(a),sin(a)),q)*1.85+float(k)*1.571);}
  return clamp((act/6.0-inh/4.0*0.75)*1.5,-1.0,1.0);
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  vec2 q=p*3.2; float act=0.0;
  for(int k=0;k<6;k++){float a=float(k)*PI/3.0+t*0.04; act+=cos(dot(vec2(cos(a),sin(a)),q)*4.8+float(k)*2.094);}
  float inh=0.0;
  for(int k=0;k<4;k++){float a=float(k)*PI*0.5+t*0.025+0.4; inh+=cos(dot(vec2(cos(a),sin(a)),q)*1.85+float(k)*1.571);}
  float v=(act/6.0)-(inh/4.0)*0.75;
  float H=mod(v*2.8+t*0.04,2.0*PI);
  float L=0.35+0.42*clamp(v*0.7+0.5,0.0,1.0);
  return oklch(L,maxChroma(L,H)*0.84,H);
}`},

  { name: 'Weierstrass Lattice',
    scalar: `float scalar(vec2 p, float t) {
  vec2 z=p*1.6; float shear=0.15*sin(t*0.06);
  vec2 sum=vec2(0);
  for(int m=-2;m<=2;m++)for(int n=-2;n<=2;n++){
    vec2 omega=vec2(float(m)*2.0+float(n)*shear,float(n)*2.0);
    vec2 diff=z-omega; float d2=dot(diff,diff);
    if(d2<3e-5)continue;
    float d4=d2*d2;
    sum+=vec2(diff.x*diff.x-diff.y*diff.y,-2.0*diff.x*diff.y)/d4;
  }
  return tanh(log(max(length(sum),1e-7))*0.35);
}`,
    color: `vec3 colorFn(vec2 p, float t) {
  vec2 z=p*1.6; float shear=0.15*sin(t*0.06);
  vec2 sum=vec2(0);
  for(int m=-2;m<=2;m++)for(int n=-2;n<=2;n++){
    vec2 omega=vec2(float(m)*2.0+float(n)*shear,float(n)*2.0);
    vec2 diff=z-omega; float d2=dot(diff,diff);
    if(d2<3e-5)continue;
    float d4=d2*d2;
    sum+=vec2(diff.x*diff.x-diff.y*diff.y,-2.0*diff.x*diff.y)/d4;
  }
  return domainColor(atan(sum.y,sum.x),log(max(length(sum),1e-7)));
}`},
];

async function init() {
  const canvas = document.getElementById('canvas');
  const W = canvas.width, H = canvas.height;

  const [tmplSrc, vertSrc, lutFragSrc] = await Promise.all([
    fetch('./shaders/fragment-height.glsl').then(r => r.text()),
    fetch('./shaders/vertex.glsl').then(r => r.text()),
    fetch('./shaders/lut-frag.glsl').then(r => r.text()),
  ]);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  // --- OKLCH LUT: 512×256 texture mapping (H, L) → max-chroma RGB, built once ---
  const LUT_W = 512, LUT_H = 256;
  const lutTarget = new THREE.WebGLRenderTarget(LUT_W, LUT_H, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
  });
  {
    const lutMat = new THREE.ShaderMaterial({
      uniforms: { iResolution: { value: new THREE.Vector2(LUT_W, LUT_H) } },
      vertexShader:   vertSrc,
      fragmentShader: lutFragSrc,
    });
    const lutMesh  = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lutMat);
    const lutScene = new THREE.Scene();
    lutScene.add(lutMesh);
    const lutCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    renderer.setRenderTarget(lutTarget);
    renderer.render(lutScene, lutCam);
    renderer.setRenderTarget(null);
    lutMat.dispose();
  }

  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const scene = new THREE.Scene();

  // Build one material per mode by text-substituting into the template
  function makeMaterial(mode, renderMode) {
    const frag = tmplSrc
      .replace('// SCALAR_FN', mode.scalar)
      .replace('// COLOR_FN',  mode.color);
    return new THREE.ShaderMaterial({
      uniforms: {
        iResolution: { value: new THREE.Vector2(W, H) },
        iTime:       { value: 0 },
        u_render:    { value: renderMode },
        u_lut:       { value: lutTarget.texture },
      },
      vertexShader:   vertSrc,
      fragmentShader: frag,
    });
  }

  let currentModeIdx  = 0;
  let currentRender   = 0;  // 0=rim, 1=color

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  scene.add(mesh);

  // Lazily cache compiled materials: key = `${modeIdx}_${renderMode}`
  const matCache = new Map();
  function getMaterial(modeIdx, renderMode) {
    const key = `${modeIdx}_${renderMode}`;
    if (!matCache.has(key)) matCache.set(key, makeMaterial(MODES[modeIdx], renderMode));
    return matCache.get(key);
  }

  function applyMaterial() {
    mesh.material = getMaterial(currentModeIdx, currentRender);
  }
  applyMaterial();

  // Play/pause
  const playBtn = document.getElementById('play-btn');
  let isPlaying = false, startTs = null, pausedAt = 0, rafId = null;

  function updatePlayBtn() {
    playBtn.innerHTML = isPlaying ? PAUSE_ICON : PLAY_ICON;
    playBtn.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
  }

  function play() {
    startTs = performance.now();
    isPlaying = true;
    updatePlayBtn();
    rafId = requestAnimationFrame(frame);
  }

  function pause() {
    pausedAt += (performance.now() - startTs) * 0.001;
    isPlaying = false;
    cancelAnimationFrame(rafId);
    rafId = null;
    updatePlayBtn();
  }

  playBtn.addEventListener('click', () => {
    if (isPlaying) pause(); else play();
  });

  // Render toggle
  const renderBtn = document.getElementById('render-btn');
  renderBtn.addEventListener('click', () => {
    currentRender = currentRender === 0 ? 1 : 0;
    renderBtn.textContent = currentRender === 0 ? 'Rim' : 'Color';
    renderBtn.setAttribute('aria-label', currentRender === 0 ? 'Rim light' : 'Color');
    renderBtn.classList.toggle('active', currentRender === 0);
    applyMaterial();
    if (!isPlaying) renderer.render(scene, cam);
  });

  // Mode selector
  const modeSelect = document.getElementById('mode-select');
  MODES.forEach((m, idx) => {
    const opt = document.createElement('option');
    opt.value = String(idx);
    opt.textContent = `${idx+1}. ${m.name}`;
    modeSelect.appendChild(opt);
  });
  modeSelect.addEventListener('change', () => {
    currentModeIdx = parseInt(modeSelect.value);
    const nameEl = document.getElementById('info-name');
    if (nameEl) nameEl.textContent = MODES[currentModeIdx].name;
    applyMaterial();
    if (!isPlaying) renderer.render(scene, cam);
  });

  const resetBtn = document.getElementById('reset-btn');
  resetBtn.addEventListener('click', () => {
    if (isPlaying) pause();
    pausedAt = 0;
    if (mesh.material && mesh.material.uniforms)
      mesh.material.uniforms.iTime.value = 0;
    renderer.render(scene, cam);
  });

  // Export video
  const recBtn = document.getElementById('rec-btn');
  let isRecording = false;
  recBtn.addEventListener('click', () => {
    if (isRecording) return;
    isRecording=true; recBtn.classList.add('recording'); recBtn.setAttribute('aria-label','Recording…');
    const wasPlaying=isPlaying; if(isPlaying) pause(); pausedAt=0; play();
    const mimeType=MediaRecorder.isTypeSupported('video/mp4;codecs=h264')?'video/mp4;codecs=h264'
                  :MediaRecorder.isTypeSupported('video/mp4')?'video/mp4'
                  :'video/webm;codecs=vp9';
    const ext=mimeType.startsWith('video/mp4')?'mp4':'webm';
    const stream=renderer.domElement.captureStream(60);
    const recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:25000000});
    const chunks=[];
    recorder.ondataavailable=e=>{if(e.data.size>0)chunks.push(e.data);};
    recorder.onstop=()=>{
      const blob=new Blob(chunks,{type:mimeType.split(';')[0]});
      const url=URL.createObjectURL(blob);
      const a=document.createElement('a'); a.href=url; a.download=`height-field-${Date.now()}.${ext}`; a.click();
      URL.revokeObjectURL(url);
      isRecording=false; recBtn.classList.remove('recording'); recBtn.setAttribute('aria-label','Export video');
      if(!wasPlaying) pause();
    };
    recorder.start();
    setTimeout(()=>recorder.stop(), REC_DURATION*1000);
  });

  function frame(ms) {
    const elapsed = pausedAt + (ms - startTs) * 0.001;
    if (mesh.material && mesh.material.uniforms)
      mesh.material.uniforms.iTime.value = elapsed * 2;
    renderer.render(scene, cam);
    rafId = requestAnimationFrame(frame);
  }

  renderer.render(scene, cam);
  updatePlayBtn();
}

init();
