"use client";

import { ROLES, STAFF_COUNTS } from "@repo/auth/schema";
import { Button } from "@repo/design-system/components/ui/button";
import { Label } from "@repo/design-system/components/ui/label";
import { type Locale, locales } from "@repo/internationalization";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { FieldError, FormField, FormMessage } from "@/components/form-field";
import { LANGUAGE, roleLabel, STAFF } from "@/components/ops/ui";

// The keys inviteSchema answers with.
const PROBLEMS: Record<string, string> = {
  required: "Fill this in.",
  tooLong: "That's too long.",
  email: "Enter a valid email address.",
  website: "Enter the website's address, like example.com.hk.",
};

interface InviteFormProperties {
  readonly email?: string;
  readonly locale?: Locale;
  readonly name?: string;
  readonly website?: string;
}

export const InviteForm = ({
  email,
  locale = "en",
  name,
  website,
}: InviteFormProperties) => {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [role, setRole] = useState("");
  const errorOf = (field: string) =>
    fields[field] ? (PROBLEMS[fields[field]] ?? "Check this.") : undefined;

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setProblem(null);
    setFields({});
    try {
      const response = await fetch("/api/ops/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Only there while the role is "Other".
        body: JSON.stringify({ roleOther: "", ...body }),
      });
      if (response.ok) {
        const { userId } = (await response.json()) as { userId: string };
        router.push(`/ops/invites/${userId}`);
        return;
      }
      if (response.status === 409) {
        setProblem("This email already has an account.");
      } else {
        const result = (await response.json()) as {
          fields?: Record<string, string>;
        };
        setFields(result.fields ?? {});
        setProblem(
          result.fields
            ? "Check the fields below."
            : "That didn't work. Try again."
        );
      }
    } catch {
      setProblem("That didn't work. Try again.");
    }
    setBusy(false);
  };

  return (
    <form className="flex max-w-md flex-col gap-6" noValidate onSubmit={send}>
      {problem ? <FormMessage tone="error">{problem}</FormMessage> : null}
      <FormField
        defaultValue={email}
        error={errorOf("email")}
        label="Email"
        name="email"
        required
        type="email"
      />
      <FormField
        defaultValue={name}
        error={errorOf("name")}
        label="Their name (optional)"
        name="name"
      />
      <FormField
        error={errorOf("businessName")}
        label="Business name"
        name="businessName"
        required
      />
      <FormField
        defaultValue={website}
        error={errorOf("website")}
        hint="Roald reads it, prepares the interview, and emails the invite automatically."
        inputMode="url"
        label="Business website"
        name="website"
        required
      />
      <Choice
        defaultValue={locale}
        label="Language"
        name="locale"
        options={locales.map((value) => [value, LANGUAGE[value] ?? value])}
      />
      <Choice
        error={errorOf("staffCount")}
        hint="Roald asks if you leave this blank."
        label="Team size (optional)"
        name="staffCount"
        options={[
          ["", "Don't know"],
          ...STAFF_COUNTS.map((value): [string, string] => [
            value,
            STAFF[value] ?? value,
          ]),
        ]}
      />
      <Choice
        error={errorOf("role")}
        hint="Roald asks if you leave this blank."
        label="Their role (optional)"
        name="role"
        onChange={setRole}
        options={[
          ["", "Don't know"],
          ...ROLES.map((value): [string, string] => [
            value,
            roleLabel(value, null),
          ]),
        ]}
      />
      {role === "other" ? (
        <FormField
          error={errorOf("roleOther")}
          label="Describe their role"
          maxLength={100}
          name="roleOther"
          required
        />
      ) : null}
      <Button className="self-start" disabled={busy} type="submit">
        {busy ? "Inviting…" : "Invite"}
      </Button>
    </form>
  );
};

// A plain select: the browser's own control submits with the form.
const Choice = ({
  defaultValue,
  error,
  hint,
  label,
  name,
  onChange,
  options,
}: {
  readonly defaultValue?: string;
  readonly error?: string;
  readonly hint?: string;
  readonly label: string;
  readonly name: string;
  readonly onChange?: (value: string) => void;
  readonly options: readonly (readonly [value: string, label: string])[];
}) => {
  const id = `field-${name}`;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <select
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="h-11 w-full border border-input bg-background px-3 text-base"
        defaultValue={defaultValue}
        id={id}
        name={name}
        onChange={(event) => onChange?.(event.target.value)}
      >
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
      {hint ? (
        <p className="text-muted-foreground text-sm" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
      <FieldError message={error} />
    </div>
  );
};
