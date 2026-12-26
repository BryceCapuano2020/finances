import {
  type AccountFilterOption,
  type Category,
  isRangeInOrder,
  type SavedFilter,
  type Tag,
  type TransactionQuery,
} from "@finances/core";
import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { DateField } from "../../components/DateField.tsx";
import { Reveal } from "../../components/Reveal.tsx";
import { Select } from "../../components/Select.tsx";
import { useData } from "../../data.tsx";
import { datePresets } from "../../lib/datePresets.ts";
import type { TransactionGrouping } from "../../lib/hashRoute.ts";
import { centsToInput, dollarsToCents } from "../../lib/moneyInput.ts";
import {
  containsQuery,
  exceptLabel,
  isEmptyQuery,
  mergeQuery,
  moveMode,
  PICK_MODES,
  type PickList,
  type PickMode,
  pickKey,
  type SavedUndo,
  UNCATEGORIZED,
  undoMerge,
} from "../../lib/transactionFilters.ts";
import { action } from "../../telemetry/action.ts";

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
        aria-invalid={text.trim() !== "" && dollarsToCents(text) === null}
        onChange={(e) => {
          setText(e.target.value);
          onChange(dollarsToCents(e.target.value));
        }}
      />
    </label>
  );
};

const ALL = "\u0000all";
const MANY = "\u0000many";

interface PickOption {
  id: string;
  name: string;
  ids: string[];
}

const covers = (ids: string[], option: PickOption) => option.ids.every((id) => ids.includes(id));

const FilterSelect = ({
  label,
  list,
  query,
  options,
  onChange,
}: {
  label: string;
  list: PickList;
  query: TransactionQuery;
  options: PickOption[];
  onChange: (next: TransactionQuery) => void;
}) => {
  const excepted = query[pickKey(list, "except")];
  const [chosen, setChosen] = useState<PickMode>("only");
  const mode: PickMode = excepted?.length
    ? "except"
    : query[pickKey(list, "only")]
      ? "only"
      : chosen;
  const key = pickKey(list, mode);
  const ids = query[key] ?? [];
  const only = options.find((o) => o.ids.length === ids.length && covers(ids, o));
  const many = mode === "only" && ids.length > 0 && !only;
  const pick = (value: string) => {
    if (value === MANY) return;
    const option = options.find((o) => o.id === value && value !== ALL);
    if (!option) return onChange(withoutKey(query, key));
    if (mode === "only") return onChange({ ...query, [key]: option.ids });
    const rest = ids.filter((id) => !option.ids.includes(id));
    const next = covers(ids, option) ? rest : [...ids, ...option.ids];
    onChange(next.length ? { ...query, [key]: next } : withoutKey(query, key));
  };
  const selected = only?.id ?? (many ? MANY : ALL);
  return (
    <Select
      label={label}
      value={mode === "except" && ids.length ? MANY : selected}
      picked={
        mode === "only"
          ? undefined
          : ids.length
            ? options.filter((o) => covers(ids, o)).map((o) => o.id)
            : [ALL]
      }
      placeholder={mode === "except" && ids.length ? exceptLabel(ids, options) : "All"}
      modes={
        // biome-ignore lint/a11y/useSemanticElements: a fieldset would add a border inside a floating menu
        <div className="menu-modes" role="group" aria-label={`${label} mode`}>
          {PICK_MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              className="menu-mode"
              aria-pressed={m.value === mode}
              onClick={() => {
                if (m.value === mode) return;
                setChosen(m.value);
                onChange(moveMode(query, list, m.value));
              }}
            >
              {m.label}
            </button>
          ))}
        </div>
      }
      options={[
        { value: ALL, label: "All" },
        ...(many ? [{ value: MANY, label: `${ids.length} selected` }] : []),
        ...options.map((o) => ({ value: o.id, label: o.name, checks: mode === "except" })),
      ]}
      onChange={pick}
    />
  );
};

const single = (items: { id: string; name: string }[]): PickOption[] =>
  items.map((i) => ({ id: i.id, name: i.name, ids: [i.id] }));

