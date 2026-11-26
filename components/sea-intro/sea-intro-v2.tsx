"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  getLocalizedLifeAnchors,
  getLocalizedVisitedPlaces,
} from "@/data/i18n";
import type { Locale } from "@/i18n/routing";
import { DawnGlobe } from "./dawn-globe";
import type { AutoSpinPauseReason, MapState } from "./dawn-globe";
import { DiveTransitionScene, type DrawDiveFrame } from "./dive-transition-scene";
import { HomeScene } from "./home-scene";
import { IntroDebugPanel } from "./intro-debug-panel";
import { LifeAnchors } from "./life-anchors";
import type { BeaconState } from "./life-anchors";
import { SurfaceMenu } from "./surface-menu";
import { VisitedCityDots } from "./visited-city-dots";
import { createDiveClock } from "./dive-clock";
import type { CameraSample, DiveClock } from "./dive-clock";
import {
  CUES,
  DEFAULT_DIVE_TARGET,
  resolveConfig,
  type DiveTargetId,
} from "./sea-intro-config";
import { useSeaIntroState } from "./use-sea-intro-state";

type MapboxMap = import("mapbox-gl").Map;

function isDiveTargetId(v: string | null): v is DiveTargetId {
  return v === "huangpu" || v === "yangtze";
}

// V2 orchestrator. One shared clock drives Mapbox (DawnGlobe) and the spatial
// Three.js transition (DiveTransitionScene) as a single continuous journey:
// Stratospheric Dawn surface -> orbital-to-oblique descent -> water crossing ->
// underwater convergence onto the existing depths. The map persists beneath the
// transition until the water plane has fully occluded it, then is removed.

type Arrival = "none" | "dive" | "reduced";
type MarkerPauseSource = "life-anchor" | "visited";

const EASE = "cubic-bezier(0.22,1,0.36,1)";

