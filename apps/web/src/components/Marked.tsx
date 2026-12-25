export const Marked = ({ name, text }: { name: string; text: string }) => {
  const at = name.toLowerCase().indexOf(text.trim().toLowerCase());
  if (!text.trim() || at < 0) return <>{name}</>;
  const end = at + text.trim().length;
  return (
    <>
      {name.slice(0, at)}
      <mark>{name.slice(at, end)}</mark>
      {name.slice(end)}
    </>
  );
};
