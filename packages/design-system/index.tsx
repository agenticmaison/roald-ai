import type { ReactNode } from "react";
import { Toaster } from "./components/ui/sonner";
import { TooltipProvider } from "./components/ui/tooltip";

export const DesignSystemProvider = ({
  children,
}: {
  readonly children: ReactNode;
}) => (
  <>
    <TooltipProvider>{children}</TooltipProvider>
    <Toaster />
  </>
);
