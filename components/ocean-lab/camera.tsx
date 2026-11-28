import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Camera, MathUtils, Vector3 } from "three";
import { bounds, dive, maxStep, type OceanOptions, type Phase, type Point } from "./config";
import { sampleDive, type Runtime } from "./dynamics";
import { bedHeight, surfaceHeight } from "./water-math";

type Props = {
  world: Runtime;
  options: OceanOptions;
  host: HTMLElement;
  obstacles: Point[];
  onPhase: (p: Phase) => void;
};

export function CameraRig({
  world,
  host,
  options,
  obstacles,
  onPhase
}: Props) {
  const camera = useThree(s => s.camera);
  const rig = useMemo(() => makeRig(obstacles), [obstacles]);
  useEffect(() => {
    const keys = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "KeyW", "KeyA", "KeyS", "KeyD", "KeyR"]);
    const clear = () => {
      rig.keys.clear();
      rig.drag = -1;
      rig.wheel = 0;
    };
    function key(e: KeyboardEvent) {
      if (e.target !== host || !keys.has(e.code) || e.metaKey || e.ctrlKey || e.altKey || world.phase !== "explore") return;
      e.preventDefault();
      if (e.type === "keyup") {
        rig.keys.delete(e.code);
      } else if (e.code === "KeyR") {
        world.command = "reset";
      } else {
        rig.keys.add(e.code);
      }
    }
    function down(e: PointerEvent) {
      if (world.phase !== "explore" || e.button !== 0 || !(e.target instanceof HTMLCanvasElement)) return;
      host.focus({
        preventScroll: true
      });
      host.setPointerCapture(e.pointerId);
      rig.drag = e.pointerId;
      rig.x = e.clientX;
      rig.y = e.clientY;
    }
    function move(e: PointerEvent) {
      if (world.phase !== "explore") return;
      if (rig.drag === e.pointerId) {
        rig.yaw -= (e.clientX - rig.x) * 0.004;
        rig.pitch = MathUtils.clamp(rig.pitch - (e.clientY - rig.y) * 0.003, -0.85, 1.06);
        rig.x = e.clientX;
        rig.y = e.clientY;
      } else if (e.pointerType === "mouse") {
        const r = host.getBoundingClientRect();
        rig.lookX = ((e.clientX - r.left) / r.width - 0.5) * -0.065;
        rig.lookY = ((e.clientY - r.top) / r.height - 0.5) * -0.04;
      }
    }
    function end(e: PointerEvent) {
      if (rig.drag === e.pointerId) rig.drag = -1;
    }
    function wheel(e: WheelEvent) {
      if (world.phase !== "explore" || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const units = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? host.clientHeight : 1;
      rig.wheel = MathUtils.clamp(rig.wheel + e.deltaY * units * 0.032, -9, 9);
    }
    const leave = () => {
      rig.lookX = rig.lookY = 0;
    };
    host.addEventListener("keydown", key);
    host.addEventListener("keyup", key);
    host.addEventListener("pointerdown", down);
    host.addEventListener("pointermove", move);
    host.addEventListener("lostpointercapture", end);
    host.addEventListener("pointerleave", leave);
    host.addEventListener("wheel", wheel, {
      passive: false
    });
    host.addEventListener("blur", clear);
    window.addEventListener("blur", clear);
    document.addEventListener("visibilitychange", clear);
    return () => {
      host.removeEventListener("keydown", key);
      host.removeEventListener("keyup", key);
      host.removeEventListener("pointerdown", down);
      host.removeEventListener("pointermove", move);
      host.removeEventListener("lostpointercapture", end);
      host.removeEventListener("pointerleave", leave);
      host.removeEventListener("wheel", wheel);
      host.removeEventListener("blur", clear);
      window.removeEventListener("blur", clear);
      document.removeEventListener("visibilitychange", clear);
    };
  }, [host, rig, world]);
  useFrame((_, raw) => advanceCamera(camera, rig, world, options, raw, onPhase), -3);
  return null;
}

function makeRig(obstacles: Point[]) {
  return {
    keys: new Set<string>(),
    drag: -1,
    x: 0,
    y: 0,
    lookX: 0,
    lookY: 0,
    yaw: 0,
    pitch: dive.arrivalPitch,
    wheel: 0,
    base: new Vector3(...dive.end),
    forward: new Vector3(),
    right: new Vector3(),
    target: new Vector3(),
    last: new Vector3(),
    anchors: obstacles.map(p => new Vector3(...p)),
    ready: false
  };
}