export const Filters = ({
  query,
  accounts,
  categories,
  tags,
  merchants,
  savedFilters,
  grouping,
  onGrouping,
  onChange,
  onSave,
  onDelete,
  children,
  beside,
}: {
  children: ReactNode;
  beside?: ReactNode;
  query: TransactionQuery;
  grouping: TransactionGrouping;
  onGrouping: (grouping: TransactionGrouping) => void;
  accounts: AccountFilterOption[];
  categories: Category[];
  tags: Tag[];
  merchants: string[];
  savedFilters: SavedFilter[];
  onChange: (next: TransactionQuery) => void;
  onSave: (name: string) => Promise<boolean>;
  onDelete: (filter: SavedFilter) => void;
}) => {
  const { today } = useData();
  const [naming, setNaming] = useState(false);
  const moreActive =
    query.minCents !== undefined ||
    query.maxCents !== undefined ||
    Boolean(query.from || query.to) ||
    Boolean(query.merchants?.length || query.exceptMerchants?.length);
  const [open, setOpen] = useState(moreActive);
  const [dateReset, setDateReset] = useState(0);
  const [name, setName] = useState("");
  const [duplicate, setDuplicate] = useState(false);
  const saving = useRef(false);
  const applied = useRef(new Map<string, SavedUndo>());
  const [wasMore, setWasMore] = useState(moreActive);
  if (wasMore !== moreActive) {
    setWasMore(moreActive);
    if (moreActive) setOpen(true);
  }
  const empty = isEmptyQuery(query);
  // The control that has focus can unmount (Clear, the name form, a deleted chip).
  // Name the control that still exists and focus it after the next render.
  const search = useRef<HTMLInputElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const refocus = useRef<"search" | "save" | null>(null);
  useEffect(() => {
    if (!refocus.current) return;
    (refocus.current === "save" ? saveButton : search).current?.focus();
    refocus.current = null;
  });
  useEffect(() => {
    if (empty) {
      setNaming(false);
      setName("");
      setDuplicate(false);
    }
  }, [empty]);
  const setCents = (key: "minCents" | "maxCents", cents: number | null) =>
    onChange(cents === null ? withoutKey(query, key) : { ...query, [key]: cents });
  const setDate = (key: "from" | "to", value: string) =>
    onChange(value ? { ...query, [key]: value } : withoutKey(query, key));

  return (
    <div className="filters-block">
      <div className="filters primary" {...action("transactions.filter")}>
        <label className="field search" {...action("transactions.search")}>
          <input
            ref={search}
            type="search"
            aria-label="Search"
            value={query.text ?? ""}
            placeholder="Merchant, note or amount"
            onChange={(e) =>
              onChange(
                e.target.value ? { ...query, text: e.target.value } : withoutKey(query, "text"),
              )
            }
          />
        </label>
        {beside}
        <FilterSelect
          label="Account"
          list="account"
          query={query}
          options={accounts.map((a) => ({ id: a.id, name: a.name, ids: a.accountIds }))}
          onChange={onChange}
        />
        <FilterSelect
          label="Category"
          list="category"
          query={query}
          options={single([...categories, UNCATEGORIZED])}
          onChange={onChange}
        />
        <FilterSelect
          label="Tag"
          list="tag"
          query={query}
          options={single(tags)}
          onChange={onChange}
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
        <Select
          label="Group"
          className="group-pick"
          triggerContent={grouping === "category" ? "By category" : "By day"}
          value={grouping}
          options={[
            { value: "day", label: "Day" },
            { value: "category", label: "Category" },
          ]}
          onChange={(v) => onGrouping(v === "category" ? "category" : "day")}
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
          To review
        </button>
        <button
          type="button"
          className="btn ghost"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          More filters
        </button>
        {empty ? null : (
          <>
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                refocus.current = "search";
                setDateReset(dateReset + 1);
                onChange({});
              }}
            >
              Clear
            </button>
            {naming ? (
              <form
                className="save-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const entered = name.trim();
                  if (!entered || saving.current) return;
                  if (savedFilters.some((f) => f.name.toLowerCase() === entered.toLowerCase())) {
                    setDuplicate(true);
                    return;
                  }
                  saving.current = true;
                  onSave(entered)
                    .then((saved) => {
                      if (!saved) return;
                      refocus.current = "save";
                      setName("");
                      setNaming(false);
                    })
                    .finally(() => {
                      saving.current = false;
                    });
                }}
              >
                <input
                  // biome-ignore lint/a11y/noAutofocus: the name field opens from a button press
                  autoFocus
                  aria-label="Filter name"
                  aria-invalid={duplicate}
                  aria-describedby={duplicate ? "filter-name-taken" : undefined}
                  placeholder="Name this filter"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setDuplicate(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== "Escape") return;
                    e.stopPropagation();
                    refocus.current = "save";
                    setNaming(false);
                    setName("");
                    setDuplicate(false);
                  }}
                />
                {duplicate ? (
                  <span id="filter-name-taken" className="tag-error">
                    Name taken
                  </span>
                ) : null}
                <button type="submit" className="btn ghost">
                  Save
                </button>
              </form>
            ) : (
              <button
                ref={saveButton}
                type="button"
                className="btn ghost"
                onClick={() => setNaming(true)}
              >
                Save filter
              </button>
            )}
          </>
        )}
      </div>
      <Reveal open={open}>
        <div className="filters more" {...action("transactions.filter")}>
          <FilterSelect
            label="Merchant"
            list="merchant"
            query={query}
            options={single(merchants.map((name) => ({ id: name, name })))}
            onChange={onChange}
          />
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
                onClick={() => {
                  setDateReset(dateReset + 1);
                  onChange({ ...query, from: p.from, to: p.to });
                }}
              >
                {p.name}
              </button>
            ))}
            <div className="field">
              From
              <DateField
                key={`from-${dateReset}`}
                clearable
                label="From"
                value={query.from ?? ""}
                accepts={(v) => isRangeInOrder(v, query.to)}
                onChange={(v) => setDate("from", v)}
              />
            </div>
            <div className="field">
              To
              <DateField
                key={`to-${dateReset}`}
                clearable
                label="To"
                value={query.to ?? ""}
                accepts={(v) => isRangeInOrder(query.from, v)}
                onChange={(v) => setDate("to", v)}
              />
            </div>
          </div>
        </div>
      </Reveal>
      {savedFilters.length === 0 ? null : (
        <div className="chips" {...action("transactions.filter")}>
          {savedFilters.map((f) => (
            <span key={f.id} className="chip-group">
              <button
                type="button"
                className="chip"
                aria-pressed={containsQuery(query, f.query)}
                onClick={() => {
                  if (!containsQuery(query, f.query)) {
                    const merged = mergeQuery(query, f.query);
                    applied.current.set(f.id, merged.undo);
                    onChange(merged.query);
                    return;
                  }
                  const undo = applied.current.get(f.id) ?? mergeQuery({}, f.query).undo;
                  applied.current.delete(f.id);
                  onChange(undoMerge(query, undo));
                }}
              >
                {f.name}
              </button>
              <button
                type="button"
                className="chip-delete"
                aria-label={`Delete filter ${f.name}`}
                onClick={() => {
                  refocus.current = "search";
                  onDelete(f);
                }}
              >
                <X size={12} strokeWidth={2} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}
      {children}
    </div>
  );
};
