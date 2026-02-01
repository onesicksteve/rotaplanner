# Rota Viewer (GitHub Pages)

A tiny browser-only app to turn a rota CSV into:

- A clean month calendar (your shifts + who you’re with)
- A day-by-day list
- A downloadable summary CSV

No server. No logins. Your data stays on your device.

---

## How to use (monthly)

1. Open the rota in Excel.
2. Export to CSV:
   - **File → Save As → CSV** (or **Export → CSV**)
3. Open the app.
4. Choose month + year (top).
5. Upload the CSV.
6. Pick your name.
7. Done.

### Important: export the rota grid
If your rota sheet has extra headers/spacing, the CSV can get messy.

Best practice:
- Copy the rota grid area into a clean sheet (e.g., `Export`)
- Keep:
  - first column = names
  - top row = dates
  - body cells = shift codes / times
- Then export that sheet to CSV.

---

## What counts as “working”?
By default, these are treated as OFF (not working):
`off, hol, holiday, toil, s, sick`

You can change that in the app.

You can also set **Ignore codes** (e.g. meeting/training codes) so they don’t count as working when the app lists who you’re with.

---

## Deploy to GitHub Pages

1. Create a repo, e.g. `rota-viewer`
2. Upload all files from this zip.
3. In GitHub:
   - **Settings → Pages**
   - Source: **Deploy from a branch**
   - Branch: **main** / **root**
4. Your app will be live at GitHub Pages.

---

## Troubleshooting

### “Could not find a header row with dates”
Your CSV probably contains too much “sheet decoration” (merged cells, labels).

Fix:
- create a clean export sheet as described above.

### “Could not find staff names…”
Make sure the **first column** has names (one per row) below the date header row.

---

## Notes
This is intentionally dependency-free (no external libraries/CDNs), so it works offline.
