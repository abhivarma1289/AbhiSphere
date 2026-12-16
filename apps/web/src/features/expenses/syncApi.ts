import { getIdToken } from "../../lib/authToken";

export const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080";

async function call(path: string, method = "GET") {
  const token = await getIdToken();
  const res = await fetch(`${API_URL}${path}`, { method, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error(`Request failed (HTTP ${res.status})`);
  return res.json();
}

export interface SyncStatus {
  connected: boolean;
  lastSyncAt: string | null;
  lastSyncAdded: number;
}
export const syncStatus = (): Promise<SyncStatus> => call("/sync/status");
/** a NEW key — shown once; the old one stops working */
export const createSyncKey = (): Promise<{ key: string }> => call("/sync/key", "POST");
export const revokeSyncKey = (): Promise<{ connected: false }> => call("/sync/key", "DELETE");

/** 📧 the Google Apps Script the user pastes into script.google.com (their key + our address filled in) */
export function gmailScript(key: string): string {
  return `// AuraOrbit — sends your BANK ALERT emails to your expense tracker every 15 minutes.
// Only emails FROM the bank addresses below are read. Nothing else leaves your Gmail.
const SYNC_KEY = '${key}';
const API = '${API_URL}/sync/alerts';
// banks moved to new ".bank.in" addresses (RBI rule) — both old and new are listed, plus the bank names
const BANKS = ['hdfcbank.bank.in', 'kotak.bank.in', 'icicibank.bank.in', 'icici.bank.in', 'sbi.bank.in',
  'axisbank.bank.in', 'axis.bank.in', 'yesbank.bank.in', 'idfcfirst.bank.in', 'indusind.bank.in', 'pnb.bank.in',
  'bankofbaroda.bank.in', 'canarabank.bank.in', 'federalbank.bank.in', 'au.bank.in',
  'hdfcbank.net', 'hdfcbank.com', 'icicibank.com', 'sbi.co.in', 'axisbank.com', 'kotak.com', 'yesbank.in',
  'idfcfirstbank.com', 'indusind.com', 'pnb.co.in', 'bankofbaroda.com', 'canarabank.com', 'federalbank.co.in',
  'aubank.in', 'aexp.com', 'americanexpress.com', 'getonecard.app',
  'hdfcbank', 'kotak', 'icicibank', 'axisbank', 'sbi'];

function syncBankAlerts() {
  const props = PropertiesService.getUserProperties();
  const since = Number(props.getProperty('last') || Date.now() - 30 * 86400000); // first run: last 30 days
  const query = '(' + BANKS.map(function (b) { return 'from:' + b; }).join(' OR ') + ') after:' + Math.floor((since - 3600000) / 1000);
  const messages = [];
  GmailApp.search(query, 0, 100).forEach(function (t) {
    t.getMessages().forEach(function (m) {
      if (m.getDate().getTime() < since - 3600000) return;
      messages.push({ id: m.getId(), from: m.getFrom(), subject: m.getSubject(),
        body: m.getPlainBody().slice(0, 4000), date: m.getDate().toISOString() });
    });
  });
  console.log('AuraOrbit: found ' + messages.length + ' bank email(s)');
  for (let i = 0; i < messages.length; i += 100) {
    const res = UrlFetchApp.fetch(API, { method: 'post', contentType: 'application/json',
      headers: { 'X-Sync-Key': SYNC_KEY }, muteHttpExceptions: true,
      payload: JSON.stringify({ source: 'gmail', messages: messages.slice(i, i + 100) }) });
    if (res.getResponseCode() >= 300) { console.log('❌ AuraOrbit sync failed: ' + res.getContentText()); return; }
    const r = JSON.parse(res.getContentText());
    console.log('✅ added ' + r.added + ' · already there ' + r.duplicates + ' · skipped ' + r.ignored);
    (r.skipped || []).forEach(function (s) { console.log('   skipped: "' + s.subject + '" → ' + s.reason); });
  }
  props.setProperty('last', String(Date.now()));
}

// ▶ Run this ONCE: re-checks the last 30 days now, then runs by itself every 15 minutes.
function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('syncBankAlerts').timeBased().everyMinutes(15).create();
  PropertiesService.getUserProperties().deleteProperty('last'); // fresh start: look back 30 days
  console.log('⏰ Auto-sync is on — every 15 minutes.');
  syncBankAlerts();
}
`;
}
