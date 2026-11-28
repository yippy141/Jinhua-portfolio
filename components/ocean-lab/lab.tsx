"use client";

import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Locale } from "@/i18n/routing";
import { publicPath } from "@/i18n/paths";
import { defaults, type Command, type OceanProject, type Phase, type Thought, type Treatment } from "./config";
import { oceanCopy } from "./copy";
import { runtime } from "./dynamics";
import styles from "./ocean.module.css";
const Scene = lazy(() => import("./scene"));

class SceneBoundary extends Component<{
  children: ReactNode;
  onFail: () => void;
}, {
  failed: boolean;
}> {
  state = {
    failed: false
  };
  static getDerivedStateFromError() {
    return {
      failed: true
    };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function OceanLab({
  locale,
  projects,
  thoughts
}: {
  locale: Locale;
  projects: OceanProject[];
  thoughts: Thought[];
}) {
  const c = oceanCopy[locale];
  const [mode, setMode] = useState<"static" | "active" | "reduced" | "failed">("static");
  const [phase, setPhase] = useState<Phase>("surface"),
    [ready, setReady] = useState(false);
  const [world] = useState(runtime);
  const [options, setOptions] = useState(defaults);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [debug, setDebug] = useState(false);
  const stats = useRef<HTMLOutputElement>(null);
  const failed = useCallback(() => setMode("failed"), []);
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const resolve = () => {
      setReady(false);
      setPhase("surface");
      world.request(null);
      world.stabilize(null);
      if (media.matches) {
        setMode("reduced");
        return;
      }
      try {
        const probe = document.createElement("canvas").getContext("webgl2");
        if (!probe) {
          failed();
          return;
        }
        probe.getExtension("WEBGL_lose_context")?.loseContext();
        setMode("active");
      } catch {
        failed();
      }
    };
    resolve();
    media.addEventListener("change", resolve);
    return () => media.removeEventListener("change", resolve);
  }, [world, failed]);
  const reportPhase = useCallback((p: Phase) => {
    setReady(true);
    setPhase(p);
  }, []);
  const send = (command: Command, focus = false) => {
    world.request(command);
    if (focus) host?.focus({
      preventScroll: true
    });
  };
  const pause = () => setOptions(o => ({
    ...o,
    paused: !o.paused
  }));
  const live = mode === "active";
  const exploring = phase === "explore";
  return <section className={styles.lab} data-live={live} data-phase={phase} aria-label={c.title}>
    <header className={styles.mast}>
      <a href={publicPath(locale, "/")} className={styles.signature}>{c.name}</a>
      <nav aria-label={c.index}>
        <a href="#ocean-index">{c.index} <span aria-hidden>↓</span></a>
        <a
          href={publicPath(locale === "en" ? "zh-Hans" : "en", "/lab/ocean")}
          lang={locale === "en" ? "zh-Hans" : "en"}
        >{c.locale}</a>
      </nav>
    </header>
    <div
      ref={setHost}
      className={styles.viewport}
      tabIndex={live ? 0 : -1}
      role="region"
      aria-label={c.scene}
      aria-describedby={live ? "ocean-help" : undefined}
    >
      {live && host && <SceneBoundary onFail={failed}><Suspense fallback={null}>
        <Scene
          host={host}
          world={world}
          projects={projects}
          thoughts={thoughts}
          options={options}
          onPhase={reportPhase}
          onFail={failed}
          stats={stats}
          debug={debug}
        />
      </Suspense></SceneBoundary>}
      <div className={styles.projections} aria-hidden={!live || !exploring} inert={!live || !exploring}>
        {projects.map(p => <a
          key={p.slug}
          hidden
          data-organism={p.slug}
          href={p.href}
          onFocus={() => world.stabilize(p.slug)}
          onBlur={() => world.stabilize(null)}
          onPointerEnter={() => world.stabilize(p.slug)}
          onPointerLeave={e => {
            if (document.activeElement !== e.currentTarget) world.stabilize(null);
          }}
        >
          {p.label}
        </a>)}
        {thoughts.map(t => <i aria-hidden hidden data-thought={t.id} key={t.id}>{t.label}</i>)}
      </div>
    </div>
    <div className={styles.caption}>
      <h1>{c.title}</h1>
      {mode === "reduced" && <p>{c.still}</p>}{mode === "failed" && <p>{c.fail}</p>}
      {live && ready && phase === "surface" && <button className={styles.dive} onClick={() => send("dive", true)}>{c.enter} <span aria-hidden>↓</span></button>}
      {live && exploring && <p className={styles.hint}><span>{c.guide}</span><span>{c.touch}</span></p>}
    </div>
    {live && ready && <div className={styles.tools}>
      {exploring && <>
        <div className={styles.swim}><button onClick={() => send("forward")}>{c.forward}</button><button onClick={() => send("back")}>{c.back}</button></div>
        <button onClick={() => send("reset", true)}>{c.reset}</button>
      </>}
      <button onClick={pause} aria-pressed={options.paused}>{options.paused ? c.resume : c.pause}</button>
      <details onToggle={e => setDebug(e.currentTarget.open)}>
        <summary>{c.lab}</summary>
        <div className={styles.panel}>
          <button onClick={() => send("dive")}>{c.replay}</button>
          <button onClick={() => send("underwater")}>{c.direct}</button>
          <label>{c.material}<select
            value={options.treatment}
            onChange={e => setOptions(o => ({
              ...o,
              treatment: e.target.value as Treatment
            }))}
          >
            <option value="jelly">{c.jelly}</option><option value="pearl">{c.pearl}</option>
          </select></label>
          <label>{c.swell}<input
            type="range"
            min=".55"
            max="1.55"
            step=".05"
            value={options.swell}
            onChange={e => setOptions(o => ({
              ...o,
              swell: Number(e.target.value)
            }))}
          /></label>
          <label>{c.clarity}<input
            type="range"
            min=".65"
            max="1.65"
            step=".05"
            value={options.clarity}
            onChange={e => setOptions(o => ({
              ...o,
              clarity: Number(e.target.value)
            }))}
          /></label>
          <span>{c.stats}</span><output ref={stats} aria-live="off" />
        </div>
      </details>
    </div>}
    <p className="sr-only" id="ocean-help">{c.guide} {c.keyboard}</p>
    <p className="sr-only" role="status">{live ? phase === "dive" ? c.descent : exploring ? c.arrived : "" : ""}</p>
  </section>;
}
