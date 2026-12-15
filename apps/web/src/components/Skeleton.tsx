import { keepSkeletonRef } from "./RouteStage.tsx";

export const Skeleton = () => (
  <div className="skeleton" aria-hidden="true" ref={keepSkeletonRef}>
    <div className="skeleton-bar wide" />
    <div className="skeleton-block" />
    <div className="skeleton-block short" />
  </div>
);
