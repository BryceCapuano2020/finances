import { execFileSync } from "node:child_process";
import { type SpeedFinding, speedFindings } from "../packages/core/src/telemetry/speed.ts";

const dry = process.argv.includes("--dry-run");
const token = process.env.CLOUDFLARE_ANALYTICS_TOKEN;
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!token || !account) {
  console.error("Set CLOUDFLARE_ANALYTICS_TOKEN and CLOUDFLARE_ACCOUNT_ID.");
  process.exit(2);
}

const sql = `SELECT blob3 AS action,
  quantileExactWeighted(0.75)(double7, _sample_interval) AS p75,
  sum(_sample_interval) AS samples
FROM ingot_metrics
WHERE blob2 = 'action' AND timestamp > NOW() - INTERVAL '1' DAY
GROUP BY action
FORMAT JSON`;

const res = await fetch(
  `https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`,
  { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: sql },
);
if (!res.ok) throw new Error(`Analytics Engine answered ${res.status}: ${await res.text()}`);
const { data } = (await res.json()) as {
  data: { action: string; p75: number | string; samples: number | string }[];
};
const { over, under } = speedFindings(
  data.map((r) => ({ action: r.action, p75: Number(r.p75), samples: Number(r.samples) })),
);

const gh = (...args: string[]) => execFileSync("gh", ["api", ...args], { encoding: "utf8" });
const marker = (action: string) => `<!-- speed-report:${action} -->`;
const open = JSON.parse(gh("repos/{owner}/{repo}/issues?state=open&labels=perf&per_page=100")) as {
  number: number;
  body: string | null;
}[];
const issueFor = (action: string) => open.find((i) => i.body?.includes(marker(action)));
const day = new Date().toISOString().slice(0, 10);
const line = (f: SpeedFinding) =>
  `${day}: real users' p75 settled time is ${f.p75Ms} ms over ${f.samples} actions. Limit ${f.limitMs} ms.`;
const write = (what: string, ...args: string[]) => {
  console.log(dry ? `Would ${what}` : what);
  if (!dry) gh("-X", "POST", ...args);
};

for (const f of over) {
  const issue = issueFor(f.action);
  if (issue) {
    write(
      `comment on #${issue.number}: ${line(f)}`,
      `repos/{owner}/{repo}/issues/${issue.number}/comments`,
      "-f",
      `body=${line(f)}`,
    );
    continue;
  }
  const body = `${line(f)}

Make \`${f.action}\` faster in the app. Its limit comes from its tier in packages/core/src/telemetry/tiers.ts. Do not change a test or a limit to close this.

The nightly speed report adds the day's reading here and closes this issue once p75 is back under the limit.

${marker(f.action)}`;
  write(
    `open an issue for ${f.action}: ${line(f)}`,
    "repos/{owner}/{repo}/issues",
    "-f",
    `title=perf: ${f.action} is over its ${f.limitMs} ms limit for real users`,
    "-f",
    `body=${body}`,
    "-f",
    "labels[]=perf",
  );
}

for (const f of under) {
  const issue = issueFor(f.action);
  if (!issue) continue;
  write(
    `close #${issue.number}: ${line(f)}`,
    `repos/{owner}/{repo}/issues/${issue.number}/comments`,
    "-f",
    `body=${line(f)} Back under the limit.`,
  );
  if (!dry) gh("-X", "PATCH", `repos/{owner}/{repo}/issues/${issue.number}`, "-f", "state=closed");
}

console.log(
  `Speed report ${day}: ${over.length} over, ${under.length} under, ${data.length} actions seen.`,
);
