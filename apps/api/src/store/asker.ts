import { decodeJwt } from "jose";

export type Asker =
  | { by: "email"; email: string }
  | { by: "service-token" }
  | { by: "access" }
  | { by: "assistant" }
  | { by: "bank" }
  | { by: "cron" };

export type UserId = "owner";

const claims = (jwt: string | undefined) => {
  try {
    return jwt ? decodeJwt(jwt) : {};
  } catch {
    return {};
  }
};

export const accessAsker = (jwt: string | undefined): Asker => {
  const { email, common_name: clientId } = claims(jwt);
  if (typeof email === "string" && email) return { by: "email", email };
  if (typeof clientId === "string" && clientId) return { by: "service-token" };
  return { by: "access" };
};

export const userFor = (_asker: Asker): UserId => "owner";

export const envFor = <E extends object>(env: E, _user: UserId): E => env;
