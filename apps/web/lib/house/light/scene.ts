import { Texture } from "three";
import type { Picture } from "../pictures.ts";
import { createScene } from "../scene.ts";

const blank: Picture = {
  draw: () => {
    // The pictures glow by themselves, so they don't change the light.
  },
  texture: new Texture(),
};

/** The model without its words, which works outside a browser. */
export const createBareScene = (light = new Uint8Array()) =>
  createScene(light, {
    chats: Array.from({ length: 5 }, () => blank),
    finishedQuotation: blank,
    quotation: blank,
    readyLabel: blank,
    request: blank,
    requestsLabel: blank,
  });
