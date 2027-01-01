"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { fonts } from "@repo/design-system/lib/fonts";

interface GlobalErrorProperties {
  readonly error: Error & { digest?: string };
  readonly reset: () => void;
}

// Rendered outside the locale layout, so its text can't come from the message files.
const GlobalError = ({ reset }: GlobalErrorProperties) => (
  <html className={`${fonts} dark`} lang="en">
    <body>
      <h1>Something went wrong. 出現問題。</h1>
      <Button onClick={() => reset()}>Try again 再試一次</Button>
    </body>
  </html>
);

export default GlobalError;
