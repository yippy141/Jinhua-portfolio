import { MathUtils, Vector3 } from "three";
import { dive, maxStep, type Point, type Command, type Phase } from "./config";
const start = new Vector3(...dive.start);
const end = new Vector3(...dive.end);
const terminal = new Vector3(...dive.arrivalVelocity);

// Cubic Hermite, with zero launch speed and a non-zero arrival derivative.

export function sampleDive(t: number, position: Vector3) {
  const u = MathUtils.clamp(t / dive.seconds, 0, 1);
  const blend = u * u * (3 - 2 * u);
  position.lerpVectors(start, end, blend).addScaledVector(terminal, dive.seconds * u * u * (u - 1));
  return MathUtils.lerp(dive.surfacePitch, dive.arrivalPitch, blend) - 0.15 * Math.sin(Math.PI * u) ** 2;
}

export function bodyAt(p: Point) {
  return {
    position: new Vector3(...p),
    velocity: new Vector3()
  };
}

export type Body = ReturnType<typeof bodyAt>;
const away = new Vector3();
const force = new Vector3();

// A damped tether, with a hard inner clearance for a camera already inside
// the soft pressure field. All scratch vectors are reused across the population.

export function displace(body: Body, target: Vector3, eye: Vector3, wake: Vector3, dt: number, clearance: number, tether: number) {
  const h = Math.min(maxStep, dt);
  const {
    position,
    velocity
  } = body;
  away.subVectors(position, eye);
  const distance = away.length();
  if (distance < 0.0001) {
    away.set(1, 0, 0);
  } else {
    away.multiplyScalar(1 / distance);
  }
  const pressure = Math.max(0, 1 - distance / (clearance * 2.7));
  force.subVectors(target, position).multiplyScalar(tether).addScaledVector(away, 12 * pressure * pressure).addScaledVector(wake, pressure * 0.38).clampLength(0, 19);
  velocity.addScaledVector(force, h).multiplyScalar(Math.exp(-3.4 * h)).clampLength(0, 4);
  position.addScaledVector(velocity, h);
  if (position.distanceToSquared(eye) < clearance * clearance) {
    position.copy(eye).addScaledVector(away, clearance);
    const inward = velocity.dot(away);
    if (inward < 0) velocity.addScaledVector(away, -inward);
  }
}
export const runtime = () => ({
  time: 0,
  diveTime: 0,
  phase: "surface" as Phase,
  velocity: new Vector3(),
  contact: new Vector3(),
  splashTime: -10,
  waveTime: 0,
  command: null as Command | null,
  focus: null as string | null,
  request(command: Command | null) {
    this.command = command;
  },
  stabilize(slug: string | null) {
    this.focus = slug;
  },
  centers: new Map<string, Vector3>()
});

export type Runtime = ReturnType<typeof runtime>;
