import { formats, binaryExtensions } from './formats.mjs';

chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: chrome.runtime.getURL('hex.html') }));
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
  const hexRedirect = { type: 'redirect', redirect: { regexSubstitution: chrome.runtime.getURL('hex.html') + '#\\0' } };
  const textRedirect = { type: 'redirect', redirect: { regexSubstitution: chrome.runtime.getURL('local.html') + '#\\0' } };
  const localFormats = [...formats.map(({ extensions }) => ({ extensions, action: textRedirect })),
    { extensions: binaryExtensions, action: hexRedirect }];
  const addRules = localFormats.map(({ extensions, action }, index) => ({
    id: index + 1,
    priority: 1,
    condition: {
      regexFilter: '^file:///([^/?#][^?#]*)?\\.(' + extensions.join('|') + ')(\\?[^#]*)?$',
      isUrlFilterCaseSensitive: false,
      resourceTypes: ['main_frame'],
    },
    action,
  }));
  addRules.push({
    id: addRules.length + 1, priority: 1, action: hexRedirect,
    condition: {
      regexFilter: '^https?://[^/?#]+/[^?#]*\\.(' + binaryExtensions.join('|') + ')(\\?[^#]*)?$',
      isUrlFilterCaseSensitive: false, resourceTypes: ['main_frame'], requestMethods: ['get'],
      excludedResponseHeaders: [{ header: 'content-type', values: ['text/html*', 'application/xhtml+xml*'] }, { header: 'location' }],
    },
  });
  await dnr.updateDynamicRules({ removeRuleIds: existing.map(rule => rule.id), addRules });
});
