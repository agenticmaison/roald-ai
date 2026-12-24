import { setLogWriter } from "@repo/log";
import { type PricingConfig, pricingConfig } from "@repo/scope";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { paymentDetailsFromEnv } from "./keys";
import { pricingVersion } from "./pricing";
import { runSynthesis } from "./run";
import { setup } from "./test-helpers";
import type { FeedbackRecord } from "./types";
import {
  FREE_ROUNDS,
  invoiceNumberOf,
  launchOfferOpen,
  optionsPageData,
  proposalList,
  roundsView,
  toOptionView,
} from "./view";

const INVOICE_REF = /^RLD-[0-9A-F]{6}$/;

let restore: ReturnType<typeof setLogWriter>;
beforeAll(() => {
  restore = setLogWriter(() => undefined);
});
afterAll(() => {
  setLogWriter(restore);
});

const finished = async () => {
  const t = setup();
  const synthesis = await t.store.ensureFirstRound(t.interview.id);
  await runSynthesis(synthesis.id, t.deps);
  const done = await t.store.getSynthesis(synthesis.id);
  if (!done) {
    throw new Error("no synthesis");
  }
  return { ...t, synthesis: done };
};

const pageData = async (t: Awaited<ReturnType<typeof finished>>) =>
  optionsPageData({
    synthesis: t.synthesis,
    options: await t.store.listOptions(t.synthesis.id),
    choice: await t.store.getChoice(t.interview.id),
    feedback: await t.store.listFeedback(t.interview.id),
    launchOffer: true,
    contactEmail: "hello@roald.ai",
  });

