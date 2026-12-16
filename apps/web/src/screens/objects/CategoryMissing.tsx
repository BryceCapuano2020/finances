import type { ObjectProps } from "./ObjectView.tsx";

export const CategoryMissing = ({ variant, onClose }: Pick<ObjectProps, "variant" | "onClose">) => {
  const Heading = variant === "page" ? "h1" : "h2";
  return (
    <div className="empty" role="alert">
      <Heading>Category not found</Heading>
      {variant === "page" ? (
        <a className="btn ghost" href="#/spending">
          Back to Spending
        </a>
      ) : (
        <button type="button" className="btn ghost" onClick={onClose}>
          Close
        </button>
      )}
    </div>
  );
};
