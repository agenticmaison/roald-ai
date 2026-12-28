import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Every operator page and route, imported for real, with three kinds of
// visitor who aren't operators: each must get a 404 before anything is read.

class NotFound extends Error {}

const getSessionMock = vi.fn();
const storeCalls: string[] = [];

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound("not found");
  },
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
  useRouter: () => ({ refresh: () => undefined }),
}));
vi.mock("@repo/auth/session", () => ({
  verifiedUserId: vi.fn(),
  getSession: getSessionMock,
}));
// Reading data before the access check would show up here.
const { guarded } = vi.hoisted(() => ({
  guarded: () =>
    new Proxy(
      {},
      {
        get: (_target, name) => () => {
          storeCalls.push(String(name));
          throw new Error(`store.${String(name)} read before the access check`);
        },
      }
    ),
}));
vi.mock("@repo/ops/server", () => ({
  sendInvite: vi.fn(),
  opsStore: guarded,
}));
vi.mock("@repo/proposals/server", () => ({
  proposalsStore: guarded,
  sendProposals: vi.fn(),
}));

process.env.OPERATOR_EMAILS = "sean@example.com";

const APP = fileURLToPath(new URL("..", import.meta.url));
const ID = "6f0c1f9e-6a4c-4d2a-9d1e-0c6f1d2b3a4e";

// The operator area, listed by hand so a new page or route fails this test
// until it is added here (and so checked).
const PAGES = [
  "app/ops/interviews/[id]/page.tsx",
  "app/ops/page.tsx",
  "app/ops/people/[id]/page.tsx",
  "app/ops/people/[id]/preview/page.tsx",
  "app/ops/people/[id]/proposals/page.tsx",
];
const ROUTES = [
  "app/api/ops/choice/route.ts",
  "app/api/ops/codes/route.ts",
  "app/api/ops/people/[id]/brief/route.ts",
  "app/api/ops/people/[id]/transcript/route.ts",
  "app/api/ops/people/code/route.ts",
  "app/api/ops/people/prepare/route.ts",
  "app/api/ops/people/questions/route.ts",
  "app/api/ops/price-review/route.ts",
  "app/api/ops/proposals/route.ts",
  "app/api/ops/proposals/send/route.ts",
  "app/api/ops/synthesis/retry/route.ts",
];
/** Imports an app file by its path from apps/app. */
const load = (file: string): Promise<unknown> =>
  import(/* @vite-ignore */ join(APP, file));

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

const filesUnder = (dir: string, name: string): string[] =>
  readdirSync(join(APP, dir), { recursive: true, encoding: "utf8" })
    .filter((file) => file.split(sep).at(-1) === name)
    .map((file) =>
      relative(APP, join(APP, dir, file))
        .split(sep)
        .join("/")
    )
    .sort();

const VISITORS = {
  "signed out": null,
  "a verified user who isn't an operator": {
    session: { id: "s1", userId: "u1" },
    user: { id: "u1", email: "owner@example.com", emailVerified: true },
  },
  "an operator's address not yet verified": {
    session: { id: "s2", userId: "u2" },
    user: { id: "u2", email: "sean@example.com", emailVerified: false },
  },
};

describe("the operator area", () => {
  it("lists every page and route", () => {
    expect(filesUnder("app/ops", "page.tsx")).toEqual(PAGES);
    expect(filesUnder("app/api/ops", "route.ts")).toEqual(ROUTES);
  });

  it("renders fresh: every page and route is force-dynamic", async () => {
    for (const file of [...PAGES, ...ROUTES]) {
      const mod = (await load(file)) as { dynamic?: string };
      expect(mod.dynamic, file).toBe("force-dynamic");
    }
  });

  for (const [who, session] of Object.entries(VISITORS)) {
    describe(`for ${who}`, () => {
      beforeEach(() => {
        getSessionMock.mockReset();
        getSessionMock.mockResolvedValue(session);
        storeCalls.length = 0;
      });

      for (const file of PAGES) {
        it(`${file} is a 404`, async () => {
          const mod = (await load(file)) as {
            default: (props: unknown) => Promise<unknown>;
          };
          await expect(
            mod.default({
              params: Promise.resolve({ id: ID }),
              searchParams: Promise.resolve({}),
            })
          ).rejects.toBeInstanceOf(NotFound);
          expect(getSessionMock).toHaveBeenCalled();
          expect(storeCalls).toEqual([]);
        });
      }

      for (const file of ROUTES) {
        it(`${file} is a 404 for every method it has`, async () => {
          const mod = (await load(file)) as Record<
            string,
            | ((request: Request, context: unknown) => Promise<Response>)
            | undefined
          >;
          const methods = METHODS.filter((m) => typeof mod[m] === "function");
          expect(methods.length).toBeGreaterThan(0);
          for (const method of methods) {
            const response = await (
              mod[method] as (
                request: Request,
                context: unknown
              ) => Promise<Response>
            )(
              new Request(`http://localhost/${file}`, {
                method,
                body:
                  method === "GET"
                    ? undefined
                    : JSON.stringify({ interviewId: ID, synthesisId: ID }),
              }),
              { params: Promise.resolve({ id: ID }) }
            );
            expect(response.status, `${method} ${file}`).toBe(404);
            expect(response.headers.get("Cache-Control")).toBe(
              "private, no-store"
            );
          }
          expect(storeCalls).toEqual([]);
        });
      }
    });
  }
});
