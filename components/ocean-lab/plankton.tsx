import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BufferAttribute, DynamicDrawUsage, Vector3 } from "three";
import { seeded, maxStep, type Point, type OceanOptions } from "./config";
import { bodyAt, displace, type Runtime } from "./dynamics";

const vertex = `
attribute float radius, air;
uniform float pixels;
varying float vAir,vDepth,vSize;
void main(){
  vec4 mv=modelViewMatrix*vec4(position,1.);
  vAir=air;vDepth=-mv.z;
  vSize=clamp(pixels*radius/max(.1,-mv.z),1.,64.);
  gl_PointSize=vSize;
  gl_Position=projectionMatrix*mv;
}`;

const fragment = `
varying float vAir,vDepth,vSize;
void main(){
  vec2 q=gl_PointCoord*2.-1.; q.x*=1.+vAir*.085; float r=length(q);
  if(r>1.) discard;
  float body=(1.-smoothstep(.55,1.,r));
  float alpha=.35*body;
  vec3 color=vec3(.77,.82,.70);
  if(vAir>.5){
    float rim=exp(-abs(r-.79)*13.)*(.25+.16*q.y+.12*q.x);
    float glint=exp(-length((q-vec2(-.26,-.61))*vec2(.84,1.8))*7.);
    alpha=(.055*body+rim+glint)*(1.-smoothstep(.88,1.,r));
    color=mix(vec3(.58,.76,.78),vec3(.93,.94,.84),glint+rim*.65);
  }
  alpha*=exp(-max(0.,vDepth)*.038)*smoothstep(.15,.7,vDepth);
  gl_FragColor=vec4(color,alpha);
}`;

export function Plankton({
  world,
  options,
  compact
}: {
  world: Runtime;
  options: OceanOptions;
  compact: boolean;
}) {
  const data = useMemo(() => population(compact), [compact]);
  const attr = useRef<BufferAttribute>(null);
  const uniforms = useMemo(() => ({
    pixels: {
      value: 600
    }
  }), []);
  const material = useMemo(() => ({
    uniforms
  }), [uniforms]);
  useFrame(({
    camera,
    gl,
    size
  }, raw) => {
    advancePopulation(data, world, options, camera.position, uniforms, size.height * gl.getPixelRatio(), raw);
    if (attr.current) attr.current.needsUpdate = true;
  });
  return <points frustumCulled={false} renderOrder={3}>
    <bufferGeometry>
      <bufferAttribute
        ref={attr}
        attach="attributes-position"
        args={[data.positions, 3]}
        usage={DynamicDrawUsage}
      />
      <bufferAttribute attach="attributes-radius" args={[data.radii, 1]} />
      <bufferAttribute attach="attributes-air" args={[data.air, 1]} />
    </bufferGeometry>
    <shaderMaterial
      args={[material]}
      vertexShader={vertex}
      fragmentShader={fragment}
      transparent
      depthWrite={false}
    />
  </points>;
}

function population(compact: boolean) {
  const rng = seeded(557),
    count = compact ? 340 : 640,
    burst = 19;
  const samples = Array.from({
    length: count + burst
  }, (_, i) => {
    const anchor: Point = [(rng() - .5) * 42, -.55 - rng() * 11, 12 - rng() * 55];
    return {
      anchor: new Vector3(...anchor),
      body: bodyAt(anchor),
      seed: rng() * 6.28,
      air: i % 29 === 0 || i >= count
    };
  });
  return {
    count,
    samples,
    positions: new Float32Array(samples.length * 3),
    radii: Float32Array.from(samples, (s, i) => i >= count ? .012 + rng() ** 2 * .069 : s.air ? .03 + rng() * .035 : .009 + rng() * .019),
    air: Float32Array.from(samples, s => Number(s.air)),
    target: new Vector3()
  };
}

function advancePopulation(data: ReturnType<typeof population>, world: Runtime, options: OceanOptions, eye: Vector3, uniforms: {
  pixels: {
    value: number;
  };
}, pixels: number, raw: number) {
  uniforms.pixels.value = pixels * 1.56;
  const t = world.time;
  for (let i = 0; i < data.samples.length; i++) {
    const {
      anchor,
      body,
      seed,
      air
    } = data.samples[i];
    if (i >= data.count) {
      const age = world.splashTime < 0 ? -1 : world.diveTime - world.splashTime;
      if (age < 0 || age > 1.55) {
        data.positions[i * 3 + 1] = 1000;
        continue;
      }
      const a = age,
        ring = .32 + i % 7 * .115 + a * .46;
      data.target.copy(world.contact);
      data.target.x += Math.cos(seed) * ring;
      data.target.y += -.20 - i % 6 * .23 + a * (.56 + i % 4 * .17);
      data.target.z += -1.0 - i % 5 * .28 + Math.sin(seed) * ring + a * .21;
      data.target.toArray(data.positions, i * 3);
    } else {
      data.target.copy(anchor);
      data.target.x += .57 * Math.sin(t * .18 + seed);
      data.target.z += .39 * Math.cos(t * .15 + seed);
      data.target.y += .24 * Math.cos(t * .22 + seed);
      if (air) {
        data.target.y = -10 + (anchor.y + 12 + t * .24) % 9.7;
        if (Math.abs(body.position.y - data.target.y) > 4) body.position.copy(data.target);
      }
      if (!options.paused || world.velocity.lengthSq() > .001 || body.position.distanceToSquared(eye) < 1) displace(body, data.target, eye, world.velocity, Math.min(maxStep, raw), .49, 2.2);
      body.position.toArray(data.positions, i * 3);
    }
  }
}
