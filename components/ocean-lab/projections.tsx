import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { Camera, MathUtils, Vector3 } from "three";
import { thoughtAnchors, type OceanOptions, type OceanProject, type Thought } from "./config";
import { bodyAt, displace, type Runtime } from "./dynamics";

type Args = {
  host: HTMLElement;
  world: Runtime;
  projects: OceanProject[];
  thoughts: Thought[];
  options: OceanOptions;
};
// HTML text keeps the site's fonts, CJK glyphs, native links and focus behavior.
// Project the actual 3D points after the camera and tether simulation step.

export function Projections({
  host,
  world,
  projects,
  thoughts,
  options
}: Args) {
  const elements = useMemo(() => bindElements({
    projects,
    thoughts,
    host
  }), [host, projects, thoughts]);
  useEffect(() => observeLabelWidths(elements.labels), [elements]);
  useFrame(({
    camera,
    size
  }, dt) => projectLabels(elements, world, options, camera, size.width, size.height, dt));
  return null;
}

function bindElements({
  projects,
  thoughts,
  host
}: Pick<Args, "projects" | "thoughts" | "host">) {
  const labels = projects.map(p => ({
    id: p.slug,
    element: host.querySelector<HTMLElement>(`[data-organism="${p.slug}"]`)!,
    x: 0,
    y: 0,
    centerX: 0,
    centerY: 0,
    radius: 0,
    d: 0,
    width: 100,
    measured: 100,
    shown: false
  }));
  const words = thoughts.map((th, i) => ({
    element: host.querySelector<HTMLElement>(`[data-thought="${th.id}"]`)!,
    anchor: new Vector3(...thoughtAnchors[th.id]),
    body: bodyAt(thoughtAnchors[th.id]),
    seed: i * 2.39
  }));
  return {
    labels,
    words,
    projected: new Vector3(),
    target: new Vector3()
  };
}

function projectLabels(elements: ReturnType<typeof bindElements>, world: Runtime, options: OceanOptions, camera: Camera, width: number, height: number, dt: number) {
  const {
    labels,
    words,
    projected,
    target
  } = elements;
  const submerged = camera.position.y < -.55;
  for (const l of labels) {
    const p = world.centers.get(l.id);
    if (!p || !l.element) continue;
    projected.copy(p).project(camera);
    l.d = camera.position.distanceTo(p);
    const centerX = (projected.x * .5 + .5) * width;
    const centerY = (.5 - projected.y * .5) * height;
    const radius = height * .5 * camera.projectionMatrix.elements[5] / Math.max(1, l.d);
    // Label just above the bell; its transparent link target also covers the body.
    l.centerX = centerX;
    l.centerY = centerY;
    l.radius = radius;
    l.y = Math.max(74, centerY - radius * .94 - 8);
    const scale = MathUtils.clamp(1.26 - l.d * .012, .83, 1.16);
    l.width = l.measured * scale;
    l.x = MathUtils.clamp(centerX, l.width * .5 + 8, width - l.width * .5 - 8);
    l.element.style.setProperty("--hit-offset", (centerX - l.x) / scale + "px");
    l.shown = submerged && projected.z < 1 && projected.z > -1 && l.d < 39 && centerX > 2 && centerX < width - 2 && centerY > 56 && l.y > 45 && l.y < height - 45;
    l.element.style.transform = `translate3d(${l.x}px,${l.y}px,0) translate(-50%,-100%) scale(${scale})`;
    l.element.style.setProperty("--hit-height", Math.min(120, radius * 1.95) + "px");
    l.element.style.setProperty("--hit-width", Math.min(125, radius * 1.65) + "px");
  }
  labels.sort((a, b) => Number(world.focus === b.id) - Number(world.focus === a.id) || a.d - b.d);
  for (let i = 0; i < labels.length; i++) {
    const l = labels[i];
    for (let j = 0; l.shown && j < i; j++) {
      const near = labels[j];
      if (near.shown && Math.abs(near.x - l.x) < (near.width + l.width) * .5 + 8 && Math.abs(near.y - l.y) < 34) l.shown = false;
    }
    if (l.element) l.element.hidden = !l.shown;
  }
  for (const {
    element,
    anchor,
    body,
    seed
  } of words) {
    if (!element) continue;
    const t = world.time * .17 + seed;
    target.copy(anchor);
    target.x += .68 * Math.sin(t);
    target.z += .78 * Math.cos(t * .76);
    target.y += .35 * Math.cos(t * 1.33);
    if (!options.paused || world.velocity.lengthSq() > .001) displace(body, target, camera.position, world.velocity, dt, .95, 1.9);
    projected.copy(body.position).project(camera);
    const d = camera.position.distanceTo(body.position);
    const x = (.5 + projected.x * .5) * width,
      y = (.5 - projected.y * .5) * height;
    const outsideView = projected.z > 1 || projected.z < -1 ||
      Math.abs(projected.x) > 1.1 || Math.abs(projected.y) > .86;
    const coversProject = labels.some(label => {
      if (!label.shown) return false;
      const overName = Math.abs(x - label.x) < label.width * .5 + 58 &&
        Math.abs(y - label.y) < 40;
      const overBody = Math.abs(x - label.centerX) < label.radius + 27 &&
        y > label.centerY - label.radius && y < label.centerY + label.radius * 1.6;
      return overName || overBody;
    });
    element.hidden = !submerged || outsideView || d < 1.9 || coversProject;
    if (element.hidden) continue;
    element.style.opacity = String(.17 + .34 * Math.exp(-d * .055));
    element.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%) scale(${MathUtils.clamp(8 / d, .61, 1.6)})`;
  }
}

function observeLabelWidths(labels: ReturnType<typeof bindElements>["labels"]) {
  const measure = () => {
    for (const label of labels) {
      label.measured = label.element?.offsetWidth || label.measured;
    }
  };
  const observer = new ResizeObserver(measure);
  for (const label of labels) {
    if (label.element) observer.observe(label.element);
  }
  measure();
  return () => observer.disconnect();
}
