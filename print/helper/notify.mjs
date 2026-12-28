// Says that a print ended or needs a hand: a Windows notification, and, only if
// an address was given in setup, one line to the phone. No packages.
import { execFile } from 'node:child_process';

// The text goes in through the environment, so that a file name is never read as script.
const BALLOON = `Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$n = New-Object System.Windows.Forms.NotifyIcon
$n.Icon = [System.Drawing.SystemIcons]::Information
$n.Visible = $true
$n.ShowBalloonTip(10000, 'Hyphi print', $env:HYPHI_NOTICE, 'Info')
Start-Sleep -Seconds 10
$n.Dispose()`;

/** Resolves with what could not be shown. A failed notice never stops the watch. */
export async function notify(text, { url, post = fetch, exec = execFile, platform = process.platform } = {}) {
  const failed = [];
  if (platform === 'win32') {
    await new Promise((done) => exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', BALLOON],
      { env: { ...process.env, HYPHI_NOTICE: text }, windowsHide: true, timeout: 30_000 }, (e) => { if (e) failed.push('Windows notification'); done(); }));
  }
  if (url) {
    try {
      const r = await post(url, { method: 'POST', headers: { Title: 'Hyphi print' }, body: text, signal: AbortSignal.timeout(10_000) });
      if (!r.ok) failed.push(`phone notice (${r.status})`);
    } catch { failed.push('phone notice (no connection)'); }
  }
  return failed;
}
