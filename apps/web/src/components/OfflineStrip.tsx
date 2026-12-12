import { useEffect, useState } from "react";

export const OfflineStrip = () => {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  return online ? null : (
    <div className="offline-strip" role="status">
      You are offline. Changes will not save.
    </div>
  );
};
