import { X } from "lucide-react";
import { Drawer } from "../../components/Drawer.tsx";
import type { ObjectProps } from "./ObjectView.tsx";

export const CategoryMissing = ({ variant, onClose }: Pick<ObjectProps, "variant" | "onClose">) =>
  variant === "page" ? (
    <div className="empty" role="alert">
      <h1>Category not found</h1>
      <a className="btn ghost" href="#/spending">
        Back to Spending
      </a>
    </div>
  ) : (
    <Drawer label="Category not found" landmark onClose={onClose}>
      <div className="obj obj-panel">
        <header className="obj-head">
          <h2>Category not found</h2>
          <span className="obj-controls">
            <button
              type="button"
              className="btn ghost icon-only"
              aria-label="Close"
              onClick={onClose}
            >
              <X size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </span>
        </header>
      </div>
    </Drawer>
  );
