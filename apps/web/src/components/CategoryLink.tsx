import type { IsoMonth } from "@finances/core";
import type { MouseEvent, ReactNode } from "react";
import { useOpenObject } from "../hooks/useOpenObject.ts";
import { categoryHref } from "../lib/hashRoute.ts";
import { action } from "../telemetry/action.ts";

export const CategoryLink = ({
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
    open({ kind: "category", id }, undefined, month);
  };
  return (
    <a
      {...(className ? { className } : {})}
      href={`${categoryHref(id)}?month=${month}`}
      data-open-category={id}
      {...action("category.open")}
      onClick={onClick}
    >
      {children}
    </a>
  );
};
