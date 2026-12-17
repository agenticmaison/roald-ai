import { Input } from "@repo/design-system/components/ui/input";
import { Label } from "@repo/design-system/components/ui/label";
import type { ComponentProps } from "react";

type FormFieldProperties = ComponentProps<typeof Input> & {
  readonly error?: string;
  readonly hint?: string;
  readonly label: string;
  readonly name: string;
};

// A labelled input with an optional hint and error line.
export const FormField = ({
  error,
  hint,
  label,
  name,
  ...properties
}: FormFieldProperties) => {
  const id = `field-${name}`;
  const describedBy =
    [hint ? `${id}-hint` : null, error ? `${id}-error` : null]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        id={id}
        name={name}
        {...properties}
      />
      {hint ? (
        <p className="text-muted-foreground text-sm" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
};

export const FieldError = ({
  id,
  message,
}: {
  readonly id?: string;
  readonly message?: string;
}) =>
  message ? (
    <p className="font-medium text-accent text-sm" id={id}>
      {message}
    </p>
  ) : null;

// A message about the whole form: an ink-bordered box, no colour alone.
export const FormMessage = ({
  children,
  tone = "info",
}: {
  readonly children: string;
  readonly tone?: "info" | "error";
}) => (
  <p
    className={
      tone === "error"
        ? "border-2 border-foreground px-4 py-3"
        : "border border-foreground px-4 py-3"
    }
    role={tone === "error" ? "alert" : "status"}
  >
    {children}
  </p>
);
