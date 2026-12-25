import { Check } from "lucide-react";
import { useData } from "../../data.tsx";
import { dateInputLabel, shortDate } from "../../lib/dates.ts";
import { formatDollars } from "../../lib/format.ts";
import type { replacementView } from "../../lib/plaidReview.ts";

type Card = ReturnType<typeof replacementView>["cards"][number];

const Amount = ({ cents }: { cents: number | null }) => (
  <span className="px-amt">{cents === null ? "-" : formatDollars(cents)}</span>
);

const Line = ({
  name,
  note,
  cents,
  checked,
  disabled,
  onChange,
}: {
  name: string;
  note?: string | undefined;
  cents: number | null;
  checked: boolean;
  disabled: boolean;
  onChange: () => void;
}) => (
  <label className="px-line">
    <input type="checkbox" checked={checked} disabled={disabled} onChange={onChange} />
    <span>
      {name}
      {note ? <span className="px-label">{note}</span> : null}
    </span>
    <Amount cents={cents} />
  </label>
);

const Choice = ({
  name,
  label,
  checked,
  onChange,
}: {
  name: string;
  label: string;
  checked: boolean;
  onChange: () => void;
}) => (
  <label className="px-opt">
    <input type="radio" name={name} checked={checked} onChange={onChange} />
    {checked ? <Check aria-hidden="true" strokeWidth={2} /> : null}
    {label}
  </label>
);

export const ReplacedBy = ({
  whole,
  onPart,
  onNone,
  onAll,
}: {
  whole: Card;
  onPart: (account: string) => void;
  onNone: () => void;
  onAll: (all: boolean) => void;
}) => {
  const { today } = useData();
  return (
    <section className="px-acct" aria-label={`${whole.name} replaced by`}>
      <div className="px-line px-whole">
        <span>
          <b>{whole.name}</b>
          {whole.since ? (
            <span className="px-label">Since {dateInputLabel(whole.since)}</span>
          ) : null}
        </span>
        <Amount cents={whole.totalCents} />
      </div>
      <div className="px-match">
        <div className="px-label">Replaced by</div>
        {whole.counted.map((a) => (
          <div key={a.name} className="px-line">
            <span>
              {a.name}
              <span className="px-label">Since {shortDate(a.on)}</span>
            </span>
            <Amount cents={a.cents} />
          </div>
        ))}
        {whole.lines.map((a) => (
          <Line
            key={a.id}
            name={a.name}
            note={a.cents === null ? "Waiting for the bank" : undefined}
            cents={a.cents}
            checked={a.checked}
            disabled={a.cents === null || a.elsewhere}
            onChange={() => onPart(a.id)}
          />
        ))}
        <label className="px-line">
          <input type="checkbox" checked={whole.none} onChange={onNone} />
          <span>None of these</span>
        </label>
      </div>
      <div className="px-line px-left">
        <span>
          Left
          {whole.removed && whole.leftCents > 0 ? (
            <span className="px-label">Removed on {shortDate(today)}</span>
          ) : null}
        </span>
        <Amount cents={whole.leftCents} />
      </div>
      {whole.ask ? (
        <div className="px-match px-opts" role="radiogroup" aria-label={`Left of ${whole.name}`}>
          <Choice
            name={`left-${whole.id}`}
            label="More to come"
            checked={!whole.all}
            onChange={() => onAll(false)}
          />
          <Choice
            name={`left-${whole.id}`}
            label="That was all"
            checked={whole.all}
            onChange={() => onAll(true)}
          />
        </div>
      ) : null}
    </section>
  );
};

export const NetWorth = ({ now, after }: { now: number; after: number }) => (
  <section className="px-acct" aria-label="Net worth">
    <b>Net worth</b>
    <div className="px-figs">
      <div className="px-fig">
        <div className="px-label">Now</div>
        <div className="v">{formatDollars(now)}</div>
      </div>
      <div className="px-fig">
        <div className="px-label">After</div>
        <div className="v">{formatDollars(after)}</div>
      </div>
    </div>
  </section>
);
