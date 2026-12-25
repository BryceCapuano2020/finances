import { Check } from "lucide-react";
import type { replaceable } from "../../lib/plaidReview.ts";

const Tick = ({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}) => (
  <label className="px-opt">
    <input type="checkbox" checked={checked} disabled={disabled} onChange={onChange} />
    {checked ? <Check aria-hidden="true" strokeWidth={2} /> : null}
    {label}
  </label>
);

export const ReplacedBy = ({
  whole,
  onPart,
  onFinished,
}: {
  whole: ReturnType<typeof replaceable>[number];
  onPart: (account: string) => void;
  onFinished: () => void;
}) => (
  <section className="px-acct" aria-label={`${whole.name} replaced by`}>
    <div className="px-ahead">
      <b>{whole.name}</b>
    </div>
    <div className="px-match">
      <div className="px-label">Replaced by</div>
      <div className="px-opts">
        {whole.accounts.map((a) => (
          <Tick
            key={a.id}
            label={a.waits ? `${a.name}, no balance yet` : a.name}
            checked={a.checked}
            disabled={a.waits}
            onChange={() => onPart(a.id)}
          />
        ))}
      </div>
    </div>
    {whole.accounts.some((a) => a.checked) ? (
      <div className="px-match px-opts">
        <Tick label="That was all of it" checked={whole.finished} onChange={onFinished} />
      </div>
    ) : null}
  </section>
);
