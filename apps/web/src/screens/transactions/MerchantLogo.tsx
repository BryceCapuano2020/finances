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

export const VenmoMark = ({ size = 14 }: { size?: number }) => (
  <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true">
    <rect width="16" height="16" rx="4" fill="#3d95ce" />
    <path d="M4.2 4.4l1.1 7.2h2.3l2.5-5.2c.4-.9.5-1.6.5-2l-2.3-.3-.9 4.4-.6-4.1z" fill="#fff" />
  </svg>
);

export const VenmoVia = () => (
  <span className="venmo-via">
    <VenmoMark />
    Venmo
  </span>
);