export function SeaIntroV2() {
  const locale = useLocale() as Locale;
  const surfaceText = useTranslations("sea.surface");
  const ariaText = useTranslations("sea.aria");
  const intro = useSeaIntroState();
  const { state, resolved, reducedMotion, introCapable, finishDive } = intro;

  // ── environment ──
  const [isMobile, setIsMobile] = useState(false);
  const [debug, setDebug] = useState(false);
  const [diveTarget, setDiveTargetState] = useState<DiveTargetId>(DEFAULT_DIVE_TARGET);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    const paramId = window.setTimeout(() => {
      try {
        const params = new URLSearchParams(window.location.search);
        setDebug(params.get("introDebug") === "1");
        const t = params.get("diveTarget");
        if (isDiveTargetId(t)) setDiveTargetState(t);
      } catch {
        // ignore
      }
    }, 0);
    return () => {
      window.clearTimeout(paramId);
      mq.removeEventListener("change", update);
    };
  }, []);

  const surfaceConfig = useMemo(
    () => resolveConfig(isMobile, diveTarget),
    [isMobile, diveTarget],
  );
  const [flightConfig, setFlightConfig] = useState(surfaceConfig);
  const config = state === "diving" ? flightConfig : surfaceConfig;
  const localizedLifeAnchors = useMemo(
    () => getLocalizedLifeAnchors(locale),
    [locale],
  );
  const localizedVisitedPlaces = useMemo(
    () => getLocalizedVisitedPlaces(locale),
    [locale],
  );

  // Live map handle + camera state (debug + beacons), and rotation pause flag.
  const mapRef = useRef<MapboxMap | null>(null);
  const mapStateRef = useRef<MapState>({
    zoom: 0,
    pitch: 0,
    bearing: 0,
    lng: 0,
    lat: 0,
    ready: false,
    hasImagery: false,
    autoSpin: false,
    autoSpinPauseReason: "none",
    lastInteractionAt: -Infinity,
  });
  const rotationPausedRef = useRef(false);
  const markerPinnedRef = useRef<Record<MarkerPauseSource, boolean>>({
    "life-anchor": false,
    visited: false,
  });
  const lastInteractionRef = useRef(-Infinity);
  const autoSpinPauseReasonRef = useRef<AutoSpinPauseReason>("none");
  const beaconStateRef = useRef<BeaconState>({ activeId: null, pinnedId: null });
  const diveStartRef = useRef(0);
  const mapRemovedAtRef = useRef<number | null>(null);

  // ── shared clock ──
  const clockRef = useRef<DiveClock>(createDiveClock(config.timing.totalMs));
  useEffect(() => {
    clockRef.current.durationMs = config.timing.totalMs;
  }, [config.timing.totalMs]);

  const departureRef = useRef<CameraSample | null>(null);
  const skipRef = useRef<HTMLButtonElement>(null);
  const drawRef = useRef<DrawDiveFrame | null>(null);
  const [mapOccluded, setMapOccluded] = useState(false);
  const [paused, setPaused] = useState(false);
  const mapOccludedRef = useRef(false);
  const arrivalRef = useRef<Arrival>("none");
  const [arrival, setArrival] = useState<Arrival>("none");

  const setMarkerPinned = useCallback((source: MarkerPauseSource, pinned: boolean) => {
    markerPinnedRef.current[source] = pinned;
    rotationPausedRef.current =
      markerPinnedRef.current["life-anchor"] || markerPinnedRef.current.visited;
  }, []);
  const setLifeAnchorPinned = useCallback(
    (pinned: boolean) => setMarkerPinned("life-anchor", pinned),
    [setMarkerPinned],
  );
  const setVisitedPinned = useCallback(
    (pinned: boolean) => setMarkerPinned("visited", pinned),
    [setMarkerPinned],
  );

  // Master loop runs only while diving. Advances the clock, derives flags, and
  // resolves to the depths when the dive completes (never auto-finishes in debug).
  useEffect(() => {
    if (state !== "diving") return;
    if (reducedMotion) {
      finishDive();
      return;
    }
    const clock = clockRef.current;
    let raf = 0;
    let last = performance.now();
    let waitMs = 0;
    if (!debug) skipRef.current?.focus({ preventScroll: true });
    const resume = () => { last = performance.now(); };
    const step = (now: number) => {
      const dt = Math.max(0, now - last);
      last = now;
      if (!document.hidden && !clock.paused) {
        // Allow a cold globe a short grace period. If satellite tiles never
        // arrive, enter the water from the last surface view without flying
        // over empty tiles. Skip stays available during the wait.
        if (clock.elapsedMs === 0 && !mapStateRef.current.hasImagery && !debug) {
          waitMs += dt;
          if (waitMs < config.timing.tileGraceMs) {
            raf = requestAnimationFrame(step);
            return;
          }
          if (!mapRef.current) {
            finishDive();
            return;
          }
          clock.geographic = false;
          clock.elapsedMs = CUES.approach * clock.durationMs;
        }
        clock.elapsedMs = Math.min(clock.elapsedMs + dt, clock.durationMs);
        clock.progress = clock.elapsedMs / clock.durationMs;
      }
      // Paint the guaranteed opaque backing before scheduling map disposal.
      drawRef.current?.(clock.progress);
      const occluded = clock.progress >= CUES.covered;
      if (mapOccludedRef.current !== occluded) {
        mapOccludedRef.current = occluded;
        setMapOccluded(occluded);
      }
      if (clock.progress >= 1 && !clock.paused && !debug) {
        finishDive();
        return;
      }
      raf = requestAnimationFrame(step);
    };
    document.addEventListener("visibilitychange", resume);
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [state, config.timing.tileGraceMs, debug, reducedMotion, finishDive]);

  // Move focus into the depths hero after a real transition.
  useEffect(() => {
    if (state === "depths" && arrivalRef.current !== "none") {
      document.getElementById("sea-depths-hero")?.focus({ preventScroll: true });
    }
  }, [state]);

  const resetClock = () => {
    const c = clockRef.current;
    c.progress = 0;
    c.elapsedMs = 0;
    c.paused = false;
    setPaused(false);
    mapOccludedRef.current = false;
    c.geographic = true;
    setMapOccluded(false);
    mapRemovedAtRef.current = null;
  };

  const setDiveTarget = (id: DiveTargetId) => {
    try {
      const u = new URL(window.location.href);
      u.searchParams.set("diveTarget", id);
      window.history.replaceState({}, "", u);
    } catch {
      // ignore
    }
    setDiveTargetState(id);
    arrivalRef.current = "none";
    setArrival("none");
    resetClock();
    intro.force("surface");
  };

  // ── user actions ──
  const handleDive = () => {
    departureRef.current = null;
    setFlightConfig(surfaceConfig);
    if (reducedMotion) {
      arrivalRef.current = "reduced";
      setArrival("reduced");
      intro.skip(); // instant cut + crossfade, marks the session
      return;
    }
    arrivalRef.current = "dive";
    setArrival("dive");
    resetClock();
    diveStartRef.current = performance.now();
    intro.dive();
  };

  const handleSurfaceSkip = () => {
    arrivalRef.current = "reduced"; // quick crossfade
    setArrival("reduced");
    intro.skip();
  };

  const handleDivingSkip = () => {
    arrivalRef.current = "dive";
    intro.finishDive();
  };

  const handleReplay = () => {
    arrivalRef.current = "none";
    setArrival("none");
    resetClock();
    intro.replay();
  };

  // ── debug controls ──
  const debugSeek = (progress: number) => {
    const c = clockRef.current;
    c.progress = Math.min(Math.max(progress, 0), 1);
    c.elapsedMs = c.progress * c.durationMs;
    c.paused = true;
    setPaused(true);
    const occluded = c.progress >= CUES.covered;
    drawRef.current?.(c.progress);
    mapOccludedRef.current = occluded;
    setMapOccluded(occluded);
    arrivalRef.current = "dive";
    setArrival("dive");
    if (state !== "diving") {
      departureRef.current = null;
      diveStartRef.current = performance.now();
      setFlightConfig(surfaceConfig);
      intro.force("diving");
    }
  };
  const debugSurface = () => {
    arrivalRef.current = "none";
    setArrival("none");
    resetClock();
    intro.force("surface");
  };
  const debugDepths = () => {
    arrivalRef.current = "dive";
    setArrival("dive");
    intro.force("depths", { complete: true });
  };
  const debugTogglePause = () => {
    const c = clockRef.current;
    c.paused = !c.paused;
    setPaused(c.paused);
  };

  const showSurfaceOrDive = state === "surface" || state === "diving";
  const showDiveTransition = state === "diving";
  const showDepthsLayer = state === "depths" || state === "diving";
  const startDepthsParticles = introCapable && (state === "depths" || mapOccluded);

  const debugPanel = debug ? (
    <IntroDebugPanel
      clockRef={clockRef}
      mapStateRef={mapStateRef}
      mapRemovedAtRef={mapRemovedAtRef}
      beaconStateRef={beaconStateRef}
      paused={paused}
      diveTarget={diveTarget}
      introState={state}
      mapMounted={showSurfaceOrDive && !mapOccluded}
      diveTransitionMounted={showDiveTransition}
      particleFieldMounted={startDepthsParticles && !isMobile}
      ambientThoughtLayerMounted={state === "depths"}
      ambientThoughtReducedMotion={reducedMotion}
      onRestart={debugSurface}
      onSurface={debugSurface}
      onDepths={debugDepths}
      onSeek={debugSeek}
      onTogglePause={debugTogglePause}
      onSetTarget={setDiveTarget}
    />
  ) : null;

  // ── SSR placeholder + stable returning-visitor render (no remount, no anim) ──
  if (!resolved || (state === "depths" && arrival === "none")) {
    return (
      <>
        <HomeScene
          onReplay={introCapable ? handleReplay : undefined}
          showParticleField={introCapable && resolved && state === "depths"}
          showAmbientThoughts={resolved && state === "depths"}
        />
        {debugPanel}
      </>
    );
  }

  return (
    <div data-intro-phase={state} className={state === "depths" ? "relative flex min-h-screen flex-1 flex-col" : "fixed inset-0 overflow-hidden"}>
      {/* Dawn globe: persists across surface -> diving; removed once occluded.
          Keyed by the dive target so a debug target switch rebuilds the path. */}
      {showSurfaceOrDive && !mapOccluded ? (
        <DawnGlobe
          key={diveTarget}
          departureRef={departureRef}
          clockRef={clockRef}
          phase={state === "diving" ? "diving" : "surface"}
          reducedMotion={reducedMotion}
          isMobile={isMobile}
          config={config}
          onMap={(m) => {
            mapRef.current = m;
            if (m) drawRef.current?.(clockRef.current.progress, true);
            if (!m && mapOccludedRef.current && diveStartRef.current > 0) {
              mapRemovedAtRef.current = Math.round(performance.now() - diveStartRef.current);
            }
          }}
          mapStateRef={mapStateRef}
          rotationPausedRef={rotationPausedRef}
          lastInteractionRef={lastInteractionRef}
          autoSpinPauseReasonRef={autoSpinPauseReasonRef}
        />
      ) : null}

      {/* Spatial transition mounts only during the dive, so the idle surface is
          just Mapbox, beacons, and menu chrome. */}
      {showDiveTransition ? (
        <DiveTransitionScene
          clockRef={clockRef}
          drawRef={drawRef}
          mapRef={mapRef}
          config={config}
        />
      ) : null}

      {/* Surface title menu. */}
      {state === "surface" ? (
        <SurfaceMenu onDive={handleDive} onSkip={handleSurfaceSkip} disabled={false} />
      ) : null}

      {/* Place markers: above the menu so the markers stay clickable
          (the overlay is transparent, so the menu underneath still works), and
          hidden the moment the dive begins. */}
      {state === "surface" ? (
        <>
          <VisitedCityDots
            places={localizedVisitedPlaces}
            mapRef={mapRef}
            lastInteractionRef={lastInteractionRef}
            autoSpinPauseReasonRef={autoSpinPauseReasonRef}
            onPinnedChange={setVisitedPinned}
            isMobile={isMobile}
          />
          <LifeAnchors
            places={localizedLifeAnchors}
            mapRef={mapRef}
            rotationPausedRef={rotationPausedRef}
            lastInteractionRef={lastInteractionRef}
            autoSpinPauseReasonRef={autoSpinPauseReasonRef}
            onPinnedChange={setLifeAnchorPinned}
            beaconStateRef={beaconStateRef}
            isMobile={isMobile}
          />
        </>
      ) : null}

      {/* Diving: input lock + an always-available quiet Skip + SR announcement. */}
      {state === "diving" ? (
        <>
          <div aria-hidden="true" className="absolute inset-0 z-[35] cursor-default" />
          <button
            type="button"
            ref={skipRef}
            onClick={handleDivingSkip}
            className="absolute right-6 top-6 z-40 rounded-[2px] font-sans text-sm text-ink-2/90 underline-offset-4 transition-colors hover:text-ink hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sonar"
          >
            {surfaceText("skip")}
          </button>
          <div aria-live="polite" className="sr-only">
            {ariaText("entering")}
          </div>
        </>
      ) : null}

      {/* Measure once behind the globe. The water reveals this same DOM. */}
      {showDepthsLayer ? (
        <div
          inert={state === "diving"}
          aria-hidden={state === "diving"}
          className="relative z-10 flex min-h-screen flex-1 flex-col bg-paper"
          style={
            state === "diving" && !mapOccluded
              ? { visibility: "hidden" }
              : arrival === "reduced" && !reducedMotion
              ? {
                  opacity: 1,
                  animation: `seaIntroFade ${config.timing.skipFadeMs}ms ${EASE}`,
                }
              : undefined
          }
        >
          <HomeScene
            onReplay={introCapable ? handleReplay : undefined}
            showParticleField={startDepthsParticles}
            showAmbientThoughts={state === "depths"}
          />
        </div>
      ) : null}

      {debugPanel}
    </div>
  );
}
