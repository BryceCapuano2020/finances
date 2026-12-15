import { type ElementType, useRef } from "react";
import { useFitText } from "../hooks/useFitText.ts";

export const FitText = ({
  text,
  as: Tag = "span",
  className = "",
  tabIndex,
}: {
  text: string;
  as?: ElementType;
  className?: string;
  tabIndex?: number;
}) => {
  const ref = useRef<HTMLElement>(null);
  useFitText(ref, text);
  return (
    <Tag ref={ref} className={`fit-text ${className}`} tabIndex={tabIndex}>
      {text}
    </Tag>
  );
};
