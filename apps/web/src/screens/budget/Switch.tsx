export const Switch = ({
  label,
  name,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  name?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}) => (
  <label className="switch">
    <input
      type="checkbox"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      checked={checked}
      disabled={disabled}
      onChange={onChange}
    />
    <span className="switch-track" aria-hidden="true" />
    {name}
  </label>
);
