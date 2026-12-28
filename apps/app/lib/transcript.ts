import type { InterviewMessage } from "@repo/interview/types";
import type { Person } from "@repo/ops/people";
import { givenAnswers } from "./answers";
import { contactOf, titleOf } from "./person";

type Transcript = Pick<
  Person,
  | "businessName"
  | "contactName"
  | "email"
  | "interviewStatus"
  | "role"
  | "roleOther"
> & { readonly messages: readonly InterviewMessage[] };

/** The question that is still waiting for an answer, if there is one. */
export const openQuestion = ({
  interviewStatus,
  messages,
}: Pick<Transcript, "interviewStatus" | "messages">): string | null => {
  const last = messages.at(-1);
  return last?.role === "roald" && interviewStatus !== "complete"
    ? last.content
    : null;
};

/** The whole interview as plain text. */
export const transcriptOf = (person: Transcript): string => {
  const open = openQuestion(person);
  return [
    [titleOf(person), contactOf(person)].filter(Boolean).join("\n"),
    ...givenAnswers(person.messages).map(
      ({ answer, question }) => `Question\n${question}\n\nAnswer\n${answer}`
    ),
    ...(open ? [`Question\n${open}`] : []),
  ]
    .join("\n\n\n")
    .concat("\n");
};

/** A file name that is safe in a header: letters, numbers and dashes only. */
export const transcriptName = (person: Transcript): string => {
  const words = titleOf(person)
    .toLowerCase()
    .match(/[a-z0-9]+/g);
  return `${[...(words ?? []), "interview"].join("-")}.txt`;
};
