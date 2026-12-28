"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { FormMessage } from "@/components/form-field";

// Cal.com's calendar, by its own script (cal.com/help/embedding). It runs in a
// frame from cal.com, so it can't read this page.
const SCRIPT = "https://app.cal.com/embed/embed.js";
const DONE = ["bookingSuccessfulV2", "rescheduleBookingSuccessfulV2"];

/** A minute. Cal.com itself says the call is booked, whatever happens. */
const MAX_TRIES = 40;

type Instruction = [name: string, options: Record<string, unknown>];
type Cal = ((...instruction: Instruction) => void) & {
  loaded: boolean;
  ns: Record<string, unknown>;
  q: Instruction[];
};

declare global {
  interface Window {
    Cal?: Cal;
  }
}

/** Instructions wait in `q` until the script has loaded and takes them over. */
const calendar = (onFail: () => void): Cal => {
  if (window.Cal) {
    return window.Cal;
  }
  const q: Instruction[] = [];
  const cal: Cal = Object.assign(
    (...instruction: Instruction) => {
      q.push(instruction);
    },
    { loaded: true, ns: {}, q }
  );
  window.Cal = cal;
  const script = document.createElement("script");
  script.src = SCRIPT;
  script.onerror = () => {
    window.Cal = undefined;
    onFail();
  };
  document.head.append(script);
  return cal;
};

// The design's colours, in Cal.com's names.
const LOOK = {
  cssVarsPerTheme: {
    dark: {
      "cal-bg": "#26221a",
      "cal-bg-emphasis": "#3a352b",
      "cal-border": "#3a352b",
      "cal-border-booker": "#3a352b",
      "cal-brand": "#ece4d3",
      "cal-brand-text": "#0e0d0a",
      "cal-text": "#a79e8a",
      "cal-text-emphasis": "#ece4d3",
    },
    light: {
      "cal-bg": "#e4e1db",
      "cal-bg-emphasis": "#cfcbc2",
      "cal-border": "#a8a297",
      "cal-border-booker": "#bbb6ab",
      "cal-brand": "#0e0d0a",
      "cal-brand-text": "#d8d5ce",
      "cal-text": "#575145",
      "cal-text-emphasis": "#0e0d0a",
    },
  },
  layout: "month_view",
};

const theme = () =>
  document.documentElement.classList.contains("dark") ? "dark" : "light";

export const Calendar = ({
  contact,
  email,
  interviewId,
  link,
  name,
}: {
  readonly contact: string;
  readonly email: string;
  readonly interviewId: string;
  /** The page on Cal.com. */
  readonly link: string;
  readonly name: string;
}) => {
  const t = useTranslations("app.proposals");
  const router = useRouter();
  const place = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    // An element of its own, so that leaving the page before the script has
    // loaded can't put two calendars in it.
    const element = document.createElement("div");
    place.current?.append(element);
    const fail = () => setFailed(true);
    const cal = calendar(fail);
    const listeners = [
      ...DONE.map((action) => ({ action, callback: () => setDone(true) })),
      { action: "linkFailed", callback: fail },
    ];
    cal("init", { origin: "https://app.cal.com" });
    for (const listener of listeners) {
      cal("on", listener);
    }
    cal("inline", {
      calLink: link,
      config: {
        email,
        layout: LOOK.layout,
        // Comes back to us with the booking, and says whose it is.
        "metadata[interview]": interviewId,
        ...(name ? { name } : {}),
        theme: theme(),
      },
      elementOrSelector: element,
    });
    const paint = () => cal("ui", { ...LOOK, theme: theme() });
    paint();
    const mode = new MutationObserver(paint);
    mode.observe(document.documentElement, { attributeFilter: ["class"] });
    return () => {
      mode.disconnect();
      for (const listener of listeners) {
        cal("off", listener);
      }
      element.remove();
    };
  }, [email, interviewId, link, name]);

  // Cal.com tells our server about the booking a moment later. The page then
  // sends them on.
  useEffect(() => {
    if (!done) {
      return;
    }
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (tries === MAX_TRIES) {
        clearInterval(timer);
      }
      router.refresh();
    }, 1500);
    return () => clearInterval(timer);
  }, [done, router]);

  return (
    <>
      {failed ? (
        <FormMessage tone="error">
          {t("calendarFailed", { email: contact })}
        </FormMessage>
      ) : null}
      <section
        aria-label={t("calendar")}
        className="min-h-133.75"
        hidden={failed}
        ref={place}
      />
    </>
  );
};
