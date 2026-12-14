import { useEffect, useRef } from "react";
import { setParams, useLocation } from "../router.ts";

export const useEditorParam = (name: string) => {
  const { params } = useLocation();
  const editing = params.get(name);
  const pushed = useRef(false);

  useEffect(() => {
    if (!editing) pushed.current = false;
  }, [editing]);

  const edit = (id: string) => {
    const next = new URLSearchParams(params);
    next.set(name, id);
    if (!editing) pushed.current = true;
    setParams(next, editing ? "replace" : "push");
  };

  const leave = () => {
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
      return;
    }
    const next = new URLSearchParams(params);
    next.delete(name);
    setParams(next, "replace");
  };

  return { editing, edit, leave };
};
