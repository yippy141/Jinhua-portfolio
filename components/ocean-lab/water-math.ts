// Amplitude (m), spatial frequency (x,z), angular speed and phase.
// Upload exactly the same displacement expression that detects camera contact.
const waves = [[0.34, 0.47, 0.73, 0.92, 0.4], [0.19, -0.85, 0.46, 1.17, 1.5], [0.115, 1.54, 0.64, 1.44, 2.3], [0.068, -1.34, 2.25, 1.89, 3.1]] as const;

export function surfaceHeight(x: number, z: number, t: number, swell: number) {
  return waves.reduce((h, [a, kx, kz, s, p]) => h + a * Math.sin(kx * x + kz * z + t * s + p), 0) * swell;
}
export const waveShader = `float heightAt(vec2 p, float t) { return swell * (${waves.map(([a, x, z, s, p]) => `${a} * sin(dot(p,vec2(${x},${z})) + t*${s} + ${p})`).join("+")}); }`;
export const skyAndWater = `
float hash21(vec2 p) {
  vec3 p3=fract(vec3(p.xyx)*.1031);
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float waterNoise(vec2 p) {
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),
             mix(hash21(i+vec2(0,1)),hash21(i+1.),f.x),f.y);
}
const vec3 sunDir=vec3(.369, .235, -.899);
vec3 sky(vec3 d) {
  float y=max(d.y,0.);
  vec3 col=mix(vec3(.86,.83,.74),vec3(.35,.57,.69),smoothstep(-.02,.67,y));
  vec2 uv=d.xz/max(.06,y+.12);
  float cloud=waterNoise(uv*2.1)*.56+waterNoise(uv*5.3+8.)*.29+waterNoise(uv*14.)*.15;
  col=mix(col,vec3(.94,.90,.80),smoothstep(.43,.74,cloud)*smoothstep(.02,.19,y)*.66);
  float s=max(dot(d,sunDir),0.);
  return col+vec3(.17,.12,.056)*pow(s,20.)+vec3(.29,.24,.16)*smoothstep(.9994,.99985,s);
}
vec3 seaHaze(vec3 ray,float y) {
  float lift=smoothstep(-.9,.58,ray.y);
  float depth=exp(min(0.,y)*.065);
  vec3 shade=mix(vec3(.032,.13,.17),vec3(.17,.43,.49),lift*depth);
  float forward=pow(max(0.,dot(ray,normalize(vec3(.45,.61,-.65)))),5.);
  return shade + vec3(.095,.15,.12)*forward*depth;
}
`;
export const relief = `
float bed(vec2 p) {
  float u=(p.x+11.+sin(p.y*.12)*2.)/4.3;
  float ridge=4.5*exp(-u*u);
  float v=(p.x-13.+cos(p.y*.12)*3.)/5.;
  float bank=2.6*exp(-v*v);
  return -13.5+ridge+bank+sin(p.x*.19+p.y*.11)*.65+sin(p.y*.33-p.x*.25)*.24;
}
`;

export function bedHeight(x: number, z: number) {
  return -13.5 + 4.5 * Math.exp(-(((x + 11 + Math.sin(z * .12) * 2) / 4.3) ** 2)) + 2.6 * Math.exp(-(((x - 13 + Math.cos(z * .12) * 3) / 5) ** 2)) + Math.sin(x * .19 + z * .11) * .65 + Math.sin(z * .33 - x * .25) * .24;
}
