import type { ComponentPropsWithoutRef, MouseEvent } from "react";
import { useOpenObject } from "../hooks/useOpenObject.ts";
import { objectPath } from "../lib/hashRoute.ts";
import { action } from "../telemetry/action.ts";

export const AccountLink = ({ id, ...rest }: ComponentPropsWithoutRef<"a"> & { id: string }) => {
  const open = useOpenObject();
  const onClick = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    open({ kind: "account", id });
  };
  return (
    <a
      {...rest}
      href={`#${objectPath({ kind: "account", id })}`}
      {...action("account.open")}
      onClick={onClick}
    />
  );
};
