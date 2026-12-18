import type { ThemeProviderProps } from "next-themes";
import { ThemeProvider as NextThemeProvider } from "next-themes";

export const ThemeProvider = ({
  children,
  ...properties
}: ThemeProviderProps) => (
  <NextThemeProvider
    attribute="class"
    defaultTheme="light"
    disableTransitionOnChange
    enableSystem
    // Not the default "theme": on localhost, other projects on the same port
    // share storage, and one left in dark mode would open Roald dark.
    storageKey="roald-theme"
    {...properties}
  >
    {children}
  </NextThemeProvider>
);
