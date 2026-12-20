import type { IsoMonth } from "@finances/core";
import type { MouseEvent, ReactNode } from "react";
import { useOpenObject } from "../hooks/useOpenObject.ts";
import { objectPath } from "../lib/hashRoute.ts";
import { action } from "../telemetry/action.ts";

export const BillLink = ({
  id,
  month,
  className,
  children,
}: {
  id: string;
  month: IsoMonth;
  className?: string;
  children: ReactNode;
}) => {
  const open = useOpenObject();
  const onClick = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    open({ kind: "bill", id }, undefined, month);
  };
  return (
    <a
      className={className ?? "tx-link"}
      href={`#${objectPath({ kind: "bill", id })}?month=${month}`}
      data-open-bill={id}
      {...action("bill.open")}
      onClick={onClick}
    >
      {children}
    </a>
  );
};