describe("the options page data", () => {
  it("letters a short round in display order, including none", async () => {
    const t = await finished();
    const records = await t.store.listOptions(t.synthesis.id);
    const list = proposalList(
      records.slice(0, 2).map((record, i) => ({
        ...record,
        isPick: i === 1,
      }))
    );
    expect(list.options.map((o) => [o.letter, o.id])).toEqual([
      ["A", records[1]?.id],
      ["B", records[0]?.id],
    ]);
    expect(list.noneLetter).toBe("C");
  });

  it("never carries reviewer-only fields", async () => {
    const t = await finished();
    const data = await pageData(t);
    const serialized = JSON.stringify(data);
    for (const reviewOnly of [
      '"review"',
      '"scores"',
      '"reasoning"',
      '"valueType"',
      '"metric"',
      '"rejectedCandidates"',
      "Courier status reader",
      "Supplier portal sync",
      "Daily order summary",
      "Scored ",
      "documented",
    ]) {
      expect(serialized).not.toContain(reviewOnly);
    }
    // Roald's pick always comes first from the top.
    expect(data.options[0]?.isPick).toBe(true);
    expect(new Set(data.options.map((o) => o.name))).toEqual(
      new Set(["Order inbox", "Stock check", "Payment chaser"])
    );
    expect(data.options[0]?.scope.checks.length).toBeGreaterThanOrEqual(5);
    expect(data.options.filter((o) => o.isPick)).toHaveLength(1);
    expect(data.pendingSynthesis).toBeNull();
  });

  it("includes pendingSynthesis metadata when a newer round is in progress", async () => {
    const t = await finished();
    const pending = {
      ...t.synthesis,
      id: "pending-id",
      round: 2,
      status: "running" as const,
      currentStep: "research" as const,
    };
    const data = optionsPageData({
      synthesis: t.synthesis,
      pendingSynthesis: pending,
      options: await t.store.listOptions(t.synthesis.id),
      choice: await t.store.getChoice(t.interview.id),
      feedback: await t.store.listFeedback(t.interview.id),
      launchOffer: true,
      contactEmail: "hello@roald.ai",
    });
    expect(data.pendingSynthesis).toEqual({
      id: "pending-id",
      round: 2,
      status: "running",
      step: "research",
    });
  });

  it("shows the price stored at creation, even after the pricing config changes", async () => {
    const t = await finished();
    const before = (await pageData(t)).options.map((o) => [
      o.originalPrice,
      o.launchPrice,
      o.monthlyFeeIntroductory,
    ]);
    // A config change: everything costs twice as much.
    const doubled: PricingConfig = {
      ...pricingConfig,
      baseAmount: pricingConfig.baseAmount * 2,
      monthlyBaseFee: { introductory: 1800, standard: 4000 },
    };
    Object.assign(pricingConfig, doubled);
    try {
      const after = (await pageData(t)).options.map((o) => [
        o.originalPrice,
        o.launchPrice,
        o.monthlyFeeIntroductory,
      ]);
      expect(after).toEqual(before);
      const stored = await t.store.listOptions(t.synthesis.id);
      expect(stored[0]?.pricingConfigVersion).not.toBe(
        pricingVersion(pricingConfig)
      );
    } finally {
      Object.assign(pricingConfig, {
        baseAmount: doubled.baseAmount / 2,
        monthlyBaseFee: { introductory: 900, standard: 900 },
      });
    }
    expect(before[0]).toEqual([14_000, 7000, 900]);
  });

  it("shows a choice only when it is one of these options, and locks it once reported or invoiced", async () => {
    const t = await finished();
    const options = await t.store.listOptions(t.synthesis.id);
    const id = options[1]?.id as string;
    await t.store.choose(t.interview.id, t.interview.userId as string, id);
    const stored = await t.store.getChoice(t.interview.id);
    const invoiceNumber = invoiceNumberOf(stored?.id as string);
    expect(invoiceNumber).toMatch(INVOICE_REF);
    expect((await pageData(t)).choice).toEqual({
      optionId: id,
      locked: false,
      invoiceNumber,
      depositReported: false,
      paid: false,
    });
    await t.store.reportDeposit(t.interview.id, {
      payerPhone: "+852 9123 4567",
      referenceNote: "FPS 1234",
    });
    expect((await pageData(t)).choice).toEqual({
      optionId: id,
      locked: true,
      invoiceNumber,
      depositReported: true,
      paid: false,
    });
    t.invoice(t.interview.id);
    expect((await pageData(t)).choice).toEqual({
      optionId: id,
      locked: true,
      invoiceNumber,
      depositReported: true,
      paid: false,
    });
  });

  it("reads FPS and bank transfer payment details from env vars", () => {
    expect(paymentDetailsFromEnv({})).toEqual({
      legalName: "Roald",
      fps: null,
      bank: null,
    });
    expect(
      paymentDetailsFromEnv({
        PAYMENT_LEGAL_NAME: "Roald AI Limited",
        PAYMENT_FPS_ID: "123456789",
        PAYMENT_BANK_NAME: "HSBC Hong Kong",
        PAYMENT_BANK_CODE: "004",
        PAYMENT_BANK_ACCOUNT_NUMBER: "123-456789-838",
        PAYMENT_BANK_SWIFT: "HSBCHKHHHKH",
      })
    ).toEqual({
      legalName: "Roald AI Limited",
      fps: { fpsId: "123456789", accountName: "Roald AI Limited" },
      bank: {
        bankName: "HSBC Hong Kong",
        bankCode: "004",
        accountNumber: "123-456789-838",
        accountName: "Roald AI Limited",
        swiftCode: "HSBCHKHHHKH",
      },
    });
  });

  it("derives includedMonths from the stored price breakdown so legacy offers keep their terms", async () => {
    const t = await finished();
    const stored = (await t.store.listOptions(t.synthesis.id))[0];
    expect(stored).toBeDefined();
    if (!stored) {
      return;
    }
    expect(toOptionView(stored).includedMonths).toBe(2);
    const legacy = {
      ...stored,
      monthlyFeeIntroductory: 900,
      monthlyFeeStandard: 2000,
      price: {
        ...stored.price,
        breakdown: stored.price.breakdown.filter(
          (item) => item.kind !== "includedMonths"
        ),
      },
    };
    const legacyView = toOptionView(legacy);
    expect(legacyView.includedMonths).toBe(0);
    expect(legacyView.monthlyFeeIntroductory).toBe(900);
    expect(legacyView.monthlyFeeStandard).toBe(2000);
  });
});

describe("rounds", () => {
  const feedback = (answered: number, open = 0): FeedbackRecord[] =>
    Array.from({ length: answered + open }, (_, i) => ({
      id: `f${i}`,
      interviewId: "i",
      afterRound: i + 1,
      whatIsWrong: "x",
      followUp: "y",
      answer: i < answered ? "z" : null,
      answeredAt: i < answered ? new Date() : null,
    }));

  it("counts answered rounds against the free two", () => {
    expect(FREE_ROUNDS).toBe(2);
    expect(roundsView([])).toEqual({ used: 0, free: 2, canAsk: true });
    expect(roundsView(feedback(1, 1))).toEqual({
      used: 1,
      free: 2,
      canAsk: true,
    });
    expect(roundsView(feedback(2))).toEqual({
      used: 2,
      free: 2,
      canAsk: false,
    });
  });
});

describe("the launch offer", () => {
  it("applies until it is closed by env", () => {
    expect(launchOfferOpen({})).toBe(true);
    expect(launchOfferOpen({ LAUNCH_OFFER_CLOSED: "0" })).toBe(true);
    expect(launchOfferOpen({ LAUNCH_OFFER_CLOSED: "1" })).toBe(false);
    expect(launchOfferOpen({ LAUNCH_OFFER_CLOSED: "true" })).toBe(false);
  });
});
