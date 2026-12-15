import { logoFor, useInstitutionLogos } from "../../lib/institutionLogos.ts";
import { MerchantLogo, VenmoMark } from "../transactions/MerchantLogo.tsx";

export const AccountLogo = ({ institution }: { institution: string }) => {
  const logos = useInstitutionLogos();
  return /venmo/i.test(institution) ? (
    <VenmoMark size={20} />
  ) : (
    <MerchantLogo name={institution} url={logoFor(logos, institution)} />
  );
};