function advanceCamera(camera: Camera, rig: ReturnType<typeof makeRig>, world: Runtime, options: OceanOptions, raw: number, onPhase: Props["onPhase"]) {
  const dt = Math.min(raw, maxStep);
  if (!options.paused) world.time += dt;
  const cmd = world.command;
  world.command = null;
  function phase(p: Phase) {
    world.phase = p;
    onPhase(p);
  }
  if (cmd === "dive" || cmd === "underwater" || cmd === "reset" || !rig.ready) {
    const direct = cmd === "underwater" || cmd === "reset";
    world.diveTime = direct ? dive.seconds : 0;
    world.splashTime = -10;
    rig.base.set(...(direct ? dive.end : dive.start));
    rig.yaw = rig.lookX = rig.lookY = rig.wheel = 0;
    rig.pitch = direct ? dive.arrivalPitch : dive.surfacePitch;
    world.velocity.set(0, 0, 0);
    rig.keys.clear();
    camera.position.copy(rig.base);
    camera.rotation.set(rig.pitch, 0, 0, "YXZ");
    phase(direct ? "explore" : cmd === "dive" ? "dive" : "surface");
    rig.ready = true;
  }
  if (world.phase === "dive") {
    // Choreography uses visible elapsed time. Only the force integrator caps its step.
    rig.last.copy(camera.position);
    world.diveTime = Math.min(dive.seconds, world.diveTime + raw);
    rig.pitch = sampleDive(world.diveTime, rig.base);
    camera.position.copy(rig.base);
    camera.rotation.x = rig.pitch;
    if (!options.paused) world.waveTime += dt;
    if (world.splashTime < 0 && camera.position.y <= surfaceHeight(camera.position.x, camera.position.z, world.waveTime, options.swell)) {
      world.contact.copy(camera.position);
      world.splashTime = world.diveTime;
    }
    world.velocity.subVectors(camera.position, rig.last).multiplyScalar(1 / Math.max(raw, 0.001));
    if (world.diveTime >= dive.seconds) {
      world.velocity.set(...dive.arrivalVelocity);
      phase("explore");
    }
  } else if (world.phase === "explore") {
    if (!options.paused) {
      world.waveTime += dt;
      world.diveTime += dt;
    }
    if (cmd === "forward" || cmd === "back") rig.wheel = cmd === "forward" ? 7 : -7;
    const k = rig.keys;
    rig.yaw += (Number(k.has("ArrowLeft")) - Number(k.has("ArrowRight"))) * dt;
    const ahead = Number(k.has("KeyW") || k.has("ArrowUp")) - Number(k.has("KeyS") || k.has("ArrowDown"));
    const side = Number(k.has("KeyD")) - Number(k.has("KeyA"));
    camera.rotation.y = MathUtils.damp(camera.rotation.y, rig.yaw + rig.lookX, 8, dt);
    camera.rotation.x = MathUtils.damp(camera.rotation.x, rig.pitch + rig.lookY, 8, dt);
    camera.getWorldDirection(rig.forward);
    rig.right.setFromMatrixColumn(camera.matrixWorld, 0);
    rig.target.copy(rig.forward).multiplyScalar(ahead * 3.7 + rig.wheel).addScaledVector(rig.right, side * 3.7);
    world.velocity.lerp(rig.target, 1 - Math.exp(-4.8 * dt));
    rig.wheel *= Math.exp(-2.5 * dt);
    rig.base.addScaledVector(world.velocity, dt);
    // Keep the eye outside each entity's tether even if a focused link is held still.
    for (const anchor of rig.anchors) {
      rig.target.subVectors(rig.base, anchor);
      if (rig.target.lengthSq() < 3.24) {
        if (rig.target.lengthSq() < 0.0001) rig.target.set(0, 0, 1);
        rig.base.copy(anchor).addScaledVector(rig.target.normalize(), 1.8);
      }
    }
    rig.base.x = MathUtils.clamp(rig.base.x, -bounds.x, bounds.x);
    rig.base.y = MathUtils.clamp(rig.base.y, Math.max(bounds.bottom, bedHeight(rig.base.x, rig.base.z) + .8), bounds.top);
    rig.base.z = MathUtils.clamp(rig.base.z, bounds.front, bounds.back);
    camera.position.copy(rig.base);
    // Envelope starts at rest; no bob or pose jump at the handoff.
    const drift = Math.min(1, Math.max(0, world.diveTime - dive.seconds));
    camera.position.x += drift * 0.045 * Math.sin(world.time * 0.43);
    camera.position.y += drift * 0.028 * Math.sin(world.time * 0.61);
  } else if (!options.paused) world.waveTime += dt;
  camera.updateMatrixWorld();
}
