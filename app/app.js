// Browser-only entry point. The adapter is evaluated before the shared viewer.
import {workspaceAccount, invalidateWorkspaceConnection} from './workspace-owner.js';
import './viewer-storage.js';
import './viewer.js';
import './github-ui.js';
import './github-mounts.js';
import './publication-ui.js';
import {readValue} from './browser-store.js';
import {getSharedServiceClient} from './github-connect.js';
import {syncWorkspaceViaService} from './github-sync.js';

const boundServiceClient = getSharedServiceClient({workspaceAccount, invalidateWorkspaceConnection});
window.__inntakeSyncBoundWorkspace = async () => {
  const client = boundServiceClient;
  const status = await client.getStatus();
  if (!status?.binding?.bound || !status?.binding?.verified) {
    throw new Error('Connect and verify a private GitHub repository first.');
  }
  const localBinding = await readValue('state', 'sync');
  const targetKey = `${status.binding.repoFullName.toLowerCase()}#${status.binding.branch}`;
  if (localBinding?.binding && localBinding.binding !== targetKey) {
    throw new Error(`This browser library is bound to ${localBinding.binding}. Disconnect before syncing ${targetKey}.`);
  }
  const result = await syncWorkspaceViaService({
    client,
    binding: status.binding,
    automatic: false,
  });
  if (result && !result.unchanged && !result.conflicts) {
    window.dispatchEvent(new Event('inntake-library-imported'));
  }
  return result;
};

if ('serviceWorker' in navigator) {
  // sw.js serves the app from its cache first, so a new version only appears
  // after it has installed. An iPhone home-screen app is usually resumed rather
  // than reopened, so look for an update whenever the app comes back to the
  // front, and reload once the new version has taken over. Never reload over
  // an open item, dialog or a field being typed in: wait for the next return.
  const updatingFromOldVersion = Boolean(navigator.serviceWorker.controller);
  let updateWaiting = false;
  const busy = () => Boolean(
    document.querySelector('#editor:not([hidden])') ||
    document.querySelector('dialog[open]') ||
    document.activeElement?.matches?.('input:not([type=checkbox], [type=radio], [type=button]), textarea, select, [contenteditable="true"]')
  );
  const reloadIfIdle = () => {
    if (!updateWaiting || document.hidden || busy()) return;
    updateWaiting = false;
    location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!updatingFromOldVersion) return;
    updateWaiting = true;
    reloadIfIdle();
  });
  navigator.serviceWorker.register('./sw.js').then(registration => {
    const checkForUpdate = () => registration.update().catch(() => {});
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      reloadIfIdle();
      checkForUpdate();
    });
    addEventListener('pageshow', event => { if (event.persisted) checkForUpdate(); });
    // iOS home-screen apps rarely run the browser's own update check
    // (WebKit bug 199110), so also ask shortly after launch and every few
    // minutes while the app is on screen. sw.js is tiny, so this is cheap.
    setTimeout(checkForUpdate, 15000);
    setInterval(() => { if (!document.hidden) checkForUpdate(); }, 5 * 60 * 1000);
  }).catch(() => {});
}
