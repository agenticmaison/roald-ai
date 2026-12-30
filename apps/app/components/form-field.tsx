"use client";

import { fieldStyles, Input } from "@repo/design-system/components/ui/input";
import { Label } from "@repo/design-system/components/ui/label";
import { cn } from "@repo/design-system/lib/utils";
import { useTranslations } from "next-intl";
import { type ComponentProps, useState } from "react";

type FormFieldProperties = ComponentProps<typeof Input> & {
  readonly error?: string;
  readonly hint?: string;
  readonly label: string;
  readonly name: string;
};

// A labelled input with an optional hint and error line. A password field can
// be shown while typing.
export const FormField = ({
  error,
  hint,
  label,
  name,
  type,
  ...properties
}: FormFieldProperties) => {
  const id = `field-${name}`;
  const describedBy =
    [hint ? `${id}-hint` : null, error ? `${id}-error` : null]
      .filter(Boolean)
      .join(" ") || undefined;
  const input = {
    "aria-describedby": describedBy,
    "aria-invalid": error ? true : undefined,
    id,
    name,
    type,
    ...properties,
  };

  return (
    <div className="flex flex-col">
      <Label className="mb-2 lg:mb-2.5" htmlFor={id}>
        {label}
      </Label>
      {type === "password" ? (
        <PasswordInput {...input} />
      ) : (
        <Input {...input} />
      )}
      {hint ? (
        <p className="mt-2 text-muted-foreground lg:mt-2.5" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
      <FieldError
        className="mt-2.5 lg:mt-3"
        id={`${id}-error`}
        message={error}
      />
    </div>
  );
};

/** A choice from a short list, with the device's own list. */
export const SelectField = ({
  error,
  label,
  name,
  options,
  placeholder,
}: {
  readonly error?: string;
  readonly label: string;
  readonly name: string;
  readonly options: readonly (readonly [value: string, label: string])[];
  readonly placeholder: string;
}) => {
  const id = `field-${name}`;
  return (
    <div className="flex flex-col">
      <Label className="mb-2 lg:mb-2.5" htmlFor={id}>
        {label}
      </Label>
      <div className="relative">
        <select
          aria-describedby={error ? `${id}-error` : undefined}
          aria-invalid={error ? true : undefined}
          className={cn(fieldStyles, "h-15 appearance-none pr-13 lg:h-17")}
          defaultValue=""
          id={id}
          name={name}
          required
        >
          <option value="">{placeholder}</option>
          {options.map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-5 my-auto h-2.5 w-5 fill-input"
          viewBox="0 0 20 10"
        >
          <path d="M0 0H20L10 10Z" />
        </svg>
      </div>
      <FieldError
        className="mt-2.5 lg:mt-3"
        id={`${id}-error`}
        message={error}
      />
    </div>
  );
};

const PasswordInput = (properties: ComponentProps<typeof Input>) => {
  const t = useTranslations("auth.fields");
  const [shown, setShown] = useState(false);

  return (
    <div className="relative">
      <Input
        {...properties}
        className="pr-19 lg:pr-23"
        type={shown ? "text" : "password"}
      />
      <button
        aria-label={t(shown ? "hidePassword" : "showPassword")}
        className="absolute inset-y-0 right-4 my-auto min-h-11 underline decoration-1 underline-offset-6 hover:decoration-2 lg:right-5"
        onClick={() => setShown(!shown)}
        type="button"
      >
        {t(shown ? "hide" : "show")}
      </button>
    </div>
  );
};

export const FieldError = ({
  className,
  id,
  message,
}: {
  readonly className?: string;
  readonly id?: string;
  readonly message?: string;
}) =>
  message ? (
    <p
      className={cn(
        "text-balance text-destructive lg:text-[1.1875rem]",
        className
      )}
      id={id}
    >
      {message}
    </p>
  ) : null;

// A message about the whole form.
export const FormMessage = ({
  children,
  tone = "info",
}: {
  readonly children: string;
  readonly tone?: "info" | "error";
}) => (
  <p
    className={cn(
      "text-pretty lg:text-[1.1875rem]",
      tone === "error" && "text-destructive"
    )}
    role={tone === "error" ? "alert" : "status"}
  >
    {children}
  </p>
);
