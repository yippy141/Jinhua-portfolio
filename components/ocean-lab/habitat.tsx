import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { BufferGeometry, DoubleSide, Float32BufferAttribute } from "three";
import { seeded, type OceanOptions } from "./config";
import type { Runtime } from "./dynamics";
import { bedHeight, skyAndWater } from "./water-math";

// Each kelp stipe and its alternating blades share a single indexed ribbon mesh.

function kelpGarden(compact: boolean) {
  const random = seeded(22141),
    xyz: number[] = [],
    uvs: number[] = [],
    info: number[] = [],
    indices: number[] = [];
  function ribbon(steps: number, seed: number, stem: number, sample: (u: number) => [number, number, number, number, number, number]) {
    const base = xyz.length / 3;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps,
        [x, y, z, w, angle, flex] = sample(u);
      for (const side of [-1, 1]) {
        xyz.push(x + side * w * Math.cos(angle), y, z + side * w * Math.sin(angle));
        uvs.push(side, u);
        info.push(seed, flex, stem);
      }
      if (i < steps) {
        const k = base + i * 2;
        indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
      }
    }
  }
  const beds = [[-6.4, -3.5, 8.5], [8.7, -7, 7.5], [-11, -15, 6.6], [11, -21, 7.1], [-12, -28, 7.6], [5, -34, 8.3], [-5, 4, 6.3], [11, 3, 8.5], [-14, -39, 9], [1, -45, 8]];
  for (const [cx, cz, height] of beds) {
    for (let stalk = 0; stalk < (compact ? 6 : 10); stalk++) {
      const x = cx + (random() - .5) * 4.5,
        z = cz + (random() - .5) * 4.7,
        y = bedHeight(x, z) - .12;
      const h = height * (.45 + .58 * random()),
        phase = random() * 6.28,
        lean = (random() - .35) * 1.8;
      const spine = (u: number) => [x + lean * u * u + .22 * Math.sin(u * 5 + phase) * u, y + h * u, z + .42 * u * Math.sin(u * 4 + phase)];
      ribbon(20, phase, 1, u => {
        const [a, b, c] = spine(u);
        return [a, b, c, .011 + .016 * (1 - u), .3, u];
      });
      for (let j = 0; j < 11; j++) {
        const t = .12 + j * .078,
          [a, b, c] = spine(t),
          angle = phase + j * 2.42;
        const length = h * (.11 + .14 * random()) * Math.sin(.35 + t * 2.6);
        const width = (.065 + random() * .13) * Math.min(1, h * .2);
        ribbon(12, phase, 0, u => {
          const out = Math.sin(u * 1.54) * length;
          const frill = 1 + .19 * Math.sin(18. * u + j) + .1 * Math.sin(31. * u);
          return [a + Math.cos(angle) * out + u * u * .32, b + length * (.61 * u - .33 * u * u) + .13 * Math.sin(u * 5 + j) * u, c + Math.sin(angle) * out, width * Math.pow(Math.sin(Math.PI * u), .66) * frill + .004, angle + 1.3 + .71 * Math.sin(u * 6 + phase), t + .12 * u];
        });
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  g.setAttribute("blade", new Float32BufferAttribute(info, 3));
  g.setIndex(indices);
  return g;
}
const plantVertex = `
attribute vec3 blade;
uniform float time;
varying vec2 vUv; varying vec3 vWorld,vBlade;
void main(){
  vUv=uv;vBlade=blade;vec3 p=position;
  p.x+=blade.y*blade.y*(.37*sin(time*.47+p.y*.6+blade.x)+.13*sin(time*.83+p.z));
  p.z+=.21*blade.y*sin(time*.38+p.y*.43+blade.x);
  vec3 delta=p-cameraPosition;
  p+=normalize(delta+.0001)*max(0.,1.1-length(delta))*blade.y;
  vWorld=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
const plantFragment = skyAndWater + `
uniform float clarity;varying vec2 vUv;varying vec3 vWorld,vBlade;
void main(){
  float edge=pow(abs(vUv.x),2.);
  float vein=exp(-abs(vUv.x)*15.);
  float light=.48+.3*sin(vBlade.x+vUv.y*5.)+.22*vBlade.y;
  vec3 leaf=mix(vec3(.055,.16,.14),vec3(.37,.42,.24),light);
  leaf+=vec3(.065,.061,.027)*(edge+vein);
  leaf*=.9+.1*sin(vUv.y*42.+vUv.x*3.);
  vec3 ray=vWorld-cameraPosition;
  gl_FragColor=vec4(mix(seaHaze(normalize(ray),cameraPosition.y),leaf,exp(-length(ray)*.048/clarity)),1.);
}`;
const shaftVertex = `
varying vec2 vUv;varying vec3 vWorld;
void main(){vUv=uv;vWorld=(modelMatrix*vec4(position,1.)).xyz;
 gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}
`;
const shaftFragment = skyAndWater + `
uniform float time; varying vec2 vUv;varying vec3 vWorld;
void main(){
  float u=vUv.x;
  float b=waterNoise(vec2(u*15.+time*.046,vWorld.z*.23));
  float grain=waterNoise(vec2(u*51.+time*.07,vWorld.z*.15));
  float mask=sin(3.14159*u)*smoothstep(0.,.4,vUv.y)*(1.-smoothstep(.83,1.,vUv.y));
  float alpha=mask*(.014+.078*pow(b,2.)+.025*pow(grain,4.))*smoothstep(.7,4.,distance(cameraPosition,vWorld));
  gl_FragColor=vec4(.69,.81,.71,alpha);
}`;

export function Habitat({
  world,
  options,
  compact
}: {
  world: Runtime;
  options: OceanOptions;
  compact: boolean;
}) {
  const kelp = useMemo(() => kelpGarden(compact), [compact]);
  useEffect(() => () => kelp.dispose(), [kelp]);
  const material = useMemo(() => makeKelpMaterial(), []);
  useFrame(() => material.update(world, options), -2);
  return <>
    <mesh geometry={kelp}><shaderMaterial
      args={[material.parameters]}
      vertexShader={plantVertex}
      fragmentShader={plantFragment}
      side={DoubleSide}
    /></mesh>
    {[-9, -18, -31].map((z, i) => <mesh key={z} position={[i * 5 - 4, -7, z]} rotation={[0, -.35, .26]}>
      <planeGeometry args={[12 + i * 2, 15]} />
      <shaderMaterial
        args={[material.parameters]}
        vertexShader={shaftVertex}
        fragmentShader={shaftFragment}
        transparent
        depthWrite={false}
        side={DoubleSide}
      />
    </mesh>)}
  </>;
}

function makeKelpMaterial() {
  const uniforms = {
    time: {
      value: 0
    },
    clarity: {
      value: 1
    }
  };
  return {
    parameters: {
      uniforms
    },
    update(world: Runtime, options: OceanOptions) {
      uniforms.time.value = world.time;
      uniforms.clarity.value = options.clarity;
    }
  };
}
