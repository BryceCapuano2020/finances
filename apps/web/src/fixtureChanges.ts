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

const tripFund = {
  id: "g2",
  name: "Trip fund",
  target_cents: 240_000,
  current_cents: 90_000,
};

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
  {
    id: "c3",
    at: "2030-12-10T06:02:00Z",
    actor: { kind: "sync", source: "plaid" },
    rows: [],
    counts: { added: 14, updated: 2, removed: 0 },
  },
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
        entityId: "g2",
        field: WHOLE_RECORD,
        before: null,
        after: tripFund,
        label: "Trip fund",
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
        entityId: "g2",
        field: WHOLE_RECORD,
        before: tripFund,
        after: null,
        label: "Trip fund",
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
];

export const changedSince = (row: ChangeRow): boolean => row.entityId.startsWith("moved");
