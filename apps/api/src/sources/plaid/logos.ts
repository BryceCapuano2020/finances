import type { PlaidApi } from "./client.ts";
import type { PlaidItem } from "./items.ts";

interface PlaidInstitution {
  name?: string;
  logo?: string | null;
}

const COUNTRIES = ["US"];
const OPTIONS = { include_optional_metadata: true };

export const institutionLogos = (db: D1Database) => ({
  async checked(): Promise<Set<string>> {
    const { results } = await db
      .prepare("SELECT institution FROM institution_logos")
      .all<{ institution: string }>();
    return new Set(results.map((r) => r.institution));
  },
  async save(institution: string, logo: string | null, now: string) {
    await db
      .prepare(
        `INSERT INTO institution_logos (institution, logo, checked_at) VALUES (?, ?, ?)
         ON CONFLICT(institution) DO UPDATE SET logo = excluded.logo, checked_at = excluded.checked_at`,
      )
      .bind(institution, logo, now)
      .run();
  },
  async urls(): Promise<Record<string, string>> {
    const { results } = await db
      .prepare("SELECT institution, logo FROM institution_logos WHERE logo IS NOT NULL")
      .all<{ institution: string; logo: string }>();
    return Object.fromEntries(
      results.map((r) => [r.institution, `data:image/png;base64,${r.logo}`]),
    );
  },
  async accountInstitutions(): Promise<string[]> {
    const { results } = await db
      .prepare("SELECT DISTINCT institution FROM accounts WHERE institution <> ''")
      .all<{ institution: string }>();
    return results.map((r) => r.institution);
  },
});

const institutionIdOf = async (api: PlaidApi, item: PlaidItem): Promise<string | undefined> => {
  const { item: info } = await api<{ item: { institution_id?: string | null } }>("/item/get", {
    access_token: item.accessToken,
  });
  return info.institution_id ?? undefined;
};

const byItem = async (
  api: PlaidApi,
  item: PlaidItem,
  known: string | undefined,
): Promise<string | null> => {
  const id = known ?? (await institutionIdOf(api, item));
  if (!id) return null;
  const { institution } = await api<{ institution: PlaidInstitution }>("/institutions/get_by_id", {
    institution_id: id,
    country_codes: COUNTRIES,
    options: OPTIONS,
  });
  return institution.logo ?? null;
};

const byName = async (api: PlaidApi, name: string): Promise<string | null> => {
  const { institutions } = await api<{ institutions: PlaidInstitution[] }>("/institutions/search", {
    query: name,
    products: null,
    country_codes: COUNTRIES,
    options: OPTIONS,
  });
  return (
    institutions.find((i) => i.logo && i.name?.toLowerCase() === name.toLowerCase())?.logo ?? null
  );
};

export const fetchMissingLogos = async (
  api: PlaidApi,
  db: D1Database,
  items: PlaidItem[],
  institutionIds: Map<string, string>,
  now: string,
) => {
  const store = institutionLogos(db);
  const known = await store.checked();
  const linked = new Map(items.map((i) => [i.institutionName, i]));
  const names = new Set([...linked.keys(), ...(await store.accountInstitutions())]);
  for (const name of names) {
    if (known.has(name)) continue;
    try {
      const item = linked.get(name);
      const logo =
        (item ? await byItem(api, item, institutionIds.get(name)) : null) ??
        (await byName(api, name));
      await store.save(name, logo, now);
    } catch {}
  }
};
