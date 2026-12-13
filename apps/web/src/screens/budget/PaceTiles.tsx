import { formatDollars, heroFigures, type IsoMonth } from "@finances/core";
import { useData } from "../../data.tsx";

const Tile = ({ label, value }: { label: string; value: string }) => (
  <div className="tile">
    <div className="label">{label}</div>
    <div className="num value">{value}</div>
  </div>
);

export const PaceTiles = ({
  month,
  billsLeftCents,
}: {
  month: IsoMonth;
  billsLeftCents: number;
}) => {
  const { snapshot, today } = useData();
  const figures = heroFigures(snapshot, month, today);
  return (
    <section aria-label="Budget pace">
      <div className="tiles">
        <Tile label="Flex left" value={formatDollars(figures.flexLeftCents)} />
        <Tile label="Bills left" value={formatDollars(billsLeftCents)} />
        <Tile label="Days left" value={String(figures.daysLeft)} />
      </div>
    </section>
  );
};
