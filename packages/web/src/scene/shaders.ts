/** 3D simplex noise (Ashima Arts / Stefan Gustavson), shared by the planet's vertex shaders. */
export const NOISE = `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.0-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+C.yyy;vec3 x3=x0-D.yyy;i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;vec3 ns=n_*D.wyz-D.xzx;vec4 j=p-49.0*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.0*x_);vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);vec4 s0=floor(b0)*2.0+1.0;vec4 s1=floor(b1)*2.0+1.0;vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`;

/** The planet's surface: noise-displaced by the voice level, banded, lit from the upper left. */
export const CORE = {
  vertex: `${NOISE}
        uniform float uTime; uniform float uLevel;
        varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main(){
          vec3 p = position;
          float w = snoise(normalize(position) * 2.2 + vec3(uTime * 0.6)) * uLevel * 0.09;
          p += normal * w;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vN = normalize(normalMatrix * normal);
          vV = normalize(-mv.xyz);
          vP = normalize(position);
          gl_Position = projectionMatrix * mv;
        }`,
  fragment: `
        uniform vec3 uColA; uniform vec3 uColB; uniform float uTime; uniform float uThink;
        varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main(){
          float fres = pow(1.0 - max(dot(vN, vV), 0.0), 2.4);
          float light = clamp(dot(vN, normalize(vec3(-0.55, 0.7, 0.6))), 0.0, 1.0);
          vec3 deep = vec3(0.035, 0.02, 0.12);
          vec3 mid = mix(uColB, uColA, 0.35) * 0.55;
          vec3 base = mix(deep, mid, pow(light, 1.6) * 0.85);
          float spec = pow(light, 34.0) * 0.22;
          float bands = sin(vP.y * 26.0 + uTime * (0.3 + uThink * 2.0)) * 0.5 + 0.5;
          base += uColA * bands * 0.025;
          vec3 col = base + uColA * pow(fres, 1.4) * 0.5 + vec3(0.85, 0.95, 1.0) * spec;
          gl_FragColor = vec4(col, 1.0);
        }`,
};

/** A faint additive halo around the planet. */
export const ATMOSPHERE = {
  vertex: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
  fragment: `uniform vec3 uColA; uniform vec3 uColB; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(max(dot(vN, vV), 0.0), 4.0); gl_FragColor = vec4(mix(uColB, uColA, 0.6), f * 0.16); }`,
};

/** Points just above the surface that ripple with the voice and swell while listening. */
export const shell = (radius: number) => ({
  vertex: `${NOISE}
          uniform float uTime; uniform float uLevel; uniform float uListen; uniform float uPixel;
          attribute float seed; varying float vA;
          void main(){
            vec3 d = normalize(position);
            float n = snoise(d * 2.4 + vec3(uTime * 0.5));
            float r = ${radius.toFixed(3)} + n * (0.01 + uLevel * 0.28) + uListen * 0.05;
            vec4 mv = modelViewMatrix * vec4(d * r, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = (1.2 + seed * 1.6 + uLevel * 2.5) * uPixel * (7.0 / -mv.z);
            vA = 0.25 + 0.75 * smoothstep(-0.3, 1.0, n) * (0.4 + uLevel + uListen * 0.6);
          }`,
  fragment: `uniform vec3 uColA; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(uColA, smoothstep(0.5, 0.0, d) * vA * 0.7); }`,
});

/** The ring belt: particles on Kepler-like orbits, pink inside to ice outside, warmer while thinking. */
export const BELT = {
  vertex: `
          uniform float uTime; uniform float uSpeed; uniform float uPixel; uniform float uBoost;
          attribute float radius; attribute float angle; attribute float seed;
          varying float vR; varying float vS;
          void main(){
            float w = 0.16 / pow(radius, 1.5);
            float a = angle + uTime * w * uSpeed;
            vec3 p = vec3(cos(a) * radius, sin(a) * radius, (seed - 0.5) * 0.03);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = (1.0 + seed * 1.8) * (1.0 + uBoost * 0.6) * uPixel * (7.0 / -mv.z);
            vR = radius; vS = seed;
          }`,
  fragment: `
          uniform float uBoost; uniform float uWarm;
          varying float vR; varying float vS;
          void main(){
            float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard;
            float t = clamp((vR - 1.6) / 1.5, 0.0, 1.0);
            vec3 pink = vec3(1.0, 0.35, 0.84);
            vec3 ice = vec3(0.75, 0.97, 1.0);
            vec3 col = mix(pink, ice, t);
            col = mix(col, vec3(1.0, 0.77, 0.42), uWarm * 0.75);
            float a = smoothstep(0.5, 0.0, d) * (0.55 + vS * 0.45) * (1.0 + uBoost * 0.8);
            gl_FragColor = vec4(col, a);
          }`,
};
