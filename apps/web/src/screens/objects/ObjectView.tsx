import { type ObjectTarget, objectOfPath, panelKey, panelObject } from "../../lib/hashRoute.ts";
import { setParams, useLocation } from "../../router.ts";
import { CategoryObject } from "./CategoryObject.tsx";
import { GoalObject } from "./GoalObject.tsx";
import { MerchantObject } from "./MerchantObject.tsx";

export interface ObjectProps {
  id: string;
  variant: "panel" | "page";
  onClose: () => void;
}

const CATEGORY_EDITOR = "/settings/categories";

const OBJECTS = { merchant: MerchantObject, goal: GoalObject, category: CategoryObject };

const ObjectBody = ({ target, ...rest }: Omit<ObjectProps, "id"> & { target: ObjectTarget }) => {
  const Body = OBJECTS[target.kind];
  return <Body id={target.id} {...rest} />;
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
    <ObjectBody
      key={`${target.kind}:${target.id}`}
      target={target}
      variant="page"
      onClose={() => window.history.back()}
    />
  ) : null;
};
