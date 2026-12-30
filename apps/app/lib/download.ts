const TYPES = { md: "text/markdown", txt: "text/plain" } as const;

const WORDS = /[a-z0-9]+/g;

/** A file name that is safe in a header: letters, numbers and dashes only. */
export const fileName = (title: string, type: keyof typeof TYPES): string =>
  `${(title.toLowerCase().match(WORDS) ?? []).join("-")}.${type}`;

/** A text file for the browser to save. Never cached. */
export const download = (
  text: string,
  title: string,
  type: keyof typeof TYPES
): Response =>
  new Response(text, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="${fileName(title, type)}"`,
      "Content-Type": `${TYPES[type]}; charset=utf-8`,
      "X-Content-Type-Options": "nosniff",
    },
  });
