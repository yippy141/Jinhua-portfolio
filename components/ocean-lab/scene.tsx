"use client";

import { useEffect, useMemo, useState, type RefObject } from "react";
import { Canvas, useFrame, useThree, type RootState } from "@react-three/fiber";
import { PerspectiveCamera } from "@react-three/drei/core/PerspectiveCamera";
import { anchors, dive, type OceanOptions, type OceanProject, type Phase, type Thought } from "./config";
import { CameraRig } from "./camera";
import { WaterColumn } from "./environment";
import { Habitat } from "./habitat";
import { Organisms } from "./organisms";
import { Plankton } from "./plankton";
import { Projections } from "./projections";
import type { Runtime } from "./dynamics";

export type SceneProps = {
  host: HTMLElement;
  world: Runtime;
  projects: OceanProject[];
  thoughts: Thought[];
  options: OceanOptions;
  onPhase: (p: Phase) => void;
  onFail: () => void;
  stats: RefObject<HTMLOutputElement | null>;
  debug: boolean;
};

function Instrumentation({
  stats,
  debug,
  compact,
  onFail
}: {
  stats: SceneProps["stats"];
  debug: boolean;
  compact: boolean;
  onFail: () => void;
}) {
  const gl = useThree(s => s.gl),
    setDpr = useThree(s => s.setDpr);
  const meter = useMemo(() => ({
    elapsed: 0,
    frames: [] as number[],
    cooldown: 0
  }), []);
  useEffect(() => {
    const lost = (e: Event) => {
      e.preventDefault();
      onFail();
    };
    const clear = () => {
      meter.frames.length = 0;
      meter.elapsed = 0;
    };
    gl.domElement.addEventListener("webglcontextlost", lost);
    document.addEventListener("visibilitychange", clear);
    return () => {
      gl.domElement.removeEventListener("webglcontextlost", lost);
      document.removeEventListener("visibilitychange", clear);
    };
  }, [gl, onFail, meter]);
  useFrame((_, dt) => sampleFrame(dt, meter, gl, setDpr, compact, debug ? stats.current : null));
  return null;
}

export default function OceanScene(props: SceneProps) {
  const {
    world,
    options,
    projects,
    thoughts,
    host
  } = props;
  const [visible, setVisible] = useState(() => !document.hidden);
  const [onScreen, setOnScreen] = useState(true);
  const [compact, setCompact] = useState(() => host.clientWidth < 640);
  const obstacles = useMemo(() => projects.map(p => anchors[p.slug as keyof typeof anchors]!), [projects]);
  useEffect(() => {
    const vis = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", vis);
    const creationFailed = props.onFail;
    host.addEventListener("webglcontextcreationerror", creationFailed, true);
    const intersection = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting));
    intersection.observe(host);
    const obs = new ResizeObserver(() => setCompact(host.clientWidth < 640));
    obs.observe(host);
    return () => {
      obs.disconnect();
      intersection.disconnect();
      host.removeEventListener("webglcontextcreationerror", creationFailed, true);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [host, props.onFail]);
  return <Canvas
    frameloop={visible && onScreen ? "always" : "never"}
    dpr={[.75, compact ? 1.25 : 1.65]}
    gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
  >
    <PerspectiveCamera
      makeDefault
      fov={compact ? 88 : 57}
      near={.045}
      far={460}
      position={dive.start}
      rotation={[dive.surfacePitch, 0, 0]}
    />
    <CameraRig
      host={host}
      world={world}
      options={options}
      obstacles={obstacles}
      onPhase={props.onPhase}
    />
    <WaterColumn world={world} options={options} compact={compact} />
    <Habitat world={world} options={options} compact={compact} />
    <Organisms projects={projects} options={options} world={world} />
    <Plankton world={world} options={options} compact={compact} />
    <Projections host={host} projects={projects} thoughts={thoughts} options={options} world={world} />
    <Instrumentation stats={props.stats} debug={props.debug} compact={compact} onFail={props.onFail} />
  </Canvas>;
}

function sampleFrame(dt: number, meter: {
  elapsed: number;
  frames: number[];
  cooldown: number;
}, gl: RootState["gl"], setDpr: RootState["setDpr"], compact: boolean, output: HTMLOutputElement | null) {
  if (dt <= 0) return;
  meter.frames.push(dt * 1000);
  meter.elapsed += dt;
  if (meter.elapsed < 1.5 || meter.frames.length < 8) return;
  meter.frames.sort((a, b) => a - b);
  const quantile = (q: number) => meter.frames[Math.min(meter.frames.length - 1, Math.floor(q * meter.frames.length))];
  const dpr = gl.getPixelRatio();
  if (output) {
    output.textContent = `p50 ${quantile(.5).toFixed(1)} · p95 ${quantile(.95).toFixed(1)} · max ${quantile(1).toFixed(1)} ms\n${gl.info.render.calls} draw · ${gl.info.render.triangles.toLocaleString()} △ · DPR ${dpr.toFixed(2)}`;
  }
  meter.cooldown += meter.elapsed;
  if (meter.cooldown > 4.5) {
    const max = Math.min(window.devicePixelRatio, compact ? 1.25 : 1.65);
    if (quantile(.5) > 24 && dpr > .75) {
      setDpr(Math.max(.75, dpr - .25));
      meter.cooldown = 0;
    } else if (quantile(.95) < 18 && dpr < max) {
      setDpr(Math.min(max, dpr + .125));
      meter.cooldown = 0;
    }
  }
  meter.elapsed = 0;
  meter.frames.length = 0;
}
