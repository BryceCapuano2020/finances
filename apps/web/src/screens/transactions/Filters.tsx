import {
  type Account,
  accountRowName,
  type Category,
  type SavedFilter,
  type Tag,
  type TransactionQuery,
} from "@finances/core";
import { useEffect, useState } from "react";
import { DateField } from "../../components/DateField.tsx";
import { Select } from "../../components/Select.tsx";
import { useData } from "../../data.tsx";
import { datePresets } from "../../lib/datePresets.ts";
import { centsToInput, dollarsToCents } from "../../lib/moneyInput.ts";
import { isEmptyQuery } from "../../lib/transactionFilters.ts";

const withoutKey = (q: TransactionQuery, key: keyof TransactionQuery): TransactionQuery => {
  const { [key]: _removed, ...rest } = q;
  return rest;
};

const AmountInput = ({
  label,
  cents,
  onChange,
}: {
  label: string;
  cents: number | undefined;
  onChange: (cents: number | null) => void;
}) => {
  const [text, setText] = useState(cents === undefined ? "" : centsToInput(cents));
  useEffect(() => {
    setText((current) =>
      dollarsToCents(current) === (cents ?? null)
        ? current
        : cents === undefined
          ? ""
          : centsToInput(cents),
    );
  }, [cents]);
  return (
    <label className="field narrow">
      {label}
      <input
        inputMode="decimal"
        placeholder="Any"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onChange(dollarsToCents(e.target.value));
        }}
      />
    </label>
  );
};

const FilterSelect = ({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { id: string; name: string }[];
  onChange: (id: string) => void;
}) => (
  <Select
    label={label}
    value={value}
    placeholder="All"
    options={[{ value: "", label: "All" }, ...options.map((o) => ({ value: o.id, label: o.name }))]}
    onChange={onChange}
  />
);

export const Filters = ({
  query,
  accounts,
  categories,
  tags,
  savedFilters,
  onChange,
  onSave,
}: {
  query: TransactionQuery;
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
  savedFilters: SavedFilter[];
  onChange: (next: TransactionQuery) => void;
  onSave: (name: string) => void;
}) => {
  const { today, allAccounts } = useData();
  const named = new Map(allAccounts.map((a) => [a.id, accountRowName(a)]));
  const [naming, setNaming] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const rangeActive =
    query.minCents !== undefined || query.maxCents !== undefined || Boolean(query.from || query.to);
  const open = showMore || rangeActive;
  const [name, setName] = useState("");
  const setList = (key: "accountIds" | "categoryIds" | "tagIds", id: string) =>
    onChange(id ? { ...query, [key]: [id] } : withoutKey(query, key));
  const setCents = (key: "minCents" | "maxCents", cents: number | null) =>
    onChange(cents === null ? withoutKey(query, key) : { ...query, [key]: cents });
  const setDate = (key: "from" | "to", value: string) =>
    onChange(value ? { ...query, [key]: value } : withoutKey(query, key));

  return (
    <div className="filters-block">
      <div className="filters primary">
        <label className="field search">
          Search
          <input
            type="search"
            value={query.text ?? ""}
            placeholder="Merchant, note, category or amount"
            onChange={(e) =>
              onChange(
                e.target.value ? { ...query, text: e.target.value } : withoutKey(query, "text"),
              )
            }
          />
        </label>
        <FilterSelect
          label="Account"
          value={query.accountIds?.[0] ?? ""}
          options={accounts.map((a) => ({ id: a.id, name: named.get(a.id) ?? a.name }))}
          onChange={(id) => setList("accountIds", id)}
        />
        <FilterSelect
          label="Category"
          value={query.categoryIds?.[0] ?? ""}
          options={categories}
          onChange={(id) => setList("categoryIds", id)}
        />
        <FilterSelect
          label="Tag"
          value={query.tagIds?.[0] ?? ""}
          options={tags}
          onChange={(id) => setList("tagIds", id)}
        />
        <Select
          label="Direction"
          value={query.direction ?? ""}
          placeholder="All"
          options={[
            { value: "", label: "All" },
            { value: "in", label: "In" },
            { value: "out", label: "Out" },
          ]}
          onChange={(v) =>
            onChange(
              v === "in" || v === "out"
                ? { ...query, direction: v }
                : withoutKey(query, "direction"),
            )
          }
        />
        <button
          type="button"
          className="btn ghost"
          aria-pressed={query.reviewed === false}
          onClick={() =>
            onChange(
              query.reviewed === false
                ? withoutKey(query, "reviewed")
                : { ...query, reviewed: false },
            )
          }
        >
          Needs review
        </button>
        <button
          type="button"
          className="btn ghost"
          aria-expanded={open}
          onClick={() => setShowMore(!showMore)}
        >
          More filters
        </button>
      </div>
      {open ? (
        <div className="filters more">
          <AmountInput
            label="Min amount"
            cents={query.minCents}
            onChange={(c) => setCents("minCents", c)}
          />
          <AmountInput
            label="Max amount"
            cents={query.maxCents}
            onChange={(c) => setCents("maxCents", c)}
          />
          <div className="chips">
            {datePresets(today).map((p) => (
              <button
                key={p.name}
                type="button"
                className="chip"
                aria-pressed={query.from === p.from && query.to === p.to}
                onClick={() => onChange({ ...query, from: p.from, to: p.to })}
              >
                {p.name}
              </button>
            ))}
            <DateField label="From" value={query.from ?? ""} onChange={(v) => setDate("from", v)} />
            <DateField label="To" value={query.to ?? ""} onChange={(v) => setDate("to", v)} />
          </div>
        </div>
      ) : null}
      <div className="chips">
        {savedFilters.map((f) => (
          <button
            key={f.id}
            type="button"
            className="chip"
            aria-pressed={JSON.stringify(f.query) === JSON.stringify(query)}
            onClick={() => onChange(f.query)}
          >
            {f.name}
          </button>
        ))}
        {isEmptyQuery(query) ? null : (
          <>
            <button type="button" className="btn ghost" onClick={() => onChange({})}>
              Clear
            </button>
            {naming ? (
              <form
                className="save-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (name.trim()) {
                    onSave(name.trim());
                    setName("");
                    setNaming(false);
                  }
                }}
              >
                <input
                  // biome-ignore lint/a11y/noAutofocus: the name field opens from a button press
                  autoFocus
                  aria-label="Filter name"
                  placeholder="Name this filter"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <button type="submit" className="btn ghost">
                  Save
                </button>
              </form>
            ) : (
              <button type="button" className="btn ghost" onClick={() => setNaming(true)}>
                Save filter
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
};
