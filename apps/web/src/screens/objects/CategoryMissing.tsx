import { X } from "lucide-react";
import { Drawer } from "../../components/Drawer.tsx";
import type { ObjectProps } from "./ObjectView.tsx";

const SPENDING = { title: "Category not found", href: "#/spending", room: "Spending" };

export const CategoryMissing = ({
  variant,
  onClose,
  what = SPENDING,
}: Pick<ObjectProps, "variant" | "onClose"> & { what?: typeof SPENDING }) =>
  variant === "page" ? (
    <div className="empty" role="alert">
      <h1>{what.title}</h1>
      <a className="btn ghost" href={what.href}>
        Back to {what.room}
      </a>
    </div>
  ) : (
    <Drawer label={what.title} landmark onClose={onClose}>
      <div className="obj obj-panel">
        <header className="obj-head">
          <h2>{what.title}</h2>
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
