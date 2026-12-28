import { replacedShownCents } from "@finances/core";
import { useData } from "../../data.tsx";
import { formatDollars, viewOptions } from "../../lib/format.ts";
import { type holdNote, type replacementView, rowDate } from "../../lib/plaidReview.ts";

type Card = ReturnType<typeof replacementView>["cards"][number];

const Sum = ({ label, cents }: { label: string; cents: number }) => (
  <div className="px-fig">
    <div className="px-label">{label}</div>
    <div className="v">{formatDollars(cents)}</div>
  </div>
);

const Choice = ({
  name,
  title,
  line,
  checked,
  disabled,
  className = "",
  onChange,
}: {
  name: string;
  title: string;
  line: string;
  checked: boolean;
  disabled?: boolean;
  className?: string;
  onChange: () => void;
}) => (
  <label className={`px-choice ${className}`.trim()}>
    <input type="radio" name={name} checked={checked} disabled={disabled} onChange={onChange} />
    <span>
      <b>{title}</b>
      <span className="px-label">{line}</span>
    </span>
  </label>
);

export const ReplacedBy = ({
  whole,
  note,
  onAll,
}: {
  whole: Card;
  note: ReturnType<typeof holdNote>;
  onAll: (all: boolean) => void;
}) => {
  const { today } = useData();
  const left = formatDollars(whole.leftCents);
  return (
    <section className="px-acct px-old" aria-label={`${whole.name} not replaced`}>
      <b>{whole.name}</b>
      <div className="px-sums">
        <Sum
          label={whole.asOf ? `Balance ${rowDate(whole.asOf, today)}` : "Balance"}
          cents={whole.totalCents}
        />
        <Sum label="Replaced" cents={replacedShownCents(whole, viewOptions().whole)} />
        <Sum label="Not replaced" cents={whole.leftCents} />
      </div>
      <div className="px-choices" role="radiogroup" aria-label={`Left of ${whole.name}`}>
        <Choice
          name={`left-${whole.id}`}
          title={`Keep ${left}`}
          line="More accounts to link"
          checked={!whole.all}
          onChange={() => onAll(false)}
        />
        <Choice
          name={`left-${whole.id}`}
          title={`Remove ${left}`}
          line="Nothing more to link"
          className="remove"
          checked={whole.all}
          disabled={whole.held}
          onChange={() => onAll(true)}
        />
      </div>
      {note ? (
        <div className="px-label px-why">
          <a href={`#/settings/connections/review?item=${encodeURIComponent(note.itemId)}`}>
            {note.name}
          </a>
          {note.rest}
        </div>
      ) : null}
    </section>
  );
};
