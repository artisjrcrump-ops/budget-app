// Auto-save: sends the export files to the user's own Google Apps Script, which writes them to Google Drive.
import { store } from './store.js';
import { exportFiles } from './export.js';
import { today } from './calc.js';

let lastHash = '';
let timer = null;
let running = false;

const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return String(h); };

export const driveReady = () => { const s = store.get().settings; return !!(s.driveUrl && s.driveKey); };

// Returns { ok, error }. Never throws.
export async function pushToDrive({ force = false } = {}) {
  const state = store.get();
  const { driveUrl, driveKey } = state.settings;
  if (!driveUrl || !driveKey) return { ok: false, error: 'Not set up' };
  const files = exportFiles(state, today(), true);
  const h = hash(files.map((f) => f.text).join('\n'));
  if (!force && h === lastHash) return { ok: true, skipped: true };
  if (running) return { ok: false, error: 'Already saving' };
  running = true;
  try {
    const res = await fetch(driveUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // keeps it a simple request, no CORS preflight
      body: JSON.stringify({ key: driveKey, files: files.map(({ name, text }) => ({ name, text })) }),
    });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || 'Drive said no');
    lastHash = h;
    store.updateSettings({ driveAt: Date.now(), driveError: '' });
    return { ok: true };
  } catch (e) {
    const error = e instanceof TypeError ? "Couldn't reach Google (offline or wrong link)" : e.message;
    store.updateSettings({ driveError: error });
    return { ok: false, error };
  } finally {
    running = false;
  }
}

// Saves a few seconds after the last change, and once when the app opens.
export function startAutoSave() {
  const later = () => { clearTimeout(timer); if (driveReady()) timer = setTimeout(() => pushToDrive(), 4000); };
  store.subscribe(later);
  later();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) later(); });
}
