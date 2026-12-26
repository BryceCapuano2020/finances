# The Undo of a bank sync or link asks first

2026-12-25, lead. The owner has seen the picture and wants it finished. Issue #1498.

- Undo sync asks first, since it pauses the bank: "Pauses <bank> until you resume it", then "Confirm undo".
- A link's Undo asks once. It removes accounts, and the same question says how many edits would be lost.
- A new press asks again. Nothing is sent to undo before "Confirm undo".
- Every other Undo stays one press.
- Replaces, for a bank sync or link only: "Destructive and bulk actions show an Undo toast instead of a confirm or a native dialog" and "One Undo on a bank sync undoes the whole run, every batch, in one atomic write, and the run shows as undone", both in `../decisions.md`. The Undo itself is still one atomic write. It now takes a press and a confirm.
