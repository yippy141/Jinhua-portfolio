"use client";

// An authored "dive aperture": a circular waterline button, not a pill or a
// glowing rectangle. A restrained ring sits around the label; hover/focus adds a
// fainter second ripple and lifts the contrast; pressing feels physical. On
// activation the camera starts from the current globe view.
type DiveApertureProps = {
  onDive: () => void;
  disabled?: boolean;
  label: string;
};

export function DiveAperture({ onDive, disabled, label }: DiveApertureProps) {
  return (
    <button
      type="button"
      onClick={onDive}
      disabled={disabled}
      aria-label={label}
      className="group relative grid h-[104px] w-[104px] place-items-center rounded-full text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[6px] focus-visible:outline-sonar"
    >
      {/* idle waterline ring */}
      <span
        aria-hidden="true"
        className="absolute inset-0 rounded-full border border-ink/35 transition-all duration-500 group-hover:scale-105 group-hover:border-ink/70 group-focus-visible:scale-105 group-focus-visible:border-ink/70 motion-safe:animate-[seaAperturePulse_5s_ease-in-out_infinite]"
      />
      {/* second, fainter ripple revealed on hover/focus */}
      <span
        aria-hidden="true"
        className="absolute inset-0 scale-110 rounded-full border border-ink/15 opacity-0 transition-all duration-500 group-hover:scale-[1.28] group-hover:opacity-70 group-focus-visible:scale-[1.28] group-focus-visible:opacity-70"
      />
      <span className="z-10 font-serif text-[19px] leading-none text-ink transition-transform duration-200 group-active:scale-95">
        {label}
      </span>
    </button>
  );
}
