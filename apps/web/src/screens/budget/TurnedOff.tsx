import type { Category } from "@finances/core";
import { Card } from "../../components/ui.tsx";
import { Switch } from "./Switch.tsx";

export const TurnedOff = ({
  categories,
  onTurnOn,
}: {
  categories: Category[];
  onTurnOn: (categoryId: string) => void;
}) =>
  categories.length === 0 ? null : (
    <Card title="Turned off">
      <ul className="off-list">
        {categories.map((c) => (
          <li key={c.id}>
            <Switch
              label={`Include ${c.name}`}
              name={c.name}
              checked={false}
              onChange={() => onTurnOn(c.id)}
            />
          </li>
        ))}
      </ul>
    </Card>
  );
