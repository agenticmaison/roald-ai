import type { BusinessFacts, InterviewLocale } from "./prompt";
import type { Coverage, InterviewRecord } from "./record";

export type InterviewStatus =
  | "reading_website"
  | "in_progress"
  | "complete"
  | "abandoned";

export type WebsiteStatus = "pending" | "read" | "unreadable";

export interface Interview {
  activeSeconds: number;
  businessId: string | null;
  completedAt: Date | null;
  coverage: Coverage;
  id: string;
  lastActiveAt: Date;
  locale: InterviewLocale;
  needsWhatsappOrWechat: boolean;
  /** Written and edited before the invitation. Null without a preparation. */
  questionBank: string | null;
  record: InterviewRecord | null;
  recordThroughSequence: number;
  recordVersion: number;
  replyingUntil: Date | null;
  startedAt: Date;
  status: InterviewStatus;
  userId: string | null;
  websiteHost: string | null;
  websiteStatus: WebsiteStatus;
  websiteSummary: string | null;
}

export type MessageRole = "roald" | "user";
export type MessageKind = "opening" | "reply" | "recap" | "answer";

export interface InterviewMessage {
  clientMessageId: string | null;
  content: string;
  createdAt: Date;
  id: string;
  kind: MessageKind;
  role: MessageRole;
  sequence: number;
}

export type EventKind =
  | "opened"
  | "message_sent"
  | "left"
  | "resumed"
  | "completed";

export interface BusinessForInterview extends BusinessFacts {
  id: string;
  ownerUserId: string;
  websiteHost: string | null;
}

export type StartResult =
  | { ok: true; interview: Interview; created: boolean }
  | { ok: false; reason: "taken" };

/** Something the web search found, with the page it came from. */
export interface Finding {
  finding: string;
  url: string;
}

/** What Roald writes before an invitation goes out. */
export interface Preparation {
  findings: Finding[];
  opening: string;
  questionBank: string;
  websiteSummary: string | null;
}

/** What the preparation is doing, in order. */
export type PreparationStep = "reading" | "searching" | "writing";

export interface PreparationStore {
  /** The business to prepare for, or null when there is nothing to prepare. */
  getPreparing(userId: string): Promise<{
    business: BusinessFacts & { websiteHost: string | null };
    locale: InterviewLocale;
  } | null>;
  /** Null: preparing failed. Ignored unless it is still being prepared. */
  savePreparation(
    userId: string,
    preparation: Preparation | null
  ): Promise<boolean>;
  /** Shown to the customer while they wait. */
  setStep(userId: string, step: PreparationStep): Promise<void>;
}

/** Everything the interview needs from the database. */
export interface InterviewStore {
  /** Adds active seconds, capped by the time since the last heartbeat. */
  addActiveTime(interviewId: string, seconds: number): Promise<void>;
  addEvent(interviewId: string, kind: EventKind): Promise<void>;
  /**
   * True once per break: when the interview was last active more than
   * `gapMs` ago. Marks it active, so a second device doesn't recap again.
   */
  claimRecap(interviewId: string, gapMs: number): Promise<boolean>;
  /**
   * Takes the reply lock. False when Roald is already writing a reply for
   * this interview (another tab, a double submit).
   */
  claimReply(interviewId: string, holdMs: number): Promise<boolean>;
  /**
   * Marks the interview complete and enqueues synthesis, in one transaction.
   * False when the record is no longer the version the caller checked, a
   * reply is being written, or the latest answer isn't in the record yet.
   */
  complete(interviewId: string, recordVersion: number): Promise<boolean>;
  getBusiness(businessId: string): Promise<BusinessForInterview | null>;
  getInterview(interviewId: string): Promise<Interview | null>;
  getInterviewForUser(userId: string): Promise<Interview | null>;
  /** Inserts a message with the next sequence. Returns null if the client id was already stored. */
  insertMessage(
    interviewId: string,
    message: {
      clientMessageId?: string | null;
      content: string;
      kind: MessageKind;
      modelUsageId?: string | null;
      role: MessageRole;
    }
  ): Promise<InterviewMessage | null>;
  /** True when another account already holds this host's free interview. */
  isHostTakenByOther(
    websiteHost: string | null,
    userId: string
  ): Promise<boolean>;
  listMessages(interviewId: string): Promise<InterviewMessage[]>;
  releaseReply(interviewId: string): Promise<void>;
  /**
   * Saves a newer record. Ignored (returns false) when the stored record
   * already reflects `throughSequence` or later.
   */
  saveRecord(
    interviewId: string,
    record: InterviewRecord,
    coverage: Coverage,
    throughSequence: number
  ): Promise<boolean>;
  /** Marks the website read finished (summary null: it couldn't be read). */
  saveWebsiteRead(
    interviewId: string,
    summary: string | null
  ): Promise<boolean>;
  /**
   * Starts from what was prepared for the invitation (the opening message is
   * already there), or else enqueues the website read.
   */
  startInterview(
    business: BusinessForInterview,
    userId: string,
    locale: InterviewLocale
  ): Promise<StartResult>;
  touch(interviewId: string): Promise<void>;
}
