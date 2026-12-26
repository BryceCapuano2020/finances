# Accounts and charges made by hand

2026-12-24, lead defaults, for cash and other money no bank reports.

- A person or an assistant can create an account by hand: cash, card, loan, investment or other. A card or loan stores what is owed as debt.
- Its balance is the starting balance plus every row in it. An edit, delete, back-dated row or Undo moves it. Nothing else does.
- It counts in net worth from the day it is made, or from its earliest row. Its arrival is not a gain.
- It is no import. Linking a bank never offers it, no sync reads it, statements are not imported into it, it is never merged, and the never posted and duplicate checks leave its rows alone.
- It can be closed. It can be deleted once it holds no rows.
- Charges added by hand go only to accounts made by hand. Monarch also lets them into synced accounts. We do not, because the bank's own row would count the charge twice and nothing may merge a row added by hand.

Added after review, lead calls:

- A charge or income that makes its own account asks what the account holds after it. Empty means $0. The starting balance is worked back from that.
- Setting the balance later writes a "Balance correction" row in a transfer category, so it is neither spending nor income. One Undo removes it.
- A linked bank tells two accounts of one name apart by their digits. An account made by hand has none, so the later one is numbered, as "Cash 2", and the two never share a filter choice. No name is refused.
- A new account asks "Cash left" or "Balance left" for a charge and "Cash now" or "Balance now" for income. Days before 2000-01-01 are refused.
