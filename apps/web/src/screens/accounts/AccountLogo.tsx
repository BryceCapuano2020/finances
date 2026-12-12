import { MerchantLogo } from "../transactions/MerchantLogo.tsx";

export const AccountLogo = ({ institution }: { institution: string }) => (
  <MerchantLogo name={institution} url={undefined} />
);
