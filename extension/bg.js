// PI Boss Timer: the background part (service worker). Three jobs for the updater:
// 1. update.ps1 copies a new release over the extension's folder: this notices (manifest.json on disk has another
//    version than the one running) and reloads the extension, so Opera runs the new files.
// 2. Asks GitHub now and then for the newest release and keeps it in storage ('pbtUpdate'); the panel and the popup
//    show "update ready" from it. (GitHub's API allows any origin: no extra permission.)
// 3. After an update: puts the panel back into game tabs that are already open (no tab reload needed).
'use strict';

const REPO = 're-vc/pi-bosstimer';
const DISK_CHECK_MIN = 1;
const GITHUB_CHECK_MIN = 360;
const GAME_TABS = ['https://projectidle.eu/play*', 'https://www.projectidle.eu/play*'];

const running = chrome.runtime.getManifest().version;

// '0.10.2' > '0.9.9'
function newer(a, b) {
  const pa = String(a).replace(/^v/, '').split('.').map(Number), pb = String(b).replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

async function checkDisk() {
  try {
    const m = await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' }).then(r => r.json());
    if (m.version && m.version !== running) chrome.runtime.reload();
  } catch {
    // in the middle of being copied: next minute
  }
}

async function checkGitHub() {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (!r.ok) return;
    const j = await r.json();
    const latest = String(j.tag_name || '').replace(/^v/, '');
    if (!latest) return;
    await chrome.storage.local.set({ pbtUpdate: { latest, url: j.html_url, checkedAt: Date.now(), ready: newer(latest, running) } });
  } catch {}
}

chrome.alarms.onAlarm.addListener(a => {
  if (a.name === 'disk') checkDisk();
  if (a.name === 'github') checkGitHub();
});

function setUp() {
  chrome.alarms.create('disk', { periodInMinutes: DISK_CHECK_MIN });
  chrome.alarms.create('github', { delayInMinutes: 0.2, periodInMinutes: GITHUB_CHECK_MIN });
}

chrome.runtime.onStartup.addListener(setUp);
chrome.runtime.onInstalled.addListener(async details => {
  setUp();
  // the version we run now is the newest we know of until GitHub says otherwise
  const { pbtUpdate } = await chrome.storage.local.get('pbtUpdate');
  if (pbtUpdate && !newer(pbtUpdate.latest, running)) await chrome.storage.local.set({ pbtUpdate: { ...pbtUpdate, ready: false } });
  if (details.reason !== 'update') return;
  // the panel into the game tabs that were open during the update (their old one shuts itself: overlay.js 'pbt:quit')
  try {
    const tabs = await chrome.tabs.query({ url: GAME_TABS });
    for (const t of tabs) {
      await chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['watch.js'], world: 'MAIN' }).catch(() => {});
      await chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['timers.js', 'grid.js', 'overlay.js'] }).catch(() => {});
    }
  } catch {}
});

// the popup's "Check now"
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg === 'pbt:check') { checkGitHub().then(() => reply(true)); return true; }
  return false;
});
