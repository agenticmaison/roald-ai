import { DisplayHeading } from "@repo/design-system/components/display-heading";
import type { ReactNode } from "react";
import { Page } from "@/components/page";

interface AuthShellProperties {
  readonly children: ReactNode;
  readonly title: string;
}

// The frame for the sign-in and password pages: the page title in Anton and a
// narrow column of plain form fields.
export const AuthShell = ({ children, title }: AuthShellProperties) => (
  <Page className="gap-8 pt-6 pb-16" column="form">
    <DisplayHeading size="section">{title}</DisplayHeading>
    {children}
  </Page>
);
