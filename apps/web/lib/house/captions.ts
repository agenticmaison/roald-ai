import { type Object3D, type PerspectiveCamera, Vector3 } from "three";
import { GLOBE_EDGE } from "./brain-room.ts";
import { SHOWN_CHAT } from "./examples.ts";
import { find, findAll, setState, show } from "./parts.ts";
import type { HouseScene } from "./scene.ts";
import { LOGO_RETURNS, ROOM_CLOSES, ROOM_OPENS, turnsMade } from "./timing.ts";

/** Shows the right words beside the model, and keeps the navigation in step. */
export const createCaptions = () => {
  const title = find("examples-title");
  const panels = findAll("panel");
  const navigation = find("navigation");
  const links = [...navigation.querySelectorAll("a")];
  let current = -1;
  const markCurrent = (next: number) => {
    if (next === current) {
      return;
    }
    links[current]?.removeAttribute("aria-current");
    links[next]?.setAttribute("aria-current", "true");
    current = next;
  };

  return {
    /** Returns which example is shown, or -1. */
    update: (screen: number, atEnd: boolean) => {
      const shown = atEnd
        ? -1
        : ROOM_OPENS.findIndex(
            (opens, i) => screen >= opens - 0.2 && screen < ROOM_CLOSES[i] + 0.1
          );
      show(title, !atEnd && screen > 0.62 && screen < 1.24);
      for (const [i, panel] of panels.entries()) {
        show(panel, i === shown);
      }
      show(navigation, !atEnd && screen > 0.62 && screen < 6.62);
      const reached = turnsMade(screen, 2);
      navigation.style.setProperty("--reached", reached.toFixed(3));
      markCurrent(Math.round(reached));
      setState("settled", screen >= LOGO_RETURNS - 0.03);
      return shown;
    },
  };
};

/** Two fine lines from a screen in the room to the same screen on the page. */
export const createWires = (
  { brain, quote, sales }: HouseScene,
  camera: PerspectiveCamera,
  stage: HTMLElement
) => {
  const wires = find<SVGElement>("wires");
  const lines = [...wires.querySelectorAll("line")];
  const area = wires.querySelector("polygon");
  const cards = findAll("card");
  const chat = sales.screens[SHOWN_CHAT];
  const edges: readonly (readonly [Object3D, number, number])[] = [
    [chat.board, chat.width / 2, chat.height / 2],
    [quote.screen.board, quote.screen.width / 2, quote.screen.height / 2],
    [brain.globe, GLOBE_EDGE, GLOBE_EDGE],
  ];
  const point = new Vector3();

  return {
    /** Draws the lines to an example's words, or none for -1. */
    update: (example: number) => {
      show(wires, example >= 0);
      if (example < 0) {
        return;
      }
      const { clientHeight, clientWidth } = stage;
      const [object, right, top] = edges[example];
      const onPage = (y: number) => {
        point.set(right, y, 0).applyMatrix4(object.matrixWorld).project(camera);
        return [
          ((point.x + 1) / 2) * clientWidth,
          ((1 - point.y) / 2) * clientHeight,
        ];
      };
      const card = cards[example].getBoundingClientRect();
      const origin = stage.getBoundingClientRect();
      const x = card.left - origin.left;
      const from = [onPage(top), onPage(-top)];
      const to = [
        [x, card.top - origin.top],
        [x, card.bottom - origin.top],
      ];
      for (const [i, line] of lines.entries()) {
        line.setAttribute("x1", from[i][0].toFixed(1));
        line.setAttribute("y1", from[i][1].toFixed(1));
        line.setAttribute("x2", to[i][0].toFixed(1));
        line.setAttribute("y2", to[i][1].toFixed(1));
      }
      area?.setAttribute(
        "points",
        [from[0], to[0], to[1], from[1]]
          .map((corner) => corner.map((value) => value.toFixed(1)).join())
          .join(" ")
      );
    },
  };
};
