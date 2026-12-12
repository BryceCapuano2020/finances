import { useState } from "react";
import { initials } from "../../lib/merchant.ts";

export const MerchantLogo = ({ name, url }: { name: string; url: string | undefined }) => {
  const [failed, setFailed] = useState(false);
  return url && !failed ? (
    <img className="logo" src={url} alt="" width="20" height="20" onError={() => setFailed(true)} />
  ) : (
    <span className="logo logo-initials" aria-hidden="true">
      {initials(name)}
    </span>
  );
};
