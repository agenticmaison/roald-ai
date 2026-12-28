"use client";

import { SealLetters } from "@repo/design-system/components/am-seal";
import { cn } from "@repo/design-system/lib/utils";
import { useEffect, useRef } from "react";

const TURN_MS = 1600;
// Enough of the ring to see it turn before anything is done.
const LEAST_WHILE_TURNING = 14;

interface ProgressRingProperties {
  readonly className?: string;
  readonly label: string;
  /** How much of the ring is lit, from 0 to 100. */
  readonly lit: number;
  /** The small ring has a thicker line and no letters. */
  readonly small?: boolean;
  /** Something is being written: the ring turns until it's done. */
  readonly turning?: boolean;
}

/** The AM seal, with its ring lit as far as someone has come. */
export const ProgressRing = ({
  className,
  label,
  lit,
  small = false,
  turning = false,
}: ProgressRingProperties) => {
  const group = useRef<SVGGElement>(null);
  const shown = turning ? Math.max(lit, LEAST_WHILE_TURNING) : lit;
  const circle = {
    fill: "none",
    r: 1181.2,
    stroke: "currentColor",
    strokeWidth: small ? 330 : 137.5,
  };

  // Comes to rest from where it was, instead of jumping back to the top.
  useEffect(() => {
    if (
      !turning ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const element = group.current;
    const spin = element?.animate(
      [{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }],
      { duration: TURN_MS, iterations: Number.POSITIVE_INFINITY }
    );
    return () => {
      const angle =
        ((Number(spin?.currentTime ?? 0) % TURN_MS) / TURN_MS) * 360;
      spin?.cancel();
      element?.animate(
        [{ transform: `rotate(${angle}deg)` }, { transform: "rotate(720deg)" }],
        { duration: 900, easing: "cubic-bezier(.2,.6,.2,1)" }
      );
    };
  }, [turning]);

  return (
    <svg
      aria-label={label}
      className={cn("shrink-0 overflow-visible", className)}
      data-slot="progress-ring"
      role="img"
      viewBox="-1250 -1250 2500 2500"
    >
      <circle {...circle} className="text-track" />
      <g ref={group}>
        <circle
          {...circle}
          className="-rotate-90 transition-[stroke-dashoffset] duration-900 ease-[cubic-bezier(.5,0,.1,1)] motion-reduce:transition-none"
          pathLength="100"
          strokeDasharray="100.4 200"
          strokeDashoffset={100.4 - (shown > 0 ? shown : -1)}
        />
      </g>
      {small ? null : <SealLetters />}
    </svg>
  );
};
