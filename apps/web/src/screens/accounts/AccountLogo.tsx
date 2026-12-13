import { useInstitutionLogos } from "../../lib/institutionLogos.ts";
import { MerchantLogo } from "../transactions/MerchantLogo.tsx";

export const AccountLogo = ({ institution }: { institution: string }) => (
  <MerchantLogo name={institution} url={useInstitutionLogos()[institution]} />
);
