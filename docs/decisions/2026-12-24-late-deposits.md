# Late investment deposits

2026-12-24, lead.

- A bank may still be gathering old investment history at the first sync.
- The whole two years are read again 1, 3, 7 and 30 days after an account's first read. A missed or failed read is made up once.
- Every sync still reads from a month back. That read is one page, so it can drop what the bank dropped.
- A read of several pages only adds. Reading the whole way on every sync for a month left cancelled deposits in and counted relisted ones twice.
- The cost is at most four more whole reads in the first month, each one call for every 500 rows. After that, one call a sync.
