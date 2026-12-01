// Receives the budget app's export files and keeps them in a Google Drive folder.
// Paste this into a new Apps Script project, set SECRET, then deploy as a web app
// (Execute as: Me, Who has access: Anyone). See drive/README.md.
const SECRET = 'PASTE-A-LONG-RANDOM-PHRASE-HERE';
const FOLDER_NAME = 'Budget App Export';

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (!SECRET || SECRET.indexOf('PASTE-') === 0 || body.key !== SECRET) return out({ ok: false, error: 'wrong key' });
    if (!Array.isArray(body.files) || body.files.length > 10) return out({ ok: false, error: 'bad files' });
    const folders = DriveApp.getFoldersByName(FOLDER_NAME);
    const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(FOLDER_NAME);
    body.files.forEach(function (f) {
      const name = String(f.name).replace(/[^A-Za-z0-9._-]/g, '_');
      const existing = folder.getFilesByName(name);
      if (existing.hasNext()) existing.next().setContent(String(f.text));
      else folder.createFile(name, String(f.text));
    });
    return out({ ok: true, saved: body.files.length, at: new Date().toISOString() });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
