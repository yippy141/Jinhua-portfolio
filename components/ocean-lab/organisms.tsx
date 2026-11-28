import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, SphereGeometry, Vector3 } from "three";
import { anchors, maxStep, seeded, type OceanOptions, type OceanProject } from "./config";
import { bodyAt, displace, type Runtime } from "./dynamics";
import { skyAndWater } from "./water-math";

// Bell, four folded oral arms and fine marginal filaments. Shared between colonies.

function membranes() {
  const xyz: number[] = [],
    uv: number[] = [],
    parts: number[] = [],
    index: number[] = [];
  const sample = (u: number, v: number, x: number, y: number, z: number, part: number) => {
    xyz.push(x, y, z);
    uv.push(u, v);
    parts.push(part);
  };
  function grid(cols: number, rows: number, point: (u: number, v: number) => void) {
    const offset = xyz.length / 3;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      point(i / cols, j / rows);
      if (i < cols && j < rows) {
        const k = offset + j * (cols + 1) + i;
        index.push(k, k + 1, k + cols + 1, k + 1, k + cols + 2, k + cols + 1);
      }
    }
  }
  grid(76, 32, (u, v) => {
    const a = u * Math.PI * 2,
      theta = .009 + v * 1.82;
    const lobe = 1 + (.018 + .033 * v * v) * Math.sin(12 * a + .3 * v) + .035 * Math.sin(3 * a);
    const r = Math.sin(theta) * .88 * lobe;
    sample(u, v, Math.cos(a) * r, .78 * Math.cos(theta) + .042 * Math.cos(12 * a) * v ** 5, Math.sin(a) * r * .91, 0);
  });
  const rng = seeded(8892);
  for (let j = 0; j < 4; j++) {
    const a = j * Math.PI * .5 + .4,
      length = 1 + rng() * .45;
    grid(5, 33, (u, v) => {
      const theta = a + v * 3.6,
        r = .18 + v * .17,
        across = u * 2 - 1;
      const ripple = Math.sin(22 * v + u * 4 + a);
      const w = (.085 + .11 * Math.sin(Math.PI * v)) * (.8 + .2 * ripple) * (1 - .83 * v);
      sample(u, v, r * Math.cos(theta) + across * w * Math.cos(theta + 1.3), .23 - length * v + .063 * ripple * across, r * Math.sin(theta) + across * w * Math.sin(theta + 1.3), 1);
    });
  }
  for (let j = 0; j < 26; j++) {
    const a = j * 2.39996,
      len = .64 + rng() * 1.55;
    grid(1, 20, (u, v) => {
      const r = .81 * (1 - .36 * v),
        wave = .085 * Math.sin(7 * v + a) * v;
      sample(u, v, Math.cos(a) * r + wave + (u - .5) * .012, -.13 - v * len, Math.sin(a) * r * .91 + v * v * .27 + .09 * Math.cos(6 * v + a) * v, 2);
    });
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setAttribute("part", new Float32BufferAttribute(parts, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const vertex = `
uniform float time, seed, pearl;
attribute float part;
varying vec3 vNormal,vWorld;varying vec2 vUv;varying float vPart;
void main(){
 vec3 p=position;float t=time*1.27+seed;
 if(pearl<.5){
   float pulse=.5+.5*sin(t+.32*sin(t));
   p.xz*=1.-.075*pulse;
   p.y*=1.+.08*pulse;
   float trail=max(0.,-p.y);
   p.x+=trail*trail*.08*sin(t*.66+p.y*1.6);
   p.z+=trail*.092*cos(t*.7+p.y);
 }else{
   p*=1.+.042*sin(p.y*6.+p.z*3.)+.021*sin(p.x*7.+p.z*2.);
   p.y*=.83;p.z*=.92;
 }
 vWorld=(modelMatrix*vec4(p,1.)).xyz;
 vNormal=normalize(mat3(modelMatrix)*normal);
 vPart=part;vUv=uv;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
}`;

const fragment = skyAndWater + `
uniform float time,seed,pearl,clarity;
varying vec3 vNormal,vWorld;varying vec2 vUv;varying float vPart;
void main(){
 vec3 n=normalize(vNormal), ray=normalize(vWorld-cameraPosition);
 float rim=pow(1.-abs(dot(n,ray)),1.7), side=.5+.5*dot(n,normalize(vec3(-.38,.84,.27)));
 float phase=vUv.x*6.283185,light=side;
 vec3 color;float alpha;
 if(pearl>.5){
   float layers=.5+.5*sin(35.*vUv.y+3.*sin(phase*4.)+1.4*sin(phase*7.+vUv.y*17.));
   float silk=waterNoise(vUv*vec2(56.,180.));
   vec3 nacre=mix(vec3(.47,.66,.66),vec3(.81,.73,.67),.5+.5*sin(rim*5.+phase*1.8));
   color=nacre*(.49+.49*light)+.053*layers+.025*silk+vec3(.17,.155,.12)*rim;
   color+=vec3(.40,.36,.27)*pow(max(0.,dot(reflect(ray,n),normalize(vec3(-.4,.8,.4)))),24.);
   alpha=.65+.27*rim;
 }else if(vPart<.5){
   float radial=exp(-abs(sin(phase*12.+.66*sin(vUv.y*7.+phase*2.)))*13.);
   float branch=exp(-abs(sin(phase*36.+vUv.y*9.+sin(phase*5.+vUv.y*9.)))*14.);
   float hem=smoothstep(.86,1.,vUv.y);
   float ring=exp(-abs(vUv.y-.88)*68.);
   color=mix(vec3(.50,.69,.71),vec3(.88,.79,.68),side*.71+hem*.13);
   color+=.10*radial+.06*branch+.13*ring;
   alpha=.17+.42*rim+.3*radial+.13*branch+.22*hem+.10*ring;
 }else{
   float fold=.5+.5*cos(10.*vUv.x+15.*vUv.y+seed);
   color=mix(vec3(.55,.65,.68),vec3(.89,.72,.61),fold);
   alpha=vPart>1.5?.44:.38+.28*fold;
 }
 float dist=distance(cameraPosition,vWorld);
 color=mix(seaHaze(ray,cameraPosition.y),color,exp(-dist*.028/clarity));
 gl_FragColor=vec4(color,alpha);
}`;

function Organism({
  project,
  world,
  options,
  geometry,
  ordinal
}: {
  project: OceanProject;
  world: Runtime;
  options: OceanOptions;
  geometry: BufferGeometry;
  ordinal: number;
}) {
  const group = useRef<Group>(null);
  const state = useMemo(() => makeOrganism(project.slug, ordinal), [project.slug, ordinal]);
  const material = useMemo(() => ({
    uniforms: state.uniforms
  }), [state]);
  useFrame(({
    camera
  }, raw) => advanceOrganism(state, group.current, project.slug, ordinal, world, options, camera.position, raw), -1);
  return <group
    ref={group}
    position={anchors[project.slug as keyof typeof anchors]}
    scale={ordinal === 0 ? .95 : 1}
  >
    <mesh geometry={geometry}><shaderMaterial
      args={[material]}
      vertexShader={vertex}
      fragmentShader={fragment}
      side={DoubleSide}
      transparent
      depthWrite={false}
      forceSinglePass
    /></mesh>
  </group>;
}

export function Organisms({
  projects,
  world,
  options
}: {
  projects: OceanProject[];
  world: Runtime;
  options: OceanOptions;
}) {
  const geometry = useMemo(() => {
    const pearl = new SphereGeometry(.84, 64, 36);
    pearl.setAttribute("part", new Float32BufferAttribute(new Float32Array(pearl.attributes.position.count), 1));
    return {
      jelly: membranes(),
      pearl
    };
  }, []);
  useEffect(() => () => {
    geometry.pearl.dispose();
    geometry.jelly.dispose();
  }, [geometry]);
  return projects.map((p, i) => <Organism
    key={p.slug}
    ordinal={i}
    project={p}
    options={options}
    world={world}
    geometry={geometry[options.treatment]}
  />);
}

function makeOrganism(slug: string, ordinal: number) {
  const a = anchors[slug as keyof typeof anchors]!;
  return {
    anchor: new Vector3(...a),
    target: new Vector3(),
    body: bodyAt(a),
    uniforms: {
      time: {
        value: 0
      },
      seed: {
        value: ordinal * 2.67
      },
      pearl: {
        value: 0
      },
      clarity: {
        value: 1
      }
    }
  };
}

function advanceOrganism(state: ReturnType<typeof makeOrganism>, group: Group | null, slug: string, ordinal: number, world: Runtime, options: OceanOptions, eye: Vector3, raw: number) {
  const {
      body,
      anchor,
      target,
      uniforms
    } = state,
    t = world.time + ordinal * 3.7;
  const hold = world.focus === slug;
  if (!hold) {
    target.copy(anchor);
    target.x += .19 * Math.sin(t * .38);
    target.y += .15 * Math.sin(t * .51);
    target.z += .12 * Math.cos(t * .29);
    if (!options.paused || world.velocity.lengthSq() > .001) displace(body, target, eye, world.velocity, Math.min(raw, maxStep), 1.4, 4.5);
    if (group) {
      group.position.copy(body.position);
      group.rotation.set(.07 * Math.sin(t * .31), ordinal * 2.5 + .14 * Math.sin(t * .27), .15 * Math.cos(t * .33));
    }
    uniforms.time.value = world.time;
  }
  uniforms.pearl.value = Number(options.treatment === "pearl");
  uniforms.clarity.value = options.clarity;
  world.centers.set(slug, body.position);
}
