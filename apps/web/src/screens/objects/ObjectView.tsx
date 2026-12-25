import { needsHistory, parsePeriod } from "@finances/core";
import { X } from "lucide-react";
import { Drawer } from "../../components/Drawer.tsx";
import { History, HistoryWait } from "../../components/History.tsx";
import { useData } from "../../data.tsx";
import { type ObjectTarget, objectOfPath, panelKey, panelObject } from "../../lib/hashRoute.ts";
import { coreSnapshot } from "../../lib/merchant.ts";
import { back, setParams, useLocation, useParam } from "../../router.ts";
import { AccountObject } from "./AccountObject.tsx";
import { BillObject } from "./BillObject.tsx";
import { CategoryObject } from "./CategoryObject.tsx";
import { MerchantObject } from "./MerchantObject.tsx";
import { PersonObject } from "./PersonObject.tsx";
import { RuleObject } from "./RuleObject.tsx";

export interface ObjectProps {
  id: string;
  variant: "panel" | "page";
  onClose: () => void;
}

const CATEGORY_EDITOR = "/settings/categories";

const OBJECTS = {
  merchant: MerchantObject,
  person: PersonObject,
  category: CategoryObject,
  bill: BillObject,
  account: AccountObject,
  rule: RuleObject,
};

const Waiting = ({
  variant,
  onClose,
  retry,
}: Omit<ObjectProps, "id"> & { retry: (() => void) | null }) => {
  if (variant === "page") return <HistoryWait retry={retry} />;
  return (
    <Drawer label="Details" landmark onClose={onClose}>
      <div className="obj obj-panel">
        <header className="obj-head">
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
        <HistoryWait retry={retry} />
      </div>
    </Drawer>
  );
};

const ObjectBody = ({ target, ...rest }: Omit<ObjectProps, "id"> & { target: ObjectTarget }) => {
  const Body = OBJECTS[target.kind];
  const { snapshot, today } = useData();
  const month = useParam("month");
  const wanted =
    !!month && needsHistory(coreSnapshot(snapshot), parsePeriod(`month:${month}-01`, today), today);
  return (
    <History wanted={wanted} waiting={(retry) => <Waiting {...rest} retry={retry} />}>
      <Body id={target.id} {...rest} />
    </History>
  );
};

export const ObjectPanel = () => {
  const { path, params } = useLocation();
  const target = panelObject(params);
  if (!target || objectOfPath(path) || path === CATEGORY_EDITOR) return null;
  const close = () => {
    const next = new URLSearchParams(params);
    next.delete(panelKey(target));
    next.delete("via");
    next.delete("month");
    setParams(next, "push");
  };
  return (
    <ObjectBody
      key={`${target.kind}:${target.id}`}
      target={target}
      variant="panel"
      onClose={close}
    />
  );
};

export const ObjectPage = () => {
  const target = objectOfPath(useLocation().path);
  return target ? (
    <ObjectBody key={`${target.kind}:${target.id}`} target={target} variant="page" onClose={back} />
  ) : null;
};
