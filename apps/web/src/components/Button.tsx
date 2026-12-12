import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost";

export const Button = ({
  variant = "secondary",
  className = "",
  type = "button",
  ...rest
}: { variant?: Variant } & ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button
    type={type}
    className={`btn ${variant === "secondary" ? "" : variant} ${className}`.trim()}
    {...rest}
  />
);
