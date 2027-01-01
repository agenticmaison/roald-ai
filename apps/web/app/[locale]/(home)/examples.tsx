import { cn } from "@repo/design-system/lib/utils";
import type { Messages } from "@repo/internationalization";
import Image, { type StaticImageData } from "next/image";
import type { CSSProperties, ReactNode } from "react";
import {
  ASSISTANT_STARTS,
  CHECK_LINE,
  QUOTE_LINES,
  QUOTE_TOTAL,
  SHOWN_CHAT,
} from "@/lib/house/examples";
import { ROOM_OPENS, SCREENS } from "@/lib/house/timing";
import companyBrain from "./stills/company-brain.webp";
import quoteAssistant from "./stills/quote-assistant.webp";
import salesAssistant from "./stills/sales-assistant.webp";
import { PANEL_TITLE, SECTION_TITLE } from "./type";

// With the live model the words sit beside it (under it on phones), and only
// the ones for the open room show.
const BESIDE_MODEL =
  "moving:pointer-events-none moving:absolute moving:inset-x-(--gutter) moving:z-2 moving:m-0 moving:opacity-0 moving:transition-opacity moving:duration-250 wide:moving:top-1/2 wide:moving:right-(--gutter) wide:moving:left-auto wide:moving:w-[clamp(372px,31.5vw,40rem)] wide:moving:-translate-y-1/2 moving:data-shown:pointer-events-auto moving:data-shown:opacity-100 moving:data-shown:duration-400";
// What is inside an example appears after it, one thing at a time.
const APPEARS =
  "moving:opacity-0 moving:transition-opacity moving:duration-200 moving:group-data-shown:opacity-100 moving:group-data-shown:delay-(--delay) moving:group-data-shown:duration-350";
const after = (seconds: number) =>
  ({ "--delay": `${seconds}s` }) as CSSProperties;

// The first and the last name sit at the ends of the line beside them.
const LINK_PLACES = ["content-start", "content-center", "content-end"];

const Bubble = ({
  children,
  delay,
  isAgent,
  speaker,
}: {
  readonly children: ReactNode;
  readonly delay: number;
  readonly isAgent: boolean;
  readonly speaker: string;
}) => (
  <div
    className={cn(
      "max-w-[96%] wide:max-w-[88%] low:px-3.25 px-3 wide:px-4 low:py-2.25 py-2.25 wide:py-3 small:px-2.5 small:py-1.75",
      isAgent ? "bg-agent" : "bg-person",
      APPEARS
    )}
    style={after(delay)}
  >
    <span className="sr-only">{speaker} </span>
    {children}
  </div>
);

const Chat = ({ children }: { readonly children: ReactNode }) => (
  <div className="grid justify-items-start gap-2 low:gap-2 wide:gap-3 low:p-3 medium:p-3.5 p-3 wide:p-4.5 small:gap-1.5 small:p-2.25">
    {children}
  </div>
);

const Salesperson = () => (
  <svg
    aria-hidden="true"
    className="size-8 wide:size-9 rounded-full"
    viewBox="0 0 40 40"
  >
    <rect fill="#A9A396" height="40" width="40" />
    <ellipse cx="20" cy="38" fill="#ECE4D3" rx="13.7" ry="11.8" />
    <circle cx="20" cy="17" fill="#ECE4D3" r="6.9" />
    <path d="M12.8 15.1a7.2 7.2 0 0 1 14.4 0z" fill="#575145" />
  </svg>
);

const CELL =
  "whitespace-nowrap border-paper-line border-b px-1 py-2 text-right align-top first:pl-3.25 first:text-left last:pr-3.25 wide:px-2 wide:py-3 wide:first:pl-4.5 wide:last:pr-4.5 low:py-2 small:py-1.25";

