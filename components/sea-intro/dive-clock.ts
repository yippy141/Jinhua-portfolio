import { CUES, type IntroConfig, type Vec2 } from "./sea-intro-config";

export interface DiveClock {
  progress: number;
  elapsedMs: number;
  durationMs: number;
  paused: boolean;
  geographic: boolean;
}

export function createDiveClock(durationMs: number): DiveClock {
  return { progress: 0, elapsedMs: 0, durationMs, paused: false, geographic: true };
}

function fraction(from: number, to: number, value: number) {
  return Math.min(1, Math.max(0, (value - from) / (to - from)));
}

function smooth(from: number, to: number, value: number) {
  const t = fraction(from, to, value);
  return t * t * (3 - 2 * t);
}

export function sampleWater(p: number) {
  const submerged = fraction(CUES.crossing, CUES.end, p);
  // Integrate a quadratically decaying velocity. The camera travels furthest
  // just after impact. Pausing or seeking gives the exact same frame.
  return {
    approach: smooth(CUES.approach, CUES.crossing, p),
    contact: fraction(CUES.contactStart, CUES.covered, p),
    cover: smooth(CUES.contactStart, CUES.covered, p),
    distance: 1 - (1 - submerged) ** 3,
    velocity: (1 - submerged) ** 2,
    reveal: smooth(CUES.reveal, CUES.end, p),
  };
}

export type WaterSample = ReturnType<typeof sampleWater>;
export interface CameraSample { center: Vec2; zoom: number; pitch: number; bearing: number }

function shortestAngle(from: number, to: number) {
  return ((to - from + 540) % 360 + 360) % 360 - 180;
}

export function sampleCamera(start: CameraSample, flight: IntroConfig["flight"], p: number): CameraSample {
  const t = fraction(0, CUES.covered, p);
  const travel = t * t * (1.5 - 0.5 * t);
  const align = smooth(0, flight.alignedAt, p);
  return {
    center: [
      start.center[0] + shortestAngle(start.center[0], flight.target[0]) * align,
      start.center[1] + (flight.target[1] - start.center[1]) * align,
    ],
    zoom: start.zoom + (flight.zoom - start.zoom) * travel,
    pitch: start.pitch + (flight.pitch - start.pitch) * smooth(0, CUES.crossing, p),
    bearing: start.bearing + shortestAngle(start.bearing, flight.bearing) * align,
  };
}
