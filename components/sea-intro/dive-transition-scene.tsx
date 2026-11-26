"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { sampleWater, type DiveClock, type WaterSample } from "./dive-clock";
import { CUES, type IntroConfig } from "./sea-intro-config";

type ThreeModule = typeof import("three");
type MapboxMap = import("mapbox-gl").Map;
export type DrawDiveFrame = (progress: number, force?: boolean) => void;

const SURFACE_VERTEX = /* glsl */ `
  varying vec2 uvScreen;
  void main() {
    uvScreen = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

// A tilted lens meeting a swell. Before contact the facets reflect sky light.
// At contact their normals refract one copy of the actual geographic frame.
const SURFACE_FRAGMENT = /* glsl */ `
  varying vec2 uvScreen;
  uniform float aspect, approach, contact, distanceDown, seconds, bend;
  uniform float hasCoast, coastScale;
  uniform sampler2D coast;
  uniform vec3 shallow, deep, light;

  vec2 slope(vec2 p, float t) {
    return vec2(
      sin(p.x * 1.7 + p.y + sin(p.y * .8) + t) +
        .33 * cos(p.x * 4.2 - p.y * 2.3 - t * .8),
      cos(p.y * 2.3 - p.x * .9 + cos(p.x + t * .6)) +
        .26 * sin(p.y * 5.1 + p.x * 1.8 + t)
    );
  }
  void main() {
    vec2 uv = uvScreen;
    vec2 view = (uv - .5) * vec2(aspect, 1.);
    // Foreshorten the far ripples and enlarge the near ones on approach.
    vec2 water = view / (.88 + .65 * uv.y) * mix(12., 4., approach);
    vec2 n = slope(water, seconds * .8);
    vec2 capillary = slope(water * 3.8 + n * .9, seconds * 1.1);
    n += .16 * capillary;
    float fold = .063 * n.y + .04 * sin(view.x * 5. + n.x + seconds);
    float surface = mix(-.29, 1.32, contact) + fold - .09 * view.x / max(aspect, 1.);
    float below = surface - uv.y;
    float wet = smoothstep(-.018, .028, below);
    float lip = exp(-abs(below) * 70.);
    float meniscus = exp(-abs(below - .026 - .008 * capillary.y) * 110.);
    float facet = smoothstep(.28, 1.18, n.y * .75 + n.x * .34);
    float skin = (1. - distanceDown) * approach;
    vec2 coastUV = .5 + (uv - .5) / coastScale + bend * n * (lip + .18) * skin;
    vec3 river = texture2D(coast, clamp(coastUV, .001, .999)).rgb;
    vec3 volume = mix(shallow, deep, distanceDown);
    // Surface light is strongest above and to the left. The angular bands
    // move upward as the camera sinks, losing contrast with depth.
    float sun = exp(-length((uv - vec2(.28, 1.18)) * vec2(aspect, 1.)) * 1.8);
    float angle = (uv.x - .28) * aspect / (1.48 - uv.y);
    float ribbons = sin(angle * 15. + n.x * .34 - distanceDown)
                  + .48 * sin(angle * 31. - seconds * .28 + capillary.y * .22);
    float shaft = smoothstep(-.42, 1.34, ribbons);
    volume += light * sun * (.04 + .32 * shaft * shaft) * (1. - distanceDown);
    volume = mix(volume, river, hasCoast * (1. - contact) * (.74 + .18 * lip));
    vec3 col = mix(shallow, volume, wet);
    col *= 1. - .27 * meniscus * skin;
    col += light * (facet * .055 + lip * (.09 + .24 * facet)) * skin;
    float alpha = max(approach * (.06 + .17 * facet) * (1. - wet), wet);
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

const BUBBLE_VERTEX = /* glsl */ `
  attribute float seed;
  uniform float travel, velocity, seconds, diameter, aspect, contact;
  varying float stretch, gleam;
  void main() {
    float near = position.z;
    vec2 p = position.xy;
    p.x += .022 / aspect * sin(seed * 30. + seconds * 2.);
    p.x *= 1. + travel * near * .24;
    p.y += travel * (.34 + near * 1.18);
    gl_Position = vec4(p, 0., 1.);
    gl_PointSize = diameter * (.16 + near * near * near * 1.5);
    stretch = 1. + velocity * near * abs(p.x) * 1.7;
    // Air is visible only on the wet side, with a few droplets ahead of the lip.
    float waterline = mix(-1.58, 1.64, contact) + .12 * sin(p.x * 4. + seconds);
    gleam = (.3 + .7 * near) * (1. - smoothstep(waterline, waterline + .18 * seed, p.y));
  }
`;
const BUBBLE_FRAGMENT = /* glsl */ `
  uniform float opacity;
  uniform vec3 light;
  varying float stretch, gleam;
  void main() {
    vec2 d = (gl_PointCoord - .5) * 2.;
    d.x *= stretch;
    float r = length(d);
    if (r > 1.) discard;
    float rim = smoothstep(.45, .84, r) * (1. - smoothstep(.84, 1., r));
    float glint = exp(-5. * length(d - vec2(-.34, -.60)));
    gl_FragColor = vec4(light, opacity * gleam * (.055 + rim * .57 + glint * .9));
    #include <colorspace_fragment>
  }
`;

function makeOptics(
  T: ThreeModule, canvas: HTMLCanvasElement, water: IntroConfig["water"],
  mapRef: RefObject<MapboxMap | null>,
) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: false, depth: false });
  const scene = new T.Scene();
  const camera = new T.Camera();
  const coastCanvas = document.createElement("canvas");
  const coast = new T.CanvasTexture(coastCanvas);
  coast.colorSpace = T.SRGBColorSpace;
  coast.generateMipmaps = false;
  coast.minFilter = T.LinearFilter;

  const uniforms = {
    aspect: { value: 1 }, approach: { value: 0 }, contact: { value: 0 },
    distanceDown: { value: 0 }, seconds: { value: 0 }, bend: { value: water.refraction },
    hasCoast: { value: 0 }, coastScale: { value: 1 }, coast: { value: coast },
    shallow: { value: new T.Color(water.shallow) }, deep: { value: new T.Color(water.deep) },
    light: { value: new T.Color(water.light) },
  };
  const surface = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    vertexShader: SURFACE_VERTEX, fragmentShader: SURFACE_FRAGMENT, uniforms,
    transparent: true, depthWrite: false, depthTest: false,
  }));
  surface.frustumCulled = false;
  scene.add(surface);

  // Fixed seeds keep the air pocket in the same place when scrubbing or replaying.
  const positions = new Float32Array(water.bubbleCount * 3);
  const seeds = new Float32Array(water.bubbleCount);
  let seed = 271;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < seeds.length; i++) {
    const side = i % 2 ? 1 : -1;
    positions[3 * i] = side * Math.sqrt(random());
    positions[3 * i + 1] = random() * 2.9 - 2;
    positions[3 * i + 2] = random();
    seeds[i] = random();
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.BufferAttribute(positions, 3));
  geometry.setAttribute("seed", new T.BufferAttribute(seeds, 1));
  const air = {
    travel: { value: 0 }, velocity: { value: 0 }, opacity: { value: 0 },
    diameter: { value: water.bubbleSize }, aspect: uniforms.aspect,
    seconds: uniforms.seconds, contact: uniforms.contact, light: uniforms.light,
  };
  const bubbles = new T.Points(geometry, new T.ShaderMaterial({
    vertexShader: BUBBLE_VERTEX, fragmentShader: BUBBLE_FRAGMENT, uniforms: air,
    transparent: true, depthWrite: false, depthTest: false,
  }));
  bubbles.frustumCulled = false;
  bubbles.renderOrder = 1;
  scene.add(bubbles);

  let capturedZoom = 0;
  let pendingMap: MapboxMap | null = null;
  const capture = () => {
    const map = pendingMap;
    pendingMap = null;
    if (!map) return;
    // Read during Mapbox's render event, before its drawing buffer is cleared.
    // A single small texture avoids copying the map between GPUs every frame.
    try {
      const source = map.getCanvas();
      coastCanvas.width = Math.min(source.width, water.captureWidth);
      coastCanvas.height = Math.max(1, Math.round(coastCanvas.width * source.height / source.width));
      const ctx = coastCanvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(source, 0, 0, coastCanvas.width, coastCanvas.height);
      coast.needsUpdate = true;
      capturedZoom = map.getZoom();
      uniforms.hasCoast.value = 1;
      renderer.render(scene, camera);
    } catch { /* Procedural water also works without readable imagery. */ }
  };
  const cancelCapture = () => {
    pendingMap?.off("render", capture);
    pendingMap = null;
  };
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, water.pixelRatioCap));
    renderer.setSize(w, h, false);
    uniforms.aspect.value = w / Math.max(1, h);
    air.diameter.value = water.bubbleSize * renderer.getPixelRatio();
  }
  resize();
  renderer.compile(scene, camera);

  return {
    resize,
    draw(p: number, w: WaterSample, seconds: number) {
      const map = mapRef.current;
      if (p < CUES.contactStart || p >= CUES.covered) {
        cancelCapture();
        uniforms.hasCoast.value = 0;
      } else if (map && !pendingMap && !uniforms.hasCoast.value) {
        pendingMap = map;
        map.once("render", capture);
        map.triggerRepaint();
      }
      if (map && uniforms.hasCoast.value) {
        uniforms.coastScale.value = 2 ** (map.getZoom() - capturedZoom);
      }
      uniforms.approach.value = w.approach;
      uniforms.contact.value = w.contact;
      uniforms.distanceDown.value = w.distance;
      uniforms.seconds.value = seconds;
      air.travel.value = w.distance;
      air.velocity.value = w.velocity;
      air.opacity.value = Math.sin(w.contact * Math.PI / 2) * (1 - .55 * w.distance);
      renderer.render(scene, camera);
    },
    dispose() {
      cancelCapture();
      surface.geometry.dispose();
      surface.material.dispose();
      geometry.dispose();
      bubbles.material.dispose();
      coast.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

type Props = {
  config: IntroConfig;
  clockRef: RefObject<DiveClock>;
  mapRef: RefObject<MapboxMap | null>;
  drawRef: RefObject<DrawDiveFrame | null>;
};

export function DiveTransitionScene({ config, clockRef, mapRef, drawRef }: Props) {
  const layer = useRef<HTMLDivElement>(null);
  const backing = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const host = layer.current;
    const fog = backing.current;
    const lens = canvas.current;
    if (!host || !fog || !lens) return;
    let active = true;
    let contextLost = false;
    let optics: ReturnType<typeof makeOptics> | undefined;
    let last = -1;
    const draw: DrawDiveFrame = (p, force = false) => {
      if (p === last && !force) return;
      last = p;
      const w = sampleWater(p);
      // This backing reaches alpha 1 even if the GPU or its chunk is unavailable.
      const useOptics = optics && !contextLost;
      fog.style.opacity = String(useOptics ? w.cover ** 3 : w.cover);
      if (!useOptics) fog.style.setProperty("--sky-light", `${(1 - w.distance) * 100}%`);
      host.style.opacity = String(1 - w.reveal);
      lens.style.visibility = p <= CUES.approach ? "hidden" : "visible";
      if (useOptics && p > CUES.approach) optics?.draw(p, w, clockRef.current.elapsedMs / 1000);
    };
    const redraw = () => draw(clockRef.current.progress, true);
    const resize = () => { optics?.resize(); redraw(); };
    const lost = () => {
      contextLost = true;
      lens.style.display = "none";
      redraw();
    };
    drawRef.current = draw;
    redraw();
    import("three").then((T) => {
      // An exceptionally late chunk must not change the medium halfway
      // through a live crossing. Paused debug seeks can still inspect it.
      const clock = clockRef.current;
      if (!active || (!clock.paused && clock.progress >= CUES.contactStart)) return;
      optics = makeOptics(T, lens, config.water, mapRef);
      redraw();
    }).catch(() => { /* The same clock still composites the CSS water. */ });
    window.addEventListener("resize", resize);
    lens.addEventListener("webglcontextlost", lost);
    return () => {
      active = false;
      drawRef.current = null;
      window.removeEventListener("resize", resize);
      lens.removeEventListener("webglcontextlost", lost);
      optics?.dispose();
    };
  }, [clockRef, config, drawRef, mapRef]);

  return (
    <div ref={layer} aria-hidden="true" className="pointer-events-none absolute inset-0 z-20">
      <div ref={backing} className="absolute inset-0 opacity-0" style={{
        backgroundColor: config.water.deep,
        backgroundImage: `linear-gradient(155deg, color-mix(in srgb, ${config.water.shallow} var(--sky-light, 100%), ${config.water.deep}), ${config.water.deep} 85%)`,
      }} />
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
