import { useEffect, useState } from "react";

const read = (): string => window.location.hash.replace(/^#/, "") || "/";

export const useRoute = (): string => {
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const update = () => setRoute(read());
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return route;
};
