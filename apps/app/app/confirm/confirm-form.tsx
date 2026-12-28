"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { Input } from "@repo/design-system/components/ui/input";
import { useTranslations } from "next-intl";
import { type KeyboardEvent, useActionState, useRef, useState } from "react";
import {
  confirmNumber,
  type JoinState,
  sendNewNumber,
} from "@/app/actions/joining";
import { FORM, TEXT_LINK } from "@/components/auth-shell";
import { FieldError, FormMessage } from "@/components/form-field";
import { useFormAction } from "@/lib/use-form-action";

const idle: JoinState = { status: "idle" };
const NOT_DIGITS = /\D/g;

export const ConfirmForm = () => {
  const t = useTranslations("auth");
  const [state, onSubmit, pending] = useFormAction(confirmNumber, idle);
  const [again, sendAgain, sending] = useActionState(sendNewNumber, idle);
  const problem = state.errors?.number;

  return (
    <div className="flex flex-col gap-5.5 lg:gap-6.5">
      <form className={FORM} noValidate onSubmit={onSubmit}>
        <Digits
          describedBy={problem ? "number-error" : undefined}
          label={t("confirm.label")}
          name={(position) => t("confirm.digit", { position })}
        />
        {problem ? (
          <div role="alert">
            <FieldError id="number-error" message={t(`errors.${problem}`)} />
          </div>
        ) : null}
        <Button
          className="mt-1.5 lg:mt-2.5"
          disabled={pending}
          size="lg"
          type="submit"
        >
          {t("confirm.submit")}
        </Button>
      </form>
      <form action={sendAgain} className="flex flex-col gap-2">
        <p className="lg:text-[1.1875rem]">
          {t("confirm.nothing")}{" "}
          <button className={TEXT_LINK} disabled={sending} type="submit">
            {t("confirm.again")}
          </button>
        </p>
        {again.status === "done" ? (
          <FormMessage>{t("confirm.sent")}</FormMessage>
        ) : null}
        {again.errors?.form ? (
          <FormMessage tone="error">
            {t(`errors.${again.errors.form}`)}
          </FormMessage>
        ) : null}
      </form>
    </div>
  );
};

/** Six boxes, one digit each. Pasting or filling in the whole number works. */
const Digits = ({
  describedBy,
  label,
  name,
}: {
  readonly describedBy?: string;
  readonly label: string;
  readonly name: (position: number) => string;
}) => {
  const [digits, setDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  const type = (index: number, text: string) => {
    const typed = text.replace(NOT_DIGITS, "").slice(0, 6 - index);
    setDigits(
      digits.map((digit, i) =>
        i === index || typed[i - index] ? (typed[i - index] ?? "") : digit
      )
    );
    if (typed) {
      boxes.current[Math.min(index + typed.length, 5)]?.focus();
    }
  };

  const move = (index: number, event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (event.key === "Backspace" && !digits[index] && index > 0) {
      event.preventDefault();
      type(index - 1, "");
      boxes.current[index - 1]?.focus();
    } else if (step) {
      event.preventDefault();
      boxes.current[index + step]?.focus();
    }
  };

  return (
    <fieldset aria-describedby={describedBy}>
      <legend className="mb-2 lg:mb-2.5 lg:text-[1.1875rem]">{label}</legend>
      <div className="grid grid-cols-6 gap-2 lg:gap-3.5">
        {digits.map((digit, index) => (
          <Input
            aria-invalid={describedBy ? true : undefined}
            aria-label={name(index + 1)}
            autoComplete={index === 0 ? "one-time-code" : "off"}
            className="h-16 px-0 text-center font-semibold text-[1.75rem] lg:h-24 lg:text-[2.625rem]"
            inputMode="numeric"
            // biome-ignore lint/suspicious/noArrayIndexKey: six fixed boxes.
            key={index}
            name="digit"
            onChange={(event) => type(index, event.target.value)}
            onFocus={(event) => event.target.select()}
            onKeyDown={(event) => move(index, event)}
            ref={(box) => {
              boxes.current[index] = box;
            }}
            value={digit}
          />
        ))}
      </div>
    </fieldset>
  );
};
