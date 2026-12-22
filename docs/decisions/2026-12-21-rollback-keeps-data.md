# A rollback keeps the data when the release only added to the database

2026-12-21, owner, on the lead's proposal to put back the old app and leave the data alone when an update does not change existing data: "yeah thats fine".

- When a deploy fails and its migrations only added tables, columns, indexes or triggers that change no existing row, the Worker goes back and the database stays.
- When a migration changes or removes existing data, or the script cannot tell, the Worker and the database both go back, as before.
- 2026-12-22, lead: when the live version cannot read change log rows for tables it does not know, or is unknown, both go back as well.
- The restore point is still taken before every deploy.
- The script decides from the migration files. The deploy log says which case it was and why.
