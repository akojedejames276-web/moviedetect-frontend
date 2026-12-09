const screen=document.querySelector('#startup-screen');
const status=document.querySelector('#startup-status');
const retry=document.querySelector('#startup-retry');
const main=document.querySelector('#main');
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');

function showStartupError(){
  screen.dataset.state='error';
  status.textContent='MovieDetectAI couldn’t load. Check your connection and try again.';
  retry.hidden=false;
  main.removeAttribute('aria-busy');
}
retry.addEventListener('click',()=>location.reload());
const watchdog=setTimeout(showStartupError,40000);

try{
  await import('/app.js');
  screen.dataset.state='ready';
  status.textContent='MovieDetectAI is ready.';
  retry.hidden=true;
  if(!reducedMotion.matches&&!document.hidden)await new Promise(resolve=>setTimeout(resolve,340));
  screen.remove();
  main.removeAttribute('aria-busy');
}catch(error){
  console.error('MovieDetectAI startup failed',error);
  showStartupError();
}finally{
  clearTimeout(watchdog);
}
