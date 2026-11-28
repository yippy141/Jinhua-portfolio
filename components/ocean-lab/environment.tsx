import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { DoubleSide, Vector2 } from "three";
import { type OceanOptions } from "./config";
import type { Runtime } from "./dynamics";
import { relief, skyAndWater, waveShader } from "./water-math";
const common = `
uniform float time, swell, clarity, contactAge;
uniform vec2 contact;
varying vec3 vWorld;
`;
const disturbance = `
float splash(vec2 p) {
  float r=length(p-contact);
  float age=clamp(contactAge,0.,1.4);
  return .075*sin(r*18.-age*20.)*exp(-8.*abs(r-age*2.2))*
    (1.-smoothstep(.45,1.4,age))*step(0.,contactAge);
}`;

const waterVertex = common + waveShader + disturbance + `
void main() {
  // A compact high-resolution central patch expands continuously to the horizon.
  vec2 uv=position.xy*2.;
  vec2 p=uv*(29.+pow(abs(uv),vec2(3.))*270.);
  vWorld=vec3(p.x,heightAt(p,time)+splash(p),p.y);
  gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
}`;

const waterFragment = common + skyAndWater + waveShader + disturbance + `
float facet(vec2 p) {
  vec2 warp=vec2(sin(p.y*.83+time*.37),cos(p.x*.68-time*.24));
  vec2 q=p+warp*.31;
  return heightAt(p,time)+splash(p)+swell*(
    .029*sin(dot(q,vec2(3.63,4.87))+time*2.2)
    +.014*sin(dot(q,vec2(-7.7,6.1))-time*2.6)
    +.007*sin(dot(q,vec2(13.6,3.9))+time*3.4)
    +.0038*sin(dot(q,vec2(-18.2,14.3))-time*4.1));
}
void main() {
  vec3 ray=normalize(vWorld-cameraPosition);
  float range=distance(cameraPosition,vWorld);
  vec2 p=vWorld.xz;
  float e=clamp(range*.001,.018,.34);
  vec3 n=normalize(vec3(facet(p-vec2(e,0))-facet(p+vec2(e,0)),2.*e,
                        facet(p-vec2(0,e))-facet(p+vec2(0,e))));
  vec3 refl=reflect(ray,n);
  float facing=abs(dot(-ray,n));
  float fres=.035+.965*pow(1.-clamp(facing,0.,1.),4.);
  vec3 deep=mix(vec3(.085,.24,.27),vec3(.20,.40,.42),n.z*.45+.44);
  float glint=pow(max(0.,dot(refl,sunDir)),min(490.,140.+range*3.));
  vec3 top=mix(deep,sky(refl),.18+.8*fres)+vec3(.93,.74,.47)*glint;
  top=mix(top,vec3(.74,.78,.75),1.-exp(-range*.005));
  // Snell's window. Ripple normals break the window into short moving facets.
  float escape=smoothstep(.52,.77,facing);
  vec3 transmitted=refract(ray,-n,1.333);
  vec3 reflected=reflect(ray,-n);
  float crest=clamp(.5+.48*heightAt(p,time)/max(.5,swell),0.,1.);
  float skyVisibility=max(escape,.17*facing);
  vec3 silver=mix(vec3(.37,.64,.68),sky(normalize(transmitted+vec3(0.,.001,0.))),.56);
  vec3 under=seaHaze(reflected,-.7)+vec3(.052,.088,.077)*(crest+.55*facing);
  under=mix(under,silver,skyVisibility);
  under+=vec3(.18,.17,.10)*pow(max(0.,dot(ray,normalize(vec3(.37,.82,-.43))+dot(n.xz,vec2(.065)))),28.);
  under=mix(seaHaze(ray,cameraPosition.y),under,exp(-range*.025/clarity));
  // Winding faces down in this x/z parameterization.
  // Within a wave of the lens the thin interface lets the real shelf and
  // silhouettes show through. Further away the deep column absorbs them.
  float sheet=smoothstep(.06,2.1,range);
  float opacity=mix(.15+.27*fres,1.,sheet);
  gl_FragColor=vec4(gl_FrontFacing ? under : top,opacity);
}`;