const Quotation = ({
  words,
}: {
  readonly words: Messages["web"]["house"]["quotation"];
}) => (
  <table className="w-full border-collapse">
    <thead className="text-paper-muted">
      <tr>
        {[words.item, words.quantity, words.price, words.total].map((name) => (
          <th
            className={cn(CELL, "border-card border-b-2 font-semibold")}
            key={name}
            scope="col"
          >
            {name}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {QUOTE_LINES.map((numbers, i) => (
        <tr
          className={cn(APPEARS, i === CHECK_LINE && "bg-check")}
          key={words.items[i]}
          style={after(0.6 + i * 0.3)}
        >
          <th
            className={cn(
              CELL,
              "whitespace-normal wide:whitespace-nowrap font-semibold"
            )}
            scope="row"
          >
            {words.items[i]}
            {i === CHECK_LINE ? (
              // No width of its own, so it can run under the next columns.
              <span className="block w-0 whitespace-nowrap font-medium text-check-foreground">
                {words.check}
              </span>
            ) : null}
          </th>
          {numbers.map((number) => (
            <td className={CELL} key={number}>
              {number}
            </td>
          ))}
        </tr>
      ))}
    </tbody>
    <tfoot className="huge:text-[1.625rem] low:text-[1.1875rem] text-[1.1875rem] wide:text-[1.375rem] small:text-[1.0625rem]">
      <tr className={APPEARS} style={after(1.5)}>
        <th
          className={cn(CELL, "border-card border-t-2 border-b-0 font-bold")}
          colSpan={3}
          scope="row"
        >
          {words.total}
        </th>
        <td className={cn(CELL, "border-card border-t-2 border-b-0 font-bold")}>
          {QUOTE_TOTAL}
        </td>
      </tr>
    </tfoot>
  </table>
);

const Example = ({
  children,
  header,
  label,
  still,
  words,
}: {
  readonly children: ReactNode;
  readonly header: ReactNode;
  readonly label: string;
  readonly still: StaticImageData;
  readonly words: { alt: string; body: string; title: string };
}) => (
  <div className="mb-18 wide:grid moving:contents wide:grid-cols-[minmax(0,8fr)_minmax(0,5fr)] wide:items-center wide:gap-10">
    <Image
      alt={words.alt}
      className="moving:hidden h-auto w-full mix-blend-lighten"
      sizes="(width <= 760px) 100vw, 60vw"
      src={still}
    />
    <article
      className={cn(
        "group moving:bottom-3.5 wide:moving:bottom-auto",
        BESIDE_MODEL
      )}
      data-house="panel"
    >
      <h3 className={PANEL_TITLE}>{words.title}</h3>
      <p className="huge:mt-5 low:mt-2.5 mt-2 wide:mt-4 huge:mb-8.5 low:mb-4 mb-3.5 wide:mb-7 max-w-[26em] huge:text-[1.4375rem]/[1.42] low:text-[1.125rem]/[1.42] text-[1.0625rem]/[1.38] text-muted-foreground wide:text-[1.25rem]/[1.42] zh:leading-[1.6] small:mt-1 small:mb-2.25 small:text-[1rem]/[1.3]">
        {words.body}
      </p>
      <div
        className={cn(
          "bg-paper huge:text-[1.3125rem]/[1.4] low:text-[1rem]/[1.4] medium:text-[1.03125rem]/[1.4] text-[1rem]/[1.4] text-primary-foreground wide:text-[1.125rem]/[1.4] zh:leading-[1.55] small:leading-[1.32]",
          APPEARS
        )}
        data-house="card"
        style={after(0.25)}
      >
        <div className="flex low:min-h-12 min-h-11.5 wide:min-h-14.5 items-center gap-3 border border-track border-b-0 bg-card low:px-4 px-3.25 wide:px-4.5 low:py-1.75 py-1.75 wide:py-3 font-semibold text-foreground small:min-h-10 small:py-1.25">
          {header}
          <span className="ml-auto font-medium text-muted-foreground">
            {label}
          </span>
        </div>
        {children}
      </div>
    </article>
  </div>
);

/**
 * Three examples of what we build. With the live model this is a tall section
 * with one screen that stays put: scrolling turns the house and opens a room
 * for each example.
 */
export const Examples = ({
  words: { examples, house },
}: {
  readonly words: Messages["web"];
}) => {
  const { brain, quote, sales } = examples;
  const [assistant, person] = [examples.assistant, examples.person];
  const chat = house.talks[SHOWN_CHAT];
  const links = [
    { id: "sales-assistant", title: sales.title },
    { id: "quote-assistant", title: quote.title },
    { id: "company-brain", title: brain.title },
  ];

  return (
    <section
      className="relative moving:h-[calc(var(--view)*var(--screens))]"
      data-house="examples"
      style={{ "--screens": SCREENS } as CSSProperties}
    >
      {links.map(({ id }, i) => (
        <span
          className="absolute left-0 moving:block hidden size-px"
          id={id}
          key={id}
          style={{ top: `calc(var(--view) * ${ROOM_OPENS[i] + 0.3})` }}
        />
      ))}
      <div
        className="moving:sticky moving:top-(--navbar-height) moving:h-(--view) moving:overflow-hidden moving:p-0 px-(--gutter) py-12 wide:py-18"
        data-house="examples-room"
      >
        <h2
          className={cn(
            SECTION_TITLE,
            "moving:bottom-[9vh] wide:moving:bottom-auto mb-14 max-w-[11em]",
            BESIDE_MODEL
          )}
          data-house="examples-title"
        >
          {examples.title}
        </h2>
        <nav
          aria-label={examples.label}
          className="wide:moving:invisible absolute wide:moving:inset-y-0 medium:moving:top-auto medium:moving:bottom-6.5 medium:moving:left-(--gutter) wide:moving:left-0 z-2 wide:moving:block hidden medium:moving:h-13 medium:moving:w-[calc(100vw-372px-3*var(--gutter))] wide:moving:w-77.5 medium:moving:bg-none wide:moving:bg-fade opacity-0 transition-[opacity,visibility] duration-400 data-shown:visible wide:moving:data-shown:visible data-shown:opacity-100"
          data-house="navigation"
        >
          <div className="absolute medium:inset-0 top-8.25 bottom-10.25 left-(--gutter)">
            <span className="absolute top-0 left-0 h-full medium:h-0.5 medium:w-full w-0.5 bg-border" />
            <span className="absolute top-0 left-0 h-1/3 medium:h-0.5 medium:w-1/3 w-0.5 medium:translate-x-[calc(var(--reached,0)*100%)] medium:translate-y-0 translate-y-[calc(var(--reached,0)*100%)] bg-agent" />
            <ol className="grid h-full medium:grid-cols-3 grid-rows-3 medium:grid-rows-1">
              {links.map(({ id, title }, i) => (
                <li key={id}>
                  <a
                    className={cn(
                      LINK_PLACES[i],
                      "grid h-full medium:content-center whitespace-nowrap medium:pr-2 pr-3.5 medium:pl-0 pl-5 huge:text-[1.1875rem]/[1.3] medium:text-[1rem]/[1.3] text-[1.0625rem]/[1.3] text-muted-foreground decoration-1 underline-offset-5 -outline-offset-4 hover:text-foreground hover:underline aria-[current]:font-semibold aria-[current]:text-foreground"
                    )}
                    href={`#${id}`}
                  >
                    {title}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </nav>
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-1 wide:moving:block hidden size-full opacity-0 transition-opacity duration-200 data-shown:opacity-100 data-shown:delay-300 data-shown:duration-400"
          data-house="wires"
        >
          <polygon className="fill-agent/7" />
          <line className="stroke-[1.5] stroke-agent/75" />
          <line className="stroke-[1.5] stroke-agent/75" />
        </svg>

        <Example
          header={
            <>
              <Salesperson />
              {house.salesperson.replace("{number}", String(SHOWN_CHAT + 1))}
            </>
          }
          label={examples.example}
          still={salesAssistant}
          words={sales}
        >
          <Chat>
            {chat.map((message, i) => {
              const isAgent = (i % 2 === 0) === ASSISTANT_STARTS[SHOWN_CHAT];
              return (
                <Bubble
                  delay={0.6 + i * 0.9}
                  isAgent={isAgent}
                  key={message}
                  speaker={isAgent ? assistant : person}
                >
                  {message}
                </Bubble>
              );
            })}
          </Chat>
        </Example>
        <Example
          header={house.quotation.title}
          label={examples.example}
          still={quoteAssistant}
          words={quote}
        >
          <Quotation words={house.quotation} />
        </Example>
        <Example
          header={brain.card}
          label={examples.example}
          still={companyBrain}
          words={brain}
        >
          <Chat>
            <Bubble delay={0.6} isAgent={false} speaker={person}>
              {brain.question}
            </Bubble>
            <Bubble delay={1.5} isAgent speaker={assistant}>
              {brain.answer}
              <ul
                aria-label={brain.sourcesLabel}
                className="mt-2.5 flex flex-wrap gap-2 small:mt-1.5"
              >
                {brain.sources.map((source) => (
                  <li
                    className="bg-primary-foreground px-2.75 py-1 text-[1rem]/[1.4] text-foreground small:py-0.5"
                    key={source}
                  >
                    {source}
                  </li>
                ))}
              </ul>
            </Bubble>
          </Chat>
        </Example>
      </div>
    </section>
  );
};
