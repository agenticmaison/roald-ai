import { CanvasTexture, SRGBColorSpace, type Texture } from "three";
import {
  ASSISTANT_STARTS,
  CHECK_LINE,
  QUOTE_LINES,
  QUOTE_TOTAL,
  SHOWN_CHAT,
} from "./examples.ts";

/** Every word drawn inside the model, in the page's language. */
export interface HouseWords {
  readonly quotation: {
    readonly check: string;
    readonly item: string;
    readonly items: readonly string[];
    readonly price: string;
    readonly quantity: string;
    readonly title: string;
    readonly total: string;
  };
  readonly ready: string;
  readonly request: string;
  readonly requests: string;
  readonly salesperson: string;
  readonly talks: readonly (readonly string[])[];
}

/** A flat picture on a screen or a sheet. `draw` shows it up to a point. */
export interface Picture {
  readonly draw: (progress?: number) => void;
  readonly texture: Texture;
}

export interface Pictures {
  readonly chats: readonly Picture[];
  readonly finishedQuotation: Picture;
  readonly quotation: Picture;
  readonly readyLabel: Picture;
  readonly request: Picture;
  readonly requestsLabel: Picture;
}

const INK = "#0E0D0A";
const SCREEN = "#1D1A14";
const PAPER = "#F4EEE2";
const LIGHT = "#ECE4D3";
const LINE = "#D3CCBD";
const GREY = "#A9A396";
const BROWN = "#575145";

type Context = CanvasRenderingContext2D;
type Font = (weight: number, size: number) => string;
type Draw = (context: Context, font: Font, progress: number) => void;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

// A line can break after a space, and after any Chinese character that isn't
// followed by punctuation.
const WORDS = /[\u3400-\u9fff][，。？！、：；」）]*\s*|[^\s\u3400-\u9fff]+\s*/g;

const breakLines = (context: Context, text: string, width: number) => {
  const lines: string[] = [];
  let line = "";
  for (const word of text.match(WORDS) ?? []) {
    if (line && context.measureText((line + word).trimEnd()).width > width) {
      lines.push(line.trimEnd());
      line = "";
    }
    line += word;
  }
  lines.push(line.trimEnd());
  return lines;
};

type Hair = "short" | "long" | "cap";
const SALESPEOPLE: readonly (readonly [background: string, hair: Hair])[] = [
  [GREY, "long"],
  ["#C8BFAA", "cap"],
  ["#8d8676", "short"],
  [GREY, "short"],
  ["#b3a07f", "long"],
];

const drawFace = (
  context: Context,
  [x, y, radius]: readonly [number, number, number],
  [background, hair]: (typeof SALESPEOPLE)[number]
) => {
  context.save();
  context.beginPath();
  context.arc(x, y, radius, 0, 7);
  context.fillStyle = background;
  context.fill();
  context.clip();
  context.fillStyle = LIGHT;
  context.beginPath();
  context.ellipse(x, y + radius * 0.95, radius * 0.72, radius * 0.62, 0, 0, 7);
  context.fill();
  context.beginPath();
  context.arc(x, y - radius * 0.16, radius * 0.36, 0, 7);
  context.fill();
  context.fillStyle = BROWN;
  context.beginPath();
  if (hair === "short") {
    context.arc(x, y - radius * 0.26, radius * 0.38, Math.PI, 0);
  } else if (hair === "long") {
    context.ellipse(
      x,
      y - radius * 0.3,
      radius * 0.46,
      radius * 0.3,
      0,
      Math.PI * 0.95,
      Math.PI * 0.05
    );
  } else {
    context.arc(x, y - radius * 0.3, radius * 0.34, Math.PI * 1.05, -0.05);
  }
  context.fill();
  context.restore();
};

const CHAT = [960, 1290] as const;
const drawChat =
  (words: HouseWords, person: number): Draw =>
  (context, font, messages) => {
    const [width, height] = CHAT;
    context.fillStyle = PAPER;
    context.fillRect(0, 0, width, height);
    context.fillStyle = SCREEN;
    context.fillRect(0, 0, width, 170);
    drawFace(context, [92, 85, 58], SALESPEOPLE[person]);
    context.fillStyle = LIGHT;
    context.font = font(600, 62);
    context.fillText(
      words.salesperson.replace("{number}", String(person + 1)),
      180,
      106
    );
    const talk = words.talks[person];
    const size = person === SHOWN_CHAT ? 56 : 62;
    const lineHeight = size * 1.24;
    context.font = font(600, size);
    let y = 206;
    for (const [i, message] of talk.slice(0, messages).entries()) {
      const lines = breakLines(context, message, width - 150);
      const widest = Math.max(
        ...lines.map((line) => context.measureText(line).width)
      );
      const bubble = lines.length * lineHeight + 48;
      const fromAssistant = (i % 2 === 0) === ASSISTANT_STARTS[person];
      context.fillStyle = fromAssistant ? "#D6A468" : LINE;
      context.fillRect(36, y, Math.min(width - 72, widest + 68), bubble);
      context.fillStyle = INK;
      for (const [row, line] of lines.entries()) {
        context.fillText(line, 70, y + size + 16 + row * lineHeight);
      }
      y += bubble + 30;
    }
  };

const SHEET = [1000, 1180] as const;
const COLUMNS = [512, 700, 940] as const;
const MARGIN = 60;

