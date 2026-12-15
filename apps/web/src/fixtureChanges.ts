import { type ChangeBatch, type ChangeRow, WHOLE_RECORD } from "@finances/core";

const categoryRow = (
  id: string,
  label: string,
  date: string,
  before: string | null,
  after: string,
  amountCents: number,
): ChangeRow => ({
  entity: "transaction",
  entityId: id,
  field: "category_id",
  before,
  after,
  label,
  date,
  amountCents,
});

const venmoRows = (): ChangeRow[] =>
  [
    ["Sam Rivera", 4_500],
    ["Riley Chen", 2_800],
    ["Jordan Lee", 3_200],
    ["Sam Rivera", 4_500],
    ["Riley Chen", 2_800],
    ["Jordan Lee", 3_200],
    ["Sam Rivera", 4_500],
    ["Riley Chen", 2_800],
  ].map(([name, cents], i) =>
    categoryRow(`v${i}`, String(name), `2030-12-0${9 - i}`, null, "restaurants", -Number(cents)),
  );

const streamingRows = (): ChangeRow[] =>
  ["2030-12-09", "2030-11-09", "2030-10-09", "2030-09-09"].map((date, i) =>
    categoryRow(`s${i}`, "StreamBox", date, "shopping", "streaming", -1_599),
  );

const agentRow = (
  id: string,
  label: string,
  before: string,
  after: string,
  amountCents: number,
): ChangeRow => categoryRow(id, label, "2030-12-08", before, after, amountCents);

const sessionBatch = (id: string, at: string, tool: string, rows: ChangeRow[]): ChangeBatch => ({
  id,
  at,
  actor: { kind: "agent", clientId: "agent1", name: "Claude", connectionId: "conn1" },
  connectionId: "conn1",
  sessionId: "s1",
  tool,
  rows,
});

const newLaptop = {
  id: "g4",
  name: "New laptop",
  target_cents: 300_000,
  current_cents: 0,
};

const runBatch = (
  id: string,
  at: string,
  itemId: string,
  added: number,
  updated: number,
  removed: number,
): ChangeBatch => ({
  id: `${id}-b`,
  at,
  actor: { kind: "sync", source: "plaid" },
  connectionId: itemId,
  sessionId: id,
  rows: [],
  counts: { added, updated, removed },
});

const wholeDollarsToggles = (): ChangeBatch[] =>
  ["true", "false", "true", "false", "true"].map((after, i) => ({
    id: `w${5 - i}`,
    at: `2030-12-10T03:0${5 - i}:00Z`,
    actor: { kind: "user" },
    rows: [
      {
        entity: "setting",
        entityId: "preference:whole_dollars",
        field: "value_json",
        before: after === "true" ? "false" : "true",
        after,
        label: "Whole dollars",
      },
    ],
  }));

export const demoChanges = (): ChangeBatch[] => [
  {
    id: "c1",
    at: "2030-12-10T07:41:00Z",
    actor: { kind: "user" },
    rows: [categoryRow("t12", "Cafe Verde", "2030-12-09", "groceries", "restaurants", -4_200)],
  },
  {
    id: "c2",
    at: "2030-12-10T07:40:00Z",
    actor: { kind: "rule", ruleId: "rule1", name: "Venmo dinner" },
    rows: venmoRows(),
  },
  sessionBatch("c8", "2030-12-10T07:12:00Z", "update_transactions", [
    agentRow("a1", "Corner Deli", "shopping", "groceries", -1_850),
    agentRow("a2", "Fresh Market", "shopping", "groceries", -6_400),
  ]),
  sessionBatch("c9", "2030-12-10T07:10:00Z", "update_transactions", [
    agentRow("a3", "Noodle House", "shopping", "restaurants", -2_300),
    agentRow("moved1", "Harbor Grill", "shopping", "restaurants", -5_100),
  ]),
  runBatch("run-a3", "2030-12-10T06:05:00Z", "item1", 14, 2, 1),
  {
    id: "c3",
    at: "2030-12-10T06:02:00Z",
    actor: { kind: "sync", source: "plaid" },
    rows: [],
    counts: { added: 14, updated: 2, removed: 0 },
  },
  runBatch("run-b1", "2030-12-10T06:01:00Z", "item3", 3, 0, 0),
  ...wholeDollarsToggles(),
  runBatch("run-a2", "2030-12-10T00:02:00Z", "item1", 5, 1, 0),
  {
    id: "c4",
    at: "2030-12-09T22:15:00Z",
    actor: { kind: "agent", clientId: "agent1", name: "Claude", connectionId: "conn1" },
    connectionId: "conn1",
    rows: streamingRows(),
  },
  {
    id: "c5",
    at: "2030-12-09T16:13:00Z",
    actor: { kind: "user" },
    undoes: "c6",
    rows: [
      {
        entity: "goal",
        entityId: "g4",
        field: WHOLE_RECORD,
        before: null,
        after: newLaptop,
        label: "New laptop",
      },
    ],
  },
  {
    id: "c6",
    at: "2030-12-09T16:12:00Z",
    actor: { kind: "user" },
    undoneBy: "c5",
    rows: [
      {
        entity: "goal",
        entityId: "g4",
        field: WHOLE_RECORD,
        before: newLaptop,
        after: null,
        label: "New laptop",
      },
    ],
  },
  {
    id: "c7",
    at: "2030-12-09T09:05:00Z",
    actor: { kind: "user" },
    rows: [
      {
        entity: "budget_line",
        entityId: "2030-12|groceries",
        field: "planned_cents",
        before: 40_000,
        after: 45_000,
        label: "Groceries",
        date: "2030-12",
      },
    ],
  },
  runBatch("run-m1", "2030-12-09T06:02:00Z", "item7", 9, 1, 2),
];

