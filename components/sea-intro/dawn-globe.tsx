"use client";

import { useEffect, useRef } from "react";

import "mapbox-gl/dist/mapbox-gl.css";

import { MAPBOX_TOKEN } from "./mapbox-config";
import { sampleCamera, type CameraSample } from "./dive-clock";
import type { DiveClock } from "./dive-clock";
import { CUES, type IntroConfig } from "./sea-intro-config";

type MapboxModule = typeof import("mapbox-gl");
type MapboxMap = import("mapbox-gl").Map;

export type AutoSpinPauseReason =
  | "none"
  | "user-drag"
  | "beacon"
  | "pinned"
  | "diving"
  | "reduced-motion"
  | "document-hidden";

// Live Mapbox camera state, shared by ref for the debug panel and beacons.
export interface MapState {
  zoom: number;
  pitch: number;
  bearing: number;
  lng: number;
  lat: number;
  ready: boolean;
  hasImagery: boolean;
  autoSpin: boolean; // true while the idle auto-spin is actually turning
  autoSpinPauseReason: AutoSpinPauseReason;
  lastInteractionAt: number;
}

// Idle delay before auto-spin resumes after any interaction.
const RESUME_AFTER_MS = 3000;

// Stratospheric Dawn surface. Pure Mapbox satellite imagery (satellite-v9: no
// roads, boundaries, labels, POIs or transit) under a luminous cobalt-to-cyan
// atmosphere. During the dive the camera is driven frame-by-frame from the
// shared clock, starting at the view the visitor last explored.

type DawnGlobeProps = {
  clockRef: React.RefObject<DiveClock>;
  departureRef: React.RefObject<CameraSample | null>;
  phase: "surface" | "diving";
  reducedMotion: boolean;
  isMobile: boolean;
  config: IntroConfig;
  // Hands the live map instance to the orchestrator (for beacons). null on teardown.
  onMap?: (map: MapboxMap | null) => void;
  // Updated every frame with the current camera state (debug readout).
  mapStateRef?: React.RefObject<MapState>;
  // When true, idle globe rotation is hard-paused (a beacon caption is pinned).
  rotationPausedRef?: React.RefObject<boolean>;
  // Timestamp (performance.now) of the last user interaction, shared with the
  // beacons. Auto-spin resumes ~3s after the most recent interaction.
  lastInteractionRef?: React.RefObject<number>;
  autoSpinPauseReasonRef?: React.RefObject<AutoSpinPauseReason>;
};

