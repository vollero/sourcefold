import { formats, languageForName } from './formats.mjs';
import { sourcePageURL, webURL } from './source-url.mjs';

chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: chrome.runtime.getURL('open.html') }));
chrome.contextMenus.onClicked.addListener(info => {
  if (!['open-source', 'open-hex'].includes(info.menuItemId)) return;
  let url;
  try { url = webURL(info.linkUrl); } catch { return; }
  chrome.tabs.create({ url: info.menuItemId === 'open-source' ? sourcePageURL(url) : chrome.runtime.getURL('hex.html') + '#' + url.href });
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type !== 'open-source-download' || !sender.tab || sender.frameId !== 0 || typeof message.name !== 'string') return;
  let url;
  try { url = webURL(message.url); } catch { return; }
  if (url.origin !== sender.origin || !languageForName(message.name)) return;
  chrome.tabs.create({ url: sourcePageURL(url, message.name), active: !message.background, openerTabId: sender.tab.id, windowId: sender.tab.windowId });
});

// Chrome assigns the extension ID at installation, so the redirect target is dynamic.
// The rules persist across browser restarts. Chrome enforces the file-access switch.
chrome.runtime.onInstalled.addListener(async () => {
  chrome.contextMenus.create({ id: 'open-source', title: 'Open link in Sourcefold',
    contexts: ['link'], targetUrlPatterns: ['http://*/*', 'https://*/*'] });
  chrome.contextMenus.create({ id: 'open-hex', title: 'View link as hex in Sourcefold',
    contexts: ['link'], targetUrlPatterns: ['http://*/*', 'https://*/*'] });
  const dnr = chrome.declarativeNetRequest;
  const existing = await dnr.getDynamicRules();
  const textRedirect = { type: 'redirect', redirect: { regexSubstitution: chrome.runtime.getURL('local.html') + '#\\0' } };
  const addRules = formats.map(({ extensions }, index) => ({
    id: index + 1,
    priority: 1,
    condition: {
      regexFilter: '^file:///([^/?#][^?#]*)?\\.(' + extensions.join('|') + ')(\\?[^#]*)?$',
      isUrlFilterCaseSensitive: false,
      resourceTypes: ['main_frame'],
    },
    action: textRedirect,
  }));
  await dnr.updateDynamicRules({ removeRuleIds: existing.map(rule => rule.id), addRules });
});
