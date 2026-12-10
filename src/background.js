import { formats } from './formats.mjs';

chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: chrome.runtime.getURL('open.html') }));
chrome.contextMenus.onClicked.addListener(info => {
  if (info.menuItemId === 'open-hex' && /^https?:\/\//i.test(info.linkUrl)) {
    chrome.tabs.create({ url: chrome.runtime.getURL('hex.html') + '#' + info.linkUrl });
  }
});

// Chrome assigns the extension ID at installation, so the redirect target is dynamic.
// The rules persist across browser restarts. Chrome enforces the file-access switch.
chrome.runtime.onInstalled.addListener(async () => {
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
