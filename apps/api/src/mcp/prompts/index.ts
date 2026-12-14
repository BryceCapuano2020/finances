import { closeTheMonth } from "./close-the-month.ts";
import { findLeaks } from "./find-leaks.ts";
import { importStatements } from "./import-statements.ts";
import { yearInReview } from "./year-in-review.ts";

export interface JobPrompt {
  name: string;
  title: string;
  description: string;
  text: string;
}

export const JOB_PROMPTS: readonly JobPrompt[] = [
  closeTheMonth,
  findLeaks,
  importStatements,
  yearInReview,
];

export const jobMessages = (job: JobPrompt) => ({
  description: job.description,
  messages: [{ role: "user" as const, content: { type: "text" as const, text: job.text } }],
});
