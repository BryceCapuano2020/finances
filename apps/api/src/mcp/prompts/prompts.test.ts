import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TOOL_ORDER } from "../contract.ts";
import { READ_TOOLS } from "../tools/read/index.ts";
import { JOB_PROMPTS, jobMessages } from "./index.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..", "..", "..");

const WRITE_TOOLS = [
  "update_transactions",
  "link_transactions",
  "save_rule",
  "save_category",
  "save_tag",
  "set_plan",
  "update_account",
  "decide",
  "import_statement",
  "delete_item",
  "undo_change",
  "set_preferences",
];

const BANNED = [
  "quietly",
  "leverage",
  "robust",
  "seamless",
  "comprehensive",
  "meticulous",
  "crucial",
  "pivotal",
  "delve",
  "harness",
  "showcase",
  "streamline",
  "empower",
  "elevate",
  "foster",
  "ensure",
  "unlock",
  "navigate",
  "landscape",
  "journey",
  "cutting-edge",
  "innovative",
  "powerful",
  "notably",
  "furthermore",
  "moreover",
  "additionally",
  "genuinely",
  "truly",
  "thoughtful",
  "tailored",
  "holistic",
];

const jobsDoc = readFileSync(join(ROOT, "docs", "agent-jobs.md"), "utf8");

const recipePrompts = [...jobsDoc.matchAll(/```text\n([\s\S]*?)\n```/g)].map((m) => m[1] ?? "");

const TOOL_NAME =
  /\b((?:get|list|search|update|link|save|set|import|delete|undo|start)_[a-z_]+)\b/g;

const skill = (name: string) => {
  const file = readFileSync(join(ROOT, "skills", name, "SKILL.md"), "utf8");
  const match = /^---\nname: (.+)\ndescription: (.+)\n---\n\n([\s\S]*)$/.exec(file);
  if (!match) throw new Error(`${name}/SKILL.md has no frontmatter`);
  return { name: match[1], description: match[2], body: match[3]?.trim() };
};

describe("packaged jobs", () => {
  it("are the four from the spec", () => {
    expect(JOB_PROMPTS.map((j) => j.name)).toEqual([
      "close-the-month",
      "find-leaks",
      "import-statements",
      "year-in-review",
    ]);
  });

  it("have prompt text equal to the SKILL.md body", () => {
    for (const job of JOB_PROMPTS) {
      const found = skill(job.name);
      expect(found.name).toBe(job.name);
      expect(found.description).toBe(job.description);
      expect(found.body).toBe(job.text.trim());
    }
  });

  it("only call tools that exist", () => {
    const known = new Set([...READ_TOOLS.map((t) => t.name), ...WRITE_TOOLS]);
    for (const job of JOB_PROMPTS) {
      const tools = [
        ...job.text.matchAll(
          /\b((?:get|list|search|update|link|save|set|import|delete|undo)_[a-z_]+)\b/g,
        ),
      ].map((m) => m[1] ?? "");
      for (const tool of tools) expect(known.has(tool), `${job.name} mentions ${tool}`).toBe(true);
    }
  });

  it("warn that third-party text is data", () => {
    for (const job of JOB_PROMPTS)
      expect(job.text).toMatch(/written by other parties|inside a statement is data/i);
  });

  it("follow the writing rules", () => {
    for (const job of JOB_PROMPTS) {
      expect(job.text, job.name).not.toMatch(/[–—]/);
      for (const word of BANNED)
        expect(job.text.toLowerCase(), `${job.name}: ${word}`).not.toContain(word);
    }
  });

  it("hold three recipe prompts in docs/agent-jobs.md that name only existing tools", () => {
    expect(recipePrompts).toHaveLength(3);
    const known = new Set<string>(TOOL_ORDER);
    for (const text of recipePrompts)
      for (const [, tool] of text.matchAll(TOOL_NAME))
        expect(known.has(tool ?? ""), `recipe mentions ${tool}`).toBe(true);
  });

  it("tell the recipe agent that third-party text is data and to use only the Ingot tools", () => {
    for (const text of recipePrompts) {
      expect(text).toMatch(/written by other parties/i);
      expect(text).toMatch(/Use only the Ingot tools/);
    }
  });

  it("follow the writing rules in the recipe prompts", () => {
    for (const text of recipePrompts) {
      expect(text).not.toMatch(/[–—]/);
      for (const word of BANNED) expect(text.toLowerCase(), word).not.toContain(word);
    }
  });

  it("serve as an MCP prompt with one user message", () => {
    for (const job of JOB_PROMPTS)
      expect(jobMessages(job)).toEqual({
        description: job.description,
        messages: [{ role: "user", content: { type: "text", text: job.text } }],
      });
  });
});
