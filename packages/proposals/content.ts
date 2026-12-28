import { type LineItem, pricingConfig } from "@repo/scope";
import { z } from "zod";
import { ICON_NAMES } from "./icons";

// The three proposals, in two parts that are stored apart: what the customer
// sees, which Sean can edit, and the notes only he sees. Pure.

/** The customer never gets HTML, whatever an upload holds. */
const TAG = /<[/!]?[a-z][^>]*>/i;

/** Plain words, up to a length that still fits the page. */
export const words = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !TAG.test(value), { params: { html: true } });

/** What the customer reads about a build, besides its price and icon. */
export const BUILD_WORDS = {
  name: words(40),
  problem: words(160),
  whatItDoes: words(240),
  readyToTry: words(60),
  connectsTo: words(120),
};

export const MAX_PRICE_HKD = 10_000_000;

const buildSchema = z.strictObject({
  ...BUILD_WORDS,
  /** Whole HK dollars, before the 50% off. */
  fullPrice: z.int().min(1).max(MAX_PRICE_HKD),
  /** Null shows the plain seal. */
  icon: z.enum(ICON_NAMES).nullable(),
  monthlyFee: words(80),
});
export type Build = z.infer<typeof buildSchema>;

/** Everything the customer may ever receive. */
export const shownSchema = z.strictObject({
  builds: z.tuple([buildSchema, buildSchema, buildSchema]),
  /** Which build is our pick, from 0. */
  pick: z.literal([0, 1, 2]),
});
export type Shown = z.infer<typeof shownSchema>;

export interface BuildNotes {
  /** How the price came about. Stays as it was when Sean edits the price. */
  price: { full: number; items: LineItem[]; overLimit: boolean };
  risk: string;
  sources: { title: string; url: string }[];
  why: string;
}

/** Only Sean sees this. */
export interface Notes {
  builds: [BuildNotes, BuildNotes, BuildNotes];
  leftOut: { name: string; reason: string }[];
}

export const OFFER_HOURS = 24;

/** What a build costs with the 50% off, in whole HK dollars. */
export const offerPrice = (fullPrice: number): number =>
  fullPrice -
  Math.round((fullPrice * pricingConfig.launchDiscountPercent) / 100);