// Shows a row from the left, as if it were being written.
const writeRow = (
  context: Context,
  top: number,
  written: number,
  draw: () => void
) => {
  if (written <= 0) {
    return;
  }
  context.save();
  context.beginPath();
  context.rect(40, top, (SHEET[0] - 80) * written, 200);
  context.clip();
  context.fillStyle = INK;
  draw();
  context.restore();
};

/** Four rows are written one after the other: three items, then the total. */
const drawQuotation =
  ({ quotation }: HouseWords): Draw =>
  (context, font, rows) => {
    const [width, height] = SHEET;
    const rowOf = (values: readonly string[], y: number) => {
      context.textAlign = "right";
      for (const [i, value] of values.entries()) {
        context.fillText(value, COLUMNS[i], y);
      }
      context.textAlign = "left";
    };

    context.fillStyle = PAPER;
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#B8895A";
    context.fillRect(0, 0, width, 26);
    context.fillStyle = INK;
    context.font = font(700, 104);
    context.fillText(quotation.title, MARGIN, 158);
    context.fillStyle = GREY;
    for (const [y, line] of [
      [204, 330],
      [236, 240],
      [1060, 420],
      [1092, 300],
    ]) {
      context.fillRect(MARGIN, y, line, 14);
    }
    context.fillStyle = BROWN;
    context.font = font(600, 38);
    context.fillText(quotation.item, MARGIN, 338);
    rowOf([quotation.quantity, quotation.price, quotation.total], 338);
    context.fillStyle = SCREEN;
    context.fillRect(MARGIN, 360, width - 2 * MARGIN, 5);
    context.fillRect(MARGIN, 872, width - 2 * MARGIN, 5);

    for (const [i, values] of QUOTE_LINES.entries()) {
      const y = 372 + i * 142;
      const written = clamp(rows - i);
      context.fillStyle = LINE;
      context.fillRect(MARGIN, y + 138, width - 2 * MARGIN, 3);
      if (i === CHECK_LINE && written === 1) {
        context.fillStyle = "#F0D9B4";
        context.fillRect(36, y + 4, width - 72, 190);
      }
      writeRow(context, y, written, () => {
        context.font = font(600, 46);
        context.fillText(quotation.items[i], MARGIN, y + 86);
        rowOf(values, y + 86);
        if (i === CHECK_LINE) {
          context.fillStyle = "#7a4d12";
          context.font = font(600, 38);
          context.fillText(quotation.check, MARGIN, y + 152);
        }
      });
    }
    writeRow(context, 870, clamp(rows - QUOTE_LINES.length), () => {
      context.font = font(700, 68);
      context.fillText(quotation.total, MARGIN, 966);
      context.textAlign = "right";
      context.fillText(QUOTE_TOTAL, COLUMNS[2], 966);
    });
  };

const REQUEST = [700, 900] as const;
const drawRequest =
  ({ request }: HouseWords): Draw =>
  (context, font) => {
    context.fillStyle = PAPER;
    context.fillRect(0, 0, ...REQUEST);
    context.fillStyle = SCREEN;
    context.font = font(800, 210);
    context.fillText(request, MARGIN, 250, REQUEST[0] - 2 * MARGIN);
    context.fillStyle = "#8d8676";
    for (const [y, line] of [
      [360, 560],
      [430, 520],
      [500, 400],
      [620, 560],
      [690, 470],
      [760, 300],
    ]) {
      context.fillRect(MARGIN, y, line, 26);
    }
  };

const LABEL_HEIGHT = 260;
/** How wide the two labels on the trays are, at a height of 260. */
export const LABEL_WIDTHS = { ready: 1240, requests: 820 } as const;
const drawLabel =
  (text: string, width: number, size: number): Draw =>
  (context, font) => {
    context.fillStyle = SCREEN;
    context.fillRect(0, 0, width, LABEL_HEIGHT);
    context.fillStyle = LIGHT;
    context.font = font(700, size);
    context.textAlign = "center";
    context.fillText(text, width / 2, LABEL_HEIGHT / 2 + size * 0.35);
  };

/**
 * Draws the pictures once. `family` has to be loaded already, or the browser
 * draws the words in another font. `scale` makes smaller pictures for phones.
 */
export const createPictures = (
  words: HouseWords,
  family: string,
  scale: number
): Pictures => {
  const font: Font = (weight, size) => `${weight} ${size}px ${family}`;
  const picture = (
    [width, height]: readonly [number, number],
    draw: Draw
  ): Picture => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    const redraw = (progress = Number.POSITIVE_INFINITY) => {
      const context = canvas.getContext("2d");
      if (!context) {
        return;
      }
      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.textAlign = "left";
      draw(context, font, progress);
      texture.needsUpdate = true;
    };
    redraw();
    return { draw: redraw, texture };
  };

  return {
    chats: words.talks.map((_, person) =>
      picture(CHAT, drawChat(words, person))
    ),
    quotation: picture(SHEET, drawQuotation(words)),
    finishedQuotation: picture(SHEET, drawQuotation(words)),
    request: picture(REQUEST, drawRequest(words)),
    requestsLabel: picture(
      [LABEL_WIDTHS.requests, LABEL_HEIGHT],
      drawLabel(words.requests, LABEL_WIDTHS.requests, 170)
    ),
    readyLabel: picture(
      [LABEL_WIDTHS.ready, LABEL_HEIGHT],
      drawLabel(words.ready, LABEL_WIDTHS.ready, 150)
    ),
  };
};
