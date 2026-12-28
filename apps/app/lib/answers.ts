import type { InterviewMessage } from "@repo/interview/types";

export interface GivenAnswer {
  readonly answer: string;
  readonly id: string;
  readonly question: string;
}

/** Each answer with the question it was given to, in order. */
export const givenAnswers = (
  messages: readonly Pick<InterviewMessage, "content" | "id" | "role">[]
): GivenAnswer[] => {
  const answers: GivenAnswer[] = [];
  let question = "";
  for (const message of messages) {
    if (message.role === "interviewer") {
      question = message.content;
    } else {
      answers.push({ answer: message.content, id: message.id, question });
    }
  }
  return answers;
};
