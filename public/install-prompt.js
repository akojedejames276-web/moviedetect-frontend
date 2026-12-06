// Capture the browser's one-use prompt before the app's data requests finish.
window.movieDetectInstallPrompt=null;
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  window.movieDetectInstallPrompt=event;
  window.dispatchEvent(new Event('moviedetect-install-change'));
});
window.addEventListener('appinstalled',()=>{
  window.movieDetectInstallPrompt=null;
  window.dispatchEvent(new Event('moviedetect-install-change'));
});
