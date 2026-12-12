import { useState } from "react";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { initials } from "../../lib/merchant.ts";

export const MerchantLogo = ({
  name,
  url,
  category,
}: {
  name: string;
  url: string | undefined;
  category?: { name: string; group: string } | undefined;
}) => {
  const [failed, setFailed] = useState(false);
  if (url && !failed)
    return (
      <img
        className="logo"
        src={url}
        alt=""
        width="20"
        height="20"
        onError={() => setFailed(true)}
      />
    );
  return (
    <span className="logo logo-initials" aria-hidden="true">
      {category ? <CategoryIcon name={category.name} group={category.group} /> : initials(name)}
    </span>
  );
};