export const changedSince = (row: ChangeRow): boolean => row.entityId.startsWith("moved");

const savedRow = (id: string, name: string, before: number, after: number): ChangeRow => ({
  entity: "goal",
  entityId: id,
  field: "current_cents",
  before,
  after,
  label: name,
});

const savedHistory = (id: string, name: string, months: string[], saved: number[]): ChangeBatch[] =>
  months.map((month, i) => ({
    id: `saved-${id}-${month}`,
    at: `${month}-05T09:00:00Z`,
    actor: { kind: "user" },
    rows: [savedRow(id, name, saved[i - 1] ?? 0, saved[i] ?? 0)],
  }));

const MONTHS = [
  "2030-01",
  "2030-02",
  "2030-03",
  "2030-04",
  "2030-05",
  "2030-06",
  "2030-07",
  "2030-08",
  "2030-09",
  "2030-10",
  "2030-11",
  "2030-12",
];

const BEHIND = [
  1_240_000, 1_300_000, 1_345_000, 1_395_000, 1_430_000, 1_480_000, 1_520_000, 1_555_000, 1_600_000,
  1_635_000, 1_660_000, 1_680_000,
];

const AHEAD = [
  240_000, 395_000, 560_000, 690_000, 860_000, 1_020_000, 1_180_000, 1_330_000, 1_490_000,
  1_640_000, 1_800_000, 1_950_000,
];

const goalCreated = (id: string, name: string, at: string, targetCents: number): ChangeBatch => ({
  id: `created-${id}`,
  at,
  actor: { kind: "user" },
  rows: [
    {
      entity: "goal",
      entityId: id,
      field: WHOLE_RECORD,
      before: null,
      after: { id, name, target_cents: targetCents },
      label: name,
    },
  ],
});

const TRIP_MONTHS = MONTHS.slice(5);

const TRIP_BEHIND = [15_000, 30_000, 45_000, 60_000, 75_000, 85_000, 110_000];

const marketRows = (): ChangeRow[] =>
  ["2030-12-09", "2030-11-06"].map((date, i) => ({
    ...categoryRow(`m${i}`, "Corner Market", date, "shopping", "groceries", -5_400),
  }));

export const demoObjectChanges = (): ChangeBatch[] => [
  ...savedHistory("g1", "Emergency fund", MONTHS, BEHIND),
  ...savedHistory("g2", "Trip fund", TRIP_MONTHS, TRIP_BEHIND),
  ...savedHistory("g3", "Down payment", MONTHS, AHEAD),
  goalCreated("g1", "Emergency fund", "2030-01-02T09:00:00Z", 2_400_000),
  goalCreated("g2", "Trip fund", "2030-06-02T09:00:00Z", 400_000),
  goalCreated("g3", "Down payment", "2030-01-03T09:00:00Z", 6_000_000),
  goalCreated("g4", "New laptop", "2030-12-01T09:00:00Z", 300_000),
  {
    id: "market1",
    at: "2030-12-09T18:20:00Z",
    actor: { kind: "user" },
    rows: marketRows().slice(0, 1),
  },
  {
    id: "market2",
    at: "2030-11-06T18:20:00Z",
    actor: { kind: "rule", ruleId: "rule7", name: "Corner Market" },
    rows: marketRows().slice(1),
  },
];
