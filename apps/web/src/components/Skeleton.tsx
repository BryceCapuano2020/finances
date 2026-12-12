import { useEffect, useState } from "react";

const DELAY_MS = 150;

export const Skeleton = () => {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!shown) return null;
  return (
    <div className="skeleton" aria-hidden="true">
      <div className="skeleton-bar wide" />
      <div className="skeleton-bar hero" />
      <div className="skeleton-block" />
      <div className="skeleton-bar" />
      <div className="skeleton-bar" />
      <div className="skeleton-bar short" />
    </div>
  );
};