export function DawnGlobe({
  clockRef,
  departureRef,
  phase,
  reducedMotion,
  isMobile,
  config,
  onMap,
  mapStateRef,
  rotationPausedRef,
  lastInteractionRef,
  autoSpinPauseReasonRef,
}: DawnGlobeProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const reducedRef = useRef(reducedMotion);
  useEffect(() => { reducedRef.current = reducedMotion; }, [reducedMotion]);
  const flightRef = useRef(config.flight);
  useEffect(() => { flightRef.current = config.flight; }, [config.flight]);
  const phaseRef = useRef(phase);
  const onMapRef = useRef(onMap);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  useEffect(() => {
    onMapRef.current = onMap;
  }, [onMap]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let map: MapboxMap | null = null;
    let raf = 0;
    let lastTs = 0;
    let wasDiving = false;
    let previousProgress = -1;
    // Stable shared-state object (its identity never changes), captured so the
    // cleanup does not read a ref during teardown.
    const mapStateObj = mapStateRef?.current ?? null;
    // Shared interaction clock: any drag/rotate/pitch/wheel, or a beacon
    // interaction, stamps this; auto-spin resumes RESUME_AFTER_MS later.
    const interactionRef = lastInteractionRef ?? { current: -Infinity };
    const pauseReasonRef = autoSpinPauseReasonRef ?? { current: "none" as AutoSpinPauseReason };
    const markInteraction = (reason: AutoSpinPauseReason) => {
      interactionRef.current = performance.now();
      pauseReasonRef.current = reason;
    };
    const markMapInteraction = (event?: unknown) => {
      const originalEvent = (event as { originalEvent?: unknown } | undefined)?.originalEvent;
      if (event && !originalEvent) return;
      markInteraction("user-drag");
    };
    let mapCanvas: HTMLCanvasElement | null = null;
    let gestureActive = false;
    const setCursor = (cursor: "grab" | "grabbing") => {
      if (mapCanvas) mapCanvas.style.cursor = cursor;
    };
    const onGestureStart = (event?: unknown) => {
      gestureActive = true;
      markMapInteraction(event);
      setCursor("grabbing");
    };
    const onGestureEnd = (event?: unknown) => {
      gestureActive = false;
      markMapInteraction(event);
      setCursor("grab");
    };
    const onCanvasPointerDown = () => {
      gestureActive = true;
      markInteraction("user-drag");
      setCursor("grabbing");
    };
    const onCanvasPointerUp = () => {
      gestureActive = false;
      markInteraction("user-drag");
      setCursor("grab");
    };

    import("mapbox-gl").then((mod: MapboxModule) => {
      if (cancelled || !containerRef.current) return;
      const mapboxgl = mod.default;
      mapboxgl.accessToken = MAPBOX_TOKEN;

      try {
        map = new mapboxgl.Map({
          container: containerRef.current,
          style: "mapbox://styles/mapbox/satellite-v9",
          center: config.surface.center,
          zoom: config.surface.zoom,
          pitch: config.surface.pitch,
          bearing: config.surface.bearing,
          minZoom: config.surface.minZoom,
          maxZoom: config.surface.maxZoom,
          projection: "globe",
          attributionControl: false,
          interactive: true,
          cooperativeGestures: false,
          doubleClickZoom: false,
          boxZoom: false,
          // Idle interaction is drag-rotate only; the visitor cannot zoom the
          // surface (the dive drives zoom via jumpTo, which needs the high maxZoom).
          scrollZoom: false,
          dragPan: true,
          dragRotate: false,
          pitchWithRotate: false,
          touchZoomRotate: !isMobile,
          touchPitch: false,
          keyboard: false,
        });
        map.addControl(new mapboxgl.AttributionControl({ compact: true }));
      } catch {
        return;
      }

      map.on("sourcedata", (event) => {
        if (mapStateObj && event.source?.type === "raster" && event.tile?.state === "loaded") {
          mapStateObj.hasImagery = true;
        }
      });

      map.on("style.load", () => {
        if (!map) return;
        try {
          map.setFog({
            color: config.atmosphere.horizonColor,
            "high-color": config.atmosphere.highColor,
            "space-color": config.atmosphere.spaceColor,
            "horizon-blend": config.atmosphere.horizonBlend,
            "star-intensity": config.atmosphere.starIntensity,
          });
        } catch {
          // Older fog API: ignore.
        }
      });

      map.on("load", () => {
        if (mapStateObj) mapStateObj.ready = true;
        onMapRef.current?.(map);
        if (map && mapStateObj?.hasImagery && !reducedMotion) {
          // Warm one shoreline view while the visitor explores. Mapbox keeps
          // visible parent tiles until higher resolution imagery arrives.
          const cam = sampleCamera(config.surface, config.flight, CUES.approach);
          map.jumpTo({ ...cam, preloadOnly: true });
        }
      });

      // Quiet Earth-style drag: grab / grabbing cursor, and every user gesture
      // (drag, rotate, pitch, wheel, pointer-down) stamps the interaction clock
      // so auto-spin only resumes after a few seconds of stillness. Our own
      // auto-spin setCenter fires "move" (not "drag"/"rotate"/"pitch"), so it
      // never counts as interaction.
      mapCanvas = map.getCanvas();
      mapCanvas.style.cursor = "grab";
      map.on("dragstart", onGestureStart);
      map.on("rotatestart", onGestureStart);
      map.on("pitchstart", onGestureStart);
      map.on("movestart", markMapInteraction);
      map.on("dragend", onGestureEnd);
      map.on("rotateend", onGestureEnd);
      map.on("pitchend", onGestureEnd);
      map.on("drag", markMapInteraction);
      map.on("rotate", markMapInteraction);
      map.on("pitch", markMapInteraction);
      map.on("mousedown", markMapInteraction);
      map.on("touchstart", markMapInteraction);
      map.on("wheel", markMapInteraction);
      mapCanvas.addEventListener("pointerdown", onCanvasPointerDown);
      window.addEventListener("pointerup", onCanvasPointerUp);
      window.addEventListener("pointercancel", onCanvasPointerUp);

      const frame = (ts: number) => {
        if (!map || cancelled) return;
        if (lastTs === 0) lastTs = ts;
        const dt = (ts - lastTs) / 1000;
        lastTs = ts;
        const clock = clockRef.current;
        const progress = clock ? clock.progress : 0;

        if (phaseRef.current === "diving") {
          wasDiving = true;
          if (!departureRef.current) {
            map.stop();
            departureRef.current = {
              center: map.getCenter().toArray(),
              zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing(),
            };
          }
          if (clock.geographic && progress !== previousProgress) {
            map.jumpTo(sampleCamera(departureRef.current, flightRef.current, progress));
            previousProgress = progress;
          }
          pauseReasonRef.current = "diving";
          if (mapStateObj) {
            mapStateObj.autoSpin = false;
            mapStateObj.autoSpinPauseReason = "diving";
          }
        } else {
          if (wasDiving && departureRef.current) map.jumpTo(departureRef.current);
          wasDiving = false;
          previousProgress = -1;
          const pinned = rotationPausedRef?.current ?? false;
          const idle = performance.now() - interactionRef.current > RESUME_AFTER_MS;
          let pauseReason: AutoSpinPauseReason = "none";
          if (reducedRef.current) pauseReason = "reduced-motion";
          else if (pinned) pauseReason = "pinned";
          else if (document.hidden) pauseReason = "document-hidden";
          else if (gestureActive) pauseReason = "user-drag";
          else if (!idle) {
            pauseReason =
              pauseReasonRef.current === "none" ? "user-drag" : pauseReasonRef.current;
          }
          const spinning = pauseReason === "none";
          if (spinning) {
            pauseReasonRef.current = "none";
            const c = map.getCenter();
            c.lng =
              ((c.lng + config.surface.autoRotateDegPerSec * dt + 180) % 360) - 180;
            map.setCenter(c);
          }
          if (mapStateObj) {
            mapStateObj.autoSpin = spinning;
            mapStateObj.autoSpinPauseReason = pauseReason;
          }
        }

        if (mapStateObj) {
          const c = map.getCenter();
          mapStateObj.zoom = map.getZoom();
          mapStateObj.pitch = map.getPitch();
          mapStateObj.bearing = map.getBearing();
          mapStateObj.lng = c.lng;
          mapStateObj.lat = c.lat;
          mapStateObj.lastInteractionAt = interactionRef.current;
        }
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    }).catch(() => { /* The static homepage remains available via Skip. */ });

    return () => {
      cancelled = true;
      if (raf) cancelAnimationFrame(raf);
      onMapRef.current?.(null);
      if (mapStateObj) {
        mapStateObj.ready = false;
        mapStateObj.hasImagery = false;
      }
      if (mapCanvas) mapCanvas.removeEventListener("pointerdown", onCanvasPointerDown);
      window.removeEventListener("pointerup", onCanvasPointerUp);
      window.removeEventListener("pointercancel", onCanvasPointerUp);
      if (map) map.remove();
    };
    // Initialise once; live values are read through refs / config is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      inert={phase === "diving"}
      className="absolute inset-0 h-full w-full"
    />
  );
}
