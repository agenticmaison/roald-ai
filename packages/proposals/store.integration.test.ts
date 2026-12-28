import { randomBytes } from "node:crypto";
import { runMigrations } from "@repo/database/runner.ts";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type BookingEvent, recordBooking } from "./calls";
import { upload } from "./fixtures";
import { createPgProposalsStore, type ProposalsStore } from "./store";
import { readUpload } from "./upload";

// The draft, Sean's edits and sending, against local Postgres. Runs only when
// DATABASE_URL points at this machine. Uses a throwaway database next to it
// and drops it afterwards.
const url = process.env.DATABASE_URL;
const isLocal =
  url !== undefined &&
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);

const DAY_MS = 24 * 60 * 60 * 1000;

describe.skipIf(!isLocal)("proposals against local Postgres", () => {
  const name = `maison_test_${randomBytes(4).toString("hex")}`;
  const admin = new Client({ connectionString: url });
  let pool: Pool;
  let store: ProposalsStore;

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE ${name}`);
    const testUrl = new URL(url as string);
    testUrl.pathname = `/${name}`;
    pool = new Pool({ connectionString: testUrl.toString() });
    const client = await pool.connect();
    try {
      await runMigrations(client);
    } finally {
      client.release();
    }
    store = createPgProposalsStore(pool);
  });

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.end();
  });

  let people = 0;
  const interviewed = async (status = "complete"): Promise<string> => {
    people += 1;
    const { rows } = await pool.query<{ id: string }>(
      `WITH account AS (
         INSERT INTO "user" ("id", "name", "email", "emailVerified")
         VALUES (gen_random_uuid()::text, '', $1, true) RETURNING "id"
       ), business AS (
         INSERT INTO businesses (owner_user_id, name, website, website_host, locale, time_zone)
         SELECT id, 'Acme', 'https://acme.example', $1, 'en', 'Asia/Taipei' FROM account
         RETURNING id, owner_user_id
       ), invite AS (
         INSERT INTO invites (user_id, findings)
         SELECT id, '[{"finding": "Two branches", "url": "https://example.com"}]' FROM account
       )
       INSERT INTO interviews (user_id, business_id, website_host, status, completed_at, locale, website_summary)
       SELECT owner_user_id, id, $1, $2, CASE WHEN $2 = 'complete' THEN now() END, 'en', 'They sell tools.'
         FROM business RETURNING id`,
      [`p${people}@example.com`, status]
    );
    return rows[0]?.id as string;
  };

  const draft = (interviewId: string) => {
    const read = readUpload(JSON.stringify(upload(interviewId)), {
      interviewId,
      locale: "en",
    });
    if (!read.ok) {
      throw new Error(read.message);
    }
    return read;
  };

  it("knows a finished interview, and no other", async () => {
    expect(await store.findings(await interviewed())).toMatchObject({
      business: { name: "Acme", website: "https://acme.example" },
      findings: [{ finding: "Two branches" }],
      websiteSummary: "They sell tools.",
    });
    const unfinished = await interviewed("in_progress");
    expect(await store.findings(unfinished)).toBeNull();
    expect(await store.replace(unfinished, draft(unfinished))).toBe(false);
  });

  it("saves edits to the version Sean has, and only that one", async () => {
    const id = await interviewed();
    const { notes, shown } = draft(id);
    expect(await store.replace(id, { notes, shown })).toBe(true);
    expect(await store.get(id)).toMatchObject({ version: 1, sentAt: null });

    const edited = { ...shown, pick: 0 } as const;
    const results = await Promise.all([
      store.save(id, 1, edited),
      store.save(id, 1, edited),
    ]);
    expect(results.filter(Boolean)).toMatchObject([{ version: 2 }]);

    // Uploading again replaces the draft, and an old page can't undo it.
    expect(await store.replace(id, { notes, shown })).toBe(true);
    expect(await store.save(id, 2, edited)).toBeNull();
    expect(await store.get(id)).toMatchObject({ version: 3, shown, notes });
  });

  it("shows the customer nothing until it is sent, and never the notes", async () => {
    const id = await interviewed();
    await store.replace(id, draft(id));
    expect(await store.sent(id)).toBeNull();

    const email = vi.fn(async () => undefined);
    expect(await store.send(id, 1, email)).toBe("sent");
    const sent = await store.sent(id);
    expect(Object.keys(sent ?? {}).sort()).toEqual([
      "call",
      "offerEndsAt",
      "shown",
      "timeZone",
    ]);
    expect(JSON.stringify(sent)).not.toContain("PRIVATE");
  });

  it("sends once, for 24 hours, and changes nothing after that", async () => {
    const id = await interviewed();
    const { notes, shown } = draft(id);
    await store.replace(id, { notes, shown });
    const email = vi.fn(async (_to: unknown, _ends: Date) => undefined);

    expect(await store.send(id, 9, email)).toBe("changed");
    const outcomes = await Promise.all([
      store.send(id, 1, email),
      store.send(id, 1, email),
    ]);
    expect(outcomes.sort()).toEqual(["changed", "sent"]);
    expect(email).toHaveBeenCalledTimes(1);
    const { offerEndsAt, sentAt } = (await store.get(id)) ?? {};
    expect((offerEndsAt?.getTime() ?? 0) - (sentAt?.getTime() ?? 0)).toBe(
      DAY_MS
    );
    expect(email).toHaveBeenCalledWith(
      {
        email: `p${people}@example.com`,
        locale: "en",
        timeZone: "Asia/Taipei",
      },
      offerEndsAt
    );

    expect(await store.save(id, 1, shown)).toBeNull();
    expect(await store.replace(id, { notes, shown })).toBe(false);
  });

  it("stays unsent when the email fails", async () => {
    const id = await interviewed();
    await store.replace(id, draft(id));
    await expect(
      store.send(id, 1, () => Promise.reject(new Error("mail down")))
    ).rejects.toThrow("mail down");
    expect(await store.sent(id)).toBeNull();
    expect(await store.get(id)).toMatchObject({ sentAt: null, version: 1 });
  });

  it("has nobody to send to without proposals or an account", async () => {
    const id = await interviewed();
    const email = vi.fn(async () => undefined);
    expect(await store.send(id, 1, email)).toBe("not_found");
    await store.replace(id, draft(id));
    await pool.query("UPDATE interviews SET user_id = NULL WHERE id = $1", [
      id,
    ]);
    expect(await store.send(id, 1, email)).toBe("not_found");
    expect(email).not.toHaveBeenCalled();
  });

  /** Sent proposals, and news from Cal.com, minutes after the 24 hours end. */
  const offered = async () => {
    const id = await interviewed();
    await store.replace(id, draft(id));
    await store.send(id, 1, async () => undefined);
    const ends = (await store.sent(id))?.offerEndsAt.getTime() ?? 0;
    const tell = (after: number, event: Partial<BookingEvent> = {}) => {
      const startsAt = new Date(ends + 7 * DAY_MS);
      return recordBooking(pool, {
        at: new Date(ends + after * 60_000),
        bookingUid: `${id}-1`,
        endsAt: new Date(startsAt.getTime() + 30 * 60_000),
        interviewId: id,
        kind: "booked",
        replaces: null,
        startsAt,
        videoUrl: "https://app.cal.com/video/abc",
        ...event,
      });
    };
    const call = async () => (await store.sent(id))?.call;
    return { call, ends, id, tell };
  };

  it("keeps the 50% off for a booking just before the 24 hours end", async () => {
    const { call, ends, tell } = await offered();
    expect(await call()).toBeNull();
    expect(await tell(-1 / 60_000)).toBe(true);
    expect(await call()).toMatchObject({
      saved: true,
      startsAt: new Date(ends + 7 * DAY_MS),
    });

    const late = await offered();
    await late.tell(0);
    expect(await late.call()).toMatchObject({ saved: false });
  });

  it("keeps it when the time changes, whenever that is", async () => {
    const { call, ends, id, tell } = await offered();
    await tell(-10);
    const startsAt = new Date(ends + 3 * DAY_MS);
    const moved = {
      bookingUid: `${id}-2`,
      endsAt: new Date(startsAt.getTime() + 30 * 60_000),
      // Moved from Cal.com's own email.
      interviewId: null,
      kind: "moved",
      replaces: `${id}-1`,
      startsAt,
    } as const;
    expect(await tell(600, moved)).toBe(true);
    const now = { bookingUid: `${id}-2`, saved: true, startsAt };
    expect(await call()).toMatchObject(now);

    // The same news twice, or the first news late, changes nothing.
    expect(await tell(600, moved)).toBe(false);
    expect(await tell(-10)).toBe(false);
    expect(await call()).toMatchObject(now);
  });

  it("forgets a cancelled call, and counts a new one from then", async () => {
    const { call, id, tell } = await offered();
    await tell(-10);
    expect(await tell(-5, { kind: "cancelled" })).toBe(true);
    expect(await call()).toBeNull();
    await tell(5, { bookingUid: `${id}-2` });
    expect(await call()).toMatchObject({ saved: false });
  });

  it("books nothing for an interview without sent proposals", async () => {
    const { tell } = await offered();
    const id = await interviewed();
    await store.replace(id, draft(id));
    expect(await tell(-10, { interviewId: id })).toBe(false);
    expect(await tell(-10, { interviewId: null })).toBe(false);
  });
});
