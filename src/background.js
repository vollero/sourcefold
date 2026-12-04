import { formats } from './formats.mjs';

// Chrome assigns the extension ID at installation, so the redirect target is dynamic.
// The rules persist across browser restarts. Chrome enforces the file-access switch.
chrome.runtime.onInstalled.addListener(async () => {
  const dnr = chrome.declarativeNetRequest;
  const existing = await dnr.getDynamicRules();
  const addRules = formats.map(({ extensions }, index) => ({
    id: index + 1,
    priority: 1,
    condition: {
      regexFilter: '^file:///[^/?#][^?#]*\\.(' + extensions.join('|') + ')(\\?[^#]*)?$',
      isUrlFilterCaseSensitive: false,
      resourceTypes: ['main_frame'],
    },
    action: {
      type: 'redirect',
      redirect: { regexSubstitution: chrome.runtime.getURL('local.html') + '#\\0' },
    },
  }));
  await dnr.updateDynamicRules({ removeRuleIds: existing.map(rule => rule.id), addRules });
});
