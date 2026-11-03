chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'OPEN_EXPORTER' || !sender.tab?.id) return;
  chrome.tabs.create({url:chrome.runtime.getURL(`workspace.html?tab=${sender.tab.id}`)})
    .then(() => respond({ok:true})).catch(e => respond({error:e.message}));
  return true;
});
