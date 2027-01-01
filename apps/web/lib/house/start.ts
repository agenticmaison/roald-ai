import { createCaptions, createWires } from "./captions.ts";
import { measure } from "./layout.ts";
import { createMotion } from "./motion.ts";
import { find, setState, TALL } from "./parts.ts";
import { createPictures, type HouseWords } from "./pictures.ts";
import {
  addLights,
  createCamera,
  createRenderer,
  loadLight,
  warmUp,
} from "./render.ts";
import { createScene } from "./scene.ts";
import { clamp, ROOM_OPENS } from "./timing.ts";
import type { Layout } from "./view.ts";

const ENTRANCE_SECONDS = 3;
/** Slower than this, the model is drawn with fewer pixels. */
const SLOW_FRAME = 0.03;

interface Options {
  /** Called once the model is on the page. */
  readonly onDrawn: () => void;
  /** Stops the model, and takes it off the page. */
  readonly signal: AbortSignal;
  readonly withEntrance: boolean;
  readonly words: HouseWords;
}

// Canvas draws with whatever font is loaded, so the words come first. Each
// family loads by itself: the stand-in for Mona Sans is a copy of Arial, which
// fails on devices without Arial.
const loadFont = async (words: HouseWords) => {
  const family = getComputedStyle(document.body).fontFamily;
  const text = JSON.stringify(words);
  await Promise.allSettled(
    family
      .split(",")
      .flatMap((name) =>
        [600, 700, 800].map((weight) =>
          document.fonts.load(`${weight} 40px ${name}`, text)
        )
      )
  );
  return family;
};

/**
 * Puts the live model on the page and drives it from the scroll position. The
 * page works without it: see `moving` in styles.css.
 */
export const startHouse = async ({
  onDrawn,
  signal,
  withEntrance,
  words,
}: Options) => {
  const [light, family] = await Promise.all([
    loadLight(signal),
    loadFont(words),
  ]);
  if (signal.aborted) {
    return;
  }

  const isSmallScreen = Math.min(screen.width, screen.height) < 700;
  const pictures = createPictures(words, family, isSmallScreen ? 0.55 : 1);
  const house = createScene(light, pictures);
  const canvas = document.createElement("canvas");
  const renderer = createRenderer(canvas);
  addLights(house.scene, renderer);
  const camera = createCamera();
  const motion = createMotion(house, pictures, camera, words.talks);

  const stage = find("stage");
  const examples = find("examples");
  const room = find("examples-room");
  const steps = find("steps");
  const end = find("end");
  const navbar = find("navbar");
  const captions = createCaptions();
  const wires = createWires(house, camera, stage);
  const tall = matchMedia(TALL);

  const frame = document.createElement("div");
  frame.className =
    "absolute inset-x-0 top-0 h-[calc(100lvh-var(--navbar-height))] overflow-hidden";
  canvas.className =
    "size-full opacity-0 transition-opacity duration-400 drawn:opacity-100";
  frame.append(canvas);
  stage.append(frame);

  let layout: Layout;
  let sharpest = 2;
  let size = "";
  const resize = () => {
    layout = measure(stage, room.clientHeight, tall.matches);
    const { height, width } = layout;
    const next = [width, height, sharpest, devicePixelRatio].join();
    if (next !== size) {
      size = next;
      renderer.setPixelRatio(Math.min(devicePixelRatio, sharpest));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
    }
    wake();
  };

  const readPage = () => {
    const top = navbar.offsetHeight;
    const after = steps.getBoundingClientRect();
    return {
      atEnd: after.bottom < innerHeight - 1 && after.top < top,
      isCovered: after.top <= top + 1,
      screen: (top - examples.getBoundingClientRect().top) / room.clientHeight,
    };
  };

  let request = 0;
  let last = 0;
  let current: number | null = null;
  let seconds = 0;
  let entrance = 1;
  let average = 0.016;
  let wasAtEnd = false;
  let isDrawn = false;
  let isStopped = false;

  // The model follows the page a little behind, so a wheel's jumps are smooth.
  const follow = (target: number, step: number) => {
    const distance = current === null ? 0 : target - current;
    const isJump = current === null || Math.abs(distance) > 3;
    current =
      isJump || Math.abs(distance) < 0.0004
        ? target
        : target - distance * Math.exp(-step * 9);
    return current;
  };

  // If this device can't keep up, draw fewer pixels.
  const checkSpeed = (elapsed: number) => {
    average = average * 0.95 + elapsed * 0.05;
    const ratio = renderer.getPixelRatio();
    if (average > SLOW_FRAME && seconds > 2 && ratio > 1) {
      sharpest = Math.max(1, ratio - 0.35);
      average = 0.016;
      resize();
    }
  };

  const drawModel = (target: number, atEnd: boolean, elapsed: number) => {
    const step = Math.min(0.05, elapsed);
    seconds += step;
    const position = follow(target, step);
    // Someone who scrolls on doesn't have to wait for the entrance.
    const pace = target > -0.55 ? 3 : 1;
    entrance = clamp(
      entrance + (Math.min(0.1, elapsed) / ENTRANCE_SECONDS) * pace
    );
    motion.update(layout, {
      atEnd,
      entrance,
      screen: position,
      seconds,
      step,
    });
    renderer.render(house.scene, camera);
    const example = captions.update(position, atEnd);
    const isOpen = example >= 0 && motion.clocks[example] >= 0;
    wires.update(isOpen && !tall.matches ? example : -1);
  };

  const draw = (now: number) => {
    request = 0;
    if (document.hidden || isStopped) {
      return;
    }
    const { atEnd, isCovered, screen: target } = readPage();
    const elapsed = Math.min(0.25, (now - last) / 1000);
    last = now;
    if (atEnd !== wasAtEnd) {
      wasAtEnd = atEnd;
      (atEnd ? end : stage).append(frame);
    }
    const isHidden = isCovered && !atEnd;
    setState("covered", isHidden);
    // On phones the top of the page covers the model too.
    if (isHidden || (tall.matches && target < -1.02 && isDrawn)) {
      current = target;
      captions.update(target, atEnd);
      return;
    }

    drawModel(target, atEnd, elapsed);
    if (!isDrawn) {
      isDrawn = true;
      setState("drawn", true);
      onDrawn();
    }
    if (elapsed < 0.25) {
      checkSpeed(elapsed);
    }
    wake();
  };
  const wake = () => {
    request ||= requestAnimationFrame(draw);
  };

  layout = measure(stage, room.clientHeight, tall.matches);
  motion.update(layout, {
    atEnd: false,
    entrance: 1,
    screen: ROOM_OPENS[0] + 0.3,
    seconds: 1,
    step: 0,
  });
  warmUp(renderer, house.scene, camera);
  motion.clocks.fill(-1);
  if (withEntrance && !tall.matches && scrollY < innerHeight * 0.5) {
    entrance = 0;
  }
  resize();

  addEventListener("scroll", wake, { passive: true, signal });
  addEventListener("resize", resize, { signal });
  tall.addEventListener("change", resize, { signal });
  document.addEventListener(
    "visibilitychange",
    () => {
      last = performance.now();
      wake();
    },
    { signal }
  );
  const stop = () => {
    isStopped = true;
    cancelAnimationFrame(request);
    renderer.dispose();
    frame.remove();
    for (const state of ["covered", "drawn", "settled"] as const) {
      setState(state, false);
    }
  };
  signal.addEventListener("abort", stop, { once: true });
  // Without its graphics the page goes back to still pictures.
  canvas.addEventListener(
    "webglcontextlost",
    () => {
      stop();
      setState("moving", false);
    },
    { signal }
  );
};
