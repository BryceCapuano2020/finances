export const Switch = ({
  label,
  name,
  checked,
  onChange,
}: {
  label: string;
  name?: string;
  checked: boolean;
  onChange: () => void;
}) => (
  <label className="switch">
    <input
      type="checkbox"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      checked={checked}
      onChange={onChange}
    />
    <span className="switch-track" aria-hidden="true" />
    {name}
  </label>
);
