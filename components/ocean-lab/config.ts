import type { ProjectSlug } from "@/data/projects";

export type Point = [number, number, number];

export type Treatment = "jelly" | "pearl";

export type Phase = "surface" | "dive" | "explore";

export type Command = "dive" | "underwater" | "reset" | "forward" | "back";

export type OceanProject = {
  slug: string;
  label: string;
  href: string;
};

export type Thought = {
  id: string;
  label: string;
};

export type OceanOptions = {
  paused: boolean;
  swell: number;
  clarity: number;
  treatment: Treatment;
};
export const defaults: OceanOptions = {
  paused: false,
  swell: 1,
  clarity: 1,
  treatment: "jelly"
};
export const dive = {
  seconds: 1.86,
  start: [0, 3.4, 12.4] as Point,
  end: [0, -4.8, 3.8] as Point,
  arrivalVelocity: [0, -0.22, -0.42] as Point,
  surfacePitch: -0.105,
  arrivalPitch: 0.045
};
export const bounds = {
  x: 16,
  bottom: -8.7,
  top: -1.35,
  back: 10,
  front: -29
};
export const maxStep = 1 / 24;

// Fixed slugs keep the composition intact when the editorial index is reordered.
export const anchors: Partial<Record<ProjectSlug, Point>> = {
  "ir-worldview-inventory": [-3.0, -4.65, -4.5],
  "psii": [0.45, -5.55, -14.7],
  "philippines-south-china-sea": [5.0, -3.0, -9.7],
  "personal-substack": [7.5, -6.4, -23]
};
export const thoughtAnchors: Record<string, Point> = {
  orca: [1.1, -3.35, -1.4],
  "megaptera-novaeangliae": [-5.3, -2.55, -13],
  verdun: [6.1, -6.8, -8.6],
  "blue-whale": [-0.9, -7.35, -11],
  clinamen: [-6, -4, -22],
  humpback: [-8.3, -3.5, 2],
  "orcinus-orca": [3.8, -6.3, -22]
};
export const thoughtZh: Record<string, string> = {
  orca: "虎鲸",
  verdun: "凡尔登",
  "blue-whale": "蓝鲸",
  humpback: "座头鲸"
};

export function seeded(seed: number) {
  return () => {
    seed = Math.imul(1664525, seed) + 1013904223 >>> 0;
    return seed / 4294967296;
  };
}
