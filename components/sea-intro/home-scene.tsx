"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/icons";
import { ParticleField } from "@/components/particle-field";
import { Link } from "@/i18n/navigation";

import { AmbientThoughtLayer } from "./ambient-thought-layer";
import { ProjectDriftField } from "./project-drift-field";
import { ReturnToSurface } from "./return-to-surface";
import { SeaNav } from "./sea-nav";
type HomeSceneProps = {
  // Provided when the intro is available this session; omitted for the no-JS /
  // no-globe path, where there is nothing to replay.
  onReplay?: () => void;
  // The orchestrator starts the particle background after releasing the map.
  showParticleField?: boolean;
  // Ambient thoughts are allowed only after the intro state has settled in depths.
  showAmbientThoughts?: boolean;
};

export function HomeScene({
  onReplay,
  showParticleField = true,
  showAmbientThoughts = false,
}: HomeSceneProps) {
  const depths = useTranslations("sea.depths");
  return (
    <>
      {showParticleField ? <ParticleField /> : null}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 [background:radial-gradient(120%_90%_at_80%_8%,rgba(53,107,102,0.18),transparent_55%),radial-gradient(95%_85%_at_24%_52%,rgba(53,107,102,0.1),transparent_66%),radial-gradient(86%_64%_at_52%_96%,rgba(79,179,191,0.06),transparent_62%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 opacity-[0.35] [background-image:linear-gradient(rgba(157,176,168,0.05)_1px,transparent_1px),linear-gradient(90deg,rgba(157,176,168,0.04)_1px,transparent_1px)] [background-size:90px_90px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-1/2 [background:linear-gradient(0deg,rgba(7,16,15,0.78),rgba(7,16,15,0.34)_58%,transparent)]"
      />
      {showAmbientThoughts ? <AmbientThoughtLayer /> : null}

      {/* Navigation */}
      <SeaNav />

      {/* Body: a smaller, settled hero pinned bottom-left on desktop, with the
          graph as an overlay on md+ and the stacked list on phones. */}
      <div className="relative z-10 flex flex-1 flex-col">
        <section
          id="sea-hero"
          className="relative z-20 px-6 sm:px-8 md:absolute md:bottom-28 md:left-12 md:max-w-[480px] md:px-0 lg:bottom-32"
        >
          <h1
            id="sea-depths-hero"
            tabIndex={-1}
            className="text-balance font-serif text-[1.9rem] font-medium leading-[1.08] tracking-tight text-ink outline-none sm:text-4xl"
          >
            {depths("heading")}
          </h1>
          <p className="mt-4 max-w-[440px] font-sans text-[15px] leading-relaxed text-ink/70">
            {depths("blurb")}
          </p>
          <div className="mt-6">
            <Link
              href="/archive"
              className="group inline-flex items-center gap-1.5 rounded-[2px] font-sans text-[15px] text-ink underline-offset-4 transition-colors duration-200 hover:text-oxblood hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sonar"
            >
              {depths("browse")}
              <Icon name="arrow" size={15} className="transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
          </div>
        </section>

        {/* The project field measures the real header/hero/footer rectangles and
            runs its own settled, staggered entrance, so it is not wrapped in a
            transform here (which would break its measurement and fixed dossier). */}
        <ProjectDriftField />
      </div>

      {/* Front footer: a single quiet way back up, no decorative coordinates. */}
      {onReplay ? (
        <footer
          id="sea-footer"
          className="relative z-20 mt-10 flex px-6 pb-7 sm:px-8 md:absolute md:inset-x-12 md:bottom-7 md:mt-0 md:justify-end md:px-0"
        >
          <ReturnToSurface onReplay={onReplay} />
        </footer>
      ) : (
        <footer id="sea-footer" aria-hidden="true" className="md:absolute md:bottom-7" />
      )}
    </>
  );
}
