document.documentElement.dataset.clerkoranavExtension = chrome.runtime.id;
chrome.runtime.sendMessage({op: "ping"}).then(result => {
  document.documentElement.dataset.clerkoranavWorker = JSON.stringify(result);
}).catch(error => {
  document.documentElement.dataset.clerkoranavWorkerError = String(error);
});
