// Capture the browser's one-use prompt before the app's data requests finish.
window.movieDetectInstallPrompt=null;
window.movieDetectInstallCompleted=false;
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  window.movieDetectInstallPrompt=event;
  window.dispatchEvent(new Event('moviedetect-install-change'));
});
window.addEventListener('appinstalled',()=>{
  window.movieDetectInstallPrompt=null;
  window.movieDetectInstallCompleted=true;
  window.dispatchEvent(new Event('moviedetect-install-change'));
});

// Public app-shell registration is independent of the API's research flags.
if('serviceWorker' in navigator && window.isSecureContext &&
   document.querySelector('meta[name="moviedetect-pwa"][content="enabled"]')){
  window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}),{once:true});
}
