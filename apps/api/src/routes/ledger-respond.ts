export const badRequest = (message: string) => Response.json({ error: message }, { status: 400 });

export const notFound = (name: string) =>
  Response.json({ error: `${name} not found` }, { status: 404 });

export const found = <T>(entity: T | null, name: string) =>
  entity === null ? notFound(name) : Response.json(entity);

export const removed = (ok: boolean, name: string) =>
  ok ? Response.json({ ok: true }) : notFound(name);