const skyVertex = common + `
void main(){
  // Directional sky only. All boundary pixels and contact motion come from
  // the separately depth-tested, displaced world mesh.
  vec2 ndc=position.xy*2.;
  vec3 viewRay=vec3(ndc.x/projectionMatrix[0][0],ndc.y/projectionMatrix[1][1],-1.);
  vWorld=cameraPosition+vec3(dot(viewMatrix[0].xyz,viewRay),dot(viewMatrix[1].xyz,viewRay),dot(viewMatrix[2].xyz,viewRay));
  gl_Position=vec4(ndc,.99999,1.);
}`;

const skyFragment = common + skyAndWater + waveShader + `
void main(){
  vec3 ray=normalize(vWorld-cameraPosition);
  float submerged=1.-smoothstep(-.32,.32,cameraPosition.y-heightAt(cameraPosition.xz,time));
  gl_FragColor=vec4(mix(sky(ray),seaHaze(ray,cameraPosition.y),submerged),1.);
}`;

const bedVertex = common + relief + `
void main(){
  vec2 p=position.xy*140.;
  vWorld=vec3(p.x,bed(p),p.y);
  gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
}`;

const bedFragment = common + skyAndWater + `
void main(){
  vec2 p=vWorld.xz;
  vec3 ray=normalize(vWorld-cameraPosition);
  float range=distance(vWorld,cameraPosition);
  float grit=waterNoise(p*2.7)*.65+waterNoise(p*12.)*.35;
  float dunes=sin(p.y*6.5+p.x*1.8+3.*sin(p.x*.69)+1.2*sin(p.y*.84));
  float ripple=dunes*exp(-range*.031);
  vec2 q=p*.96+vec2(time*.16,-time*.092);
  q+=.65*vec2(sin(q.y*1.7+sin(q.x)),cos(q.x*1.44));
  float lines=abs(sin(q.x+q.y*.69)+.7*sin(q.y*1.39-q.x*.37));
  float net=exp(-lines*12.)*(.3+.7*waterNoise(p*.34+time*.06));
  float pools=waterNoise(p*.21)*.68+waterNoise(p*.55)*.32;
  vec3 sand=mix(vec3(.16,.27,.25),vec3(.56,.59,.48),pools);
  sand+=vec3(.038,.037,.026)*(ripple+grit-.5)+vec3(.12,.16,.11)*net;
  vec3 normal=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
  sand*=.73+.35*abs(dot(normal,normalize(vec3(.5,.7,-.42))));
  gl_FragColor=vec4(mix(seaHaze(ray,cameraPosition.y),sand,exp(-range*.048/clarity)),1.);
}`;

export function WaterColumn({
  world,
  options,
  compact
}: {
  world: Runtime;
  options: OceanOptions;
  compact: boolean;
}) {
  const material = useMemo(() => makeWaterMaterial(), []);
  useFrame(() => material.update(world, options), -2);
  const segments = compact ? 128 : 192;
  return <>
    <mesh renderOrder={-3} frustumCulled={false}>
      <planeGeometry args={[1, 1]} />
      <shaderMaterial
        args={[material.parameters]}
        vertexShader={skyVertex}
        fragmentShader={skyFragment}
        depthTest={false}
        depthWrite={false}
      />
    </mesh>
    <mesh frustumCulled={false} renderOrder={-2}>
      <planeGeometry args={[1, 1, segments, segments]} />
      <shaderMaterial
        args={[material.parameters]}
        vertexShader={waterVertex}
        fragmentShader={waterFragment}
        side={DoubleSide}
        transparent
        forceSinglePass
      />
    </mesh>
    <mesh frustumCulled={false}>
      <planeGeometry args={[1, 1, 110, 96]} />
      <shaderMaterial
        args={[material.parameters]}
        vertexShader={bedVertex}
        fragmentShader={bedFragment}
        side={DoubleSide}
      />
    </mesh>
  </>;
}

function makeWaterMaterial() {
  const uniforms = {
    time: {
      value: 0
    },
    swell: {
      value: 1
    },
    clarity: {
      value: 1
    },
    contact: {
      value: new Vector2()
    },
    contactAge: {
      value: -1
    }
  };
  return {
    parameters: {
      uniforms
    },
    update(world: Runtime, options: OceanOptions) {
      uniforms.time.value = world.waveTime;
      uniforms.swell.value = options.swell;
      uniforms.clarity.value = options.clarity;
      uniforms.contact.value.set(world.contact.x, world.contact.z);
      uniforms.contactAge.value = world.splashTime < 0 ? -1 : world.diveTime - world.splashTime;
    }
  };
}
