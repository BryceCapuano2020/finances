-- Bank defaults find a category by name. Keep the first name so a rename changes nothing.
CREATE TABLE category_default_names (
  category_id TEXT PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TRIGGER category_first_name AFTER UPDATE OF name ON categories
WHEN OLD.name <> NEW.name
BEGIN
  -- Not OR IGNORE: an outer upsert would override it.
  INSERT INTO category_default_names (category_id, name)
  SELECT OLD.id, OLD.name
  WHERE NOT EXISTS (SELECT 1 FROM category_default_names WHERE category_id = OLD.id);
END;
