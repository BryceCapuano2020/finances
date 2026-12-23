import { Button } from "../components/Button.tsx";
import { Card, PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";

const FILES = [
  { label: "JSON", href: "/api/data/export.json" },
  { label: "CSV", href: "/api/data/transactions.csv" },
];

export const Data = () => {
  const { demo } = useData();
  return (
    <>
      <PageHead stable title="Data" />
      <Card title="Export">
        <div className="actions">
          {FILES.map(({ label, href }) =>
            demo ? (
              <Button key={label} disabled title="Not in demo">
                {label}
              </Button>
            ) : (
              <a key={label} className="btn" href={href} download>
                {label}
              </a>
            ),
          )}
        </div>
      </Card>
    </>
  );
};
