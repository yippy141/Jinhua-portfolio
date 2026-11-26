// Shared by the geographic camera, water optics, compositor and debug scrubber.
// All cue positions are fractions of the same click-to-arrival clock.
export type Vec2 = [number, number];
export type DiveTargetId = "huangpu" | "yangtze";
export const DIVE_TARGETS: Record<DiveTargetId, { center: Vec2; label: string }> = {
  huangpu: { center: [121.4933, 31.2452], label: "Huangpu River" },
  yangtze: { center: [121.78, 31.45], label: "Yangtze Estuary" },
};
export const DEFAULT_DIVE_TARGET: DiveTargetId = "huangpu";

export const CUES = {
  atmosphere: 0.34,
  approach: 0.59,
  contactStart: 0.70,
  crossing: 0.745,
  covered: 0.79,
  reveal: 0.825,
  end: 1,
} as const;

export interface IntroConfig {
  timing: { totalMs: number; tileGraceMs: number; skipFadeMs: number };
  surface: {
    center: Vec2; zoom: number; pitch: number; bearing: number;
    autoRotateDegPerSec: number; minZoom: number; maxZoom: number;
  };
  atmosphere: {
    spaceColor: string; highColor: string; horizonColor: string;
    horizonBlend: number; starIntensity: number;
  };
  flight: { target: Vec2; zoom: number; pitch: number; bearing: number; alignedAt: number };
  water: {
    shallow: string; deep: string; light: string; refraction: number;
    bubbleCount: number; bubbleSize: number; pixelRatioCap: number; captureWidth: number;
  };
}

export function resolveConfig(isMobile: boolean, target = DEFAULT_DIVE_TARGET): IntroConfig {
  return {
    timing: { totalMs: isMobile ? 3450 : 3800, tileGraceMs: 650, skipFadeMs: 220 },
    surface: {
      center: [121.4737, 31.2304], zoom: isMobile ? 3.2 : 3, pitch: 0, bearing: 0,
      autoRotateDegPerSec: isMobile ? 1.2 : 1.6, minZoom: 2.2, maxZoom: 17,
    },
    atmosphere: {
      spaceColor: "#0a1a3a", highColor: "#5fd2e6", horizonColor: "#f4c89a",
      horizonBlend: 0.04, starIntensity: 0.12,
    },
    flight: {
      target: DIVE_TARGETS[target].center, zoom: isMobile ? 15.5 : 16,
      pitch: isMobile ? 40 : 48, bearing: isMobile ? 24 : 30, alignedAt: 0.38,
    },
    water: {
      shallow: "#356b66", deep: "#07100f", light: "#9db0a8", refraction: 0.012,
      bubbleCount: isMobile ? 58 : 108, bubbleSize: isMobile ? 7 : 9,
      pixelRatioCap: isMobile ? 1 : 1.25, captureWidth: isMobile ? 440 : 760,
    },
  };
}
