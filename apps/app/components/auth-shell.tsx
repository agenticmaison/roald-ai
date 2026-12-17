import { DisplayHeading } from "@repo/design-system/components/display-heading";
import type { ReactNode } from "react";

interface AuthShellProperties {
  readonly children: ReactNode;
  readonly title: string;
}

// The frame for the sign-up and sign-in pages: the page title in Anton and a
// narrow column of plain form fields.
export const AuthShell = ({ children, title }: AuthShellProperties) => (
  <main className="mx-auto flex w-full max-w-md flex-col gap-8 px-6 pt-6 pb-16">
    <DisplayHeading size="section">{title}</DisplayHeading>
    {children}
  </main>
);
