"use client";

import { AmSeal } from "@repo/design-system/components/am-seal";
import { useEffect } from "react";
import { playEntrance } from "@/lib/house/entrance";
import { placeHeroLogo } from "@/lib/house/layout";
import { setState, TALL } from "@/lib/house/parts";
import type { HouseWords } from "@/lib/house/pictures";
import { fillStepsRing } from "@/lib/house/steps-ring";

/** How long a page waits for the model before its words fall into place. */
const LONGEST_WAIT = 1600;
/** On phones the model starts after the entrance, so it can't hold it up. */
const PHONE_MODEL_STARTS = 2700;

const run = (words: HouseWords, signal: AbortSignal) => {
  const { classList } = document.documentElement;
  const isTall = matchMedia(TALL).matches;
  const withEntrance = classList.contains("waiting");
  const isMoving = classList.contains("moving");

  const placeWords = () => {
    placeHeroLogo();
    fillStepsRing();
  };
  placeWords();
  document.fonts.ready.then(placeWords);
  addEventListener("resize", placeWords, { signal });
  addEventListener("scroll", fillStepsRing, { passive: true, signal });

  const timers: number[] = [];
  signal.addEventListener("abort", () => {
    for (const timer of timers) {
      clearTimeout(timer);
    }
  });

  let isIn = !withEntrance;
  const enter = () => {
    if (!(isIn || signal.aborted)) {
      isIn = true;
      playEntrance(signal);
    }
  };
  if (isMoving && !isTall) {
    timers.push(window.setTimeout(enter, LONGEST_WAIT));
  } else {
    document.fonts.ready.then(enter);
  }

  let isStarted = false;
  const startModel = async () => {
    if (isStarted || signal.aborted) {
      return;
    }
    isStarted = true;
    try {
      const { startHouse } = await import("@/lib/house/start");
      await startHouse({ onDrawn: enter, signal, withEntrance, words });
    } catch (error) {
      if (!signal.aborted) {
        console.error(error);
        setState("moving", false);
        placeWords();
      }
    }
  };
  if (isMoving && isTall && withEntrance) {
    timers.push(window.setTimeout(startModel, PHONE_MODEL_STARTS));
    addEventListener("scroll", startModel, {
      once: true,
      passive: true,
      signal,
    });
  } else if (isMoving) {
    startModel();
  }
};

/** The live model, behind the page. Until it is drawn there is a flat logo. */
export const House = ({ words }: { readonly words: HouseWords }) => {
  useEffect(() => {
    const controller = new AbortController();
    run(words, controller.signal);
    return () => controller.abort();
  }, [words]);

  return (
    <div
      aria-hidden="true"
      className="covered:invisible settled:invisible fixed inset-x-0 top-(--navbar-height) z-0 moving:block hidden h-[calc(100lvh-var(--navbar-height))]"
      data-house="stage"
    >
      <div className="-translate-1/2 drawn:invisible absolute top-(--hero-y,40%) left-(--hero-x,73vw) w-(--hero-size,32vw) waiting:opacity-0 [&>svg]:h-auto [&>svg]:w-full">
        <AmSeal />
      </div>
    </div>
  );
};
