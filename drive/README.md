# Google Drive auto-save

The app can save its export files to a Google Drive folder every time your data changes.
It talks to a tiny Google Apps Script that runs under your own Google account, so no Google Cloud project is needed.

1. Go to script.google.com, tap New project, and paste in `apps-script.gs`.
2. Change `SECRET` to a long random phrase of your own.
3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Deploy and approve the Drive permission.
4. Copy the web app URL.
5. In the budget app: Settings > Google Drive auto-save. Paste the URL and the same phrase, then tap Save and test.

The files land in a Drive folder called "Budget App Export" (income-summary.md, shifts.csv, weeks.csv, data.json).
