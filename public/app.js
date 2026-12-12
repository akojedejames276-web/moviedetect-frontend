import { matchCatalog } from '/api/offline-matcher.js';
import { readPreference as load,writePreference as persist,queueProgress,pendingProgress,syncProgress } from './viewer-sync.js';
import { matchMediaClue } from './media.js';
import { info } from './info.js';
const firebaseClientModule='/firebase-web.js?v=84';
const main = document.querySelector('#main');
const dialog = document.querySelector('#dialog');
const modal = document.querySelector('#dialog-body');
const notice = document.querySelector('#notice');
const loadingMark=document.querySelector('#startup-screen .loading-mark').outerHTML;
function loadingStatus(message){
  return '<span class="app-loader inline-loader" data-state="loading">'+loadingMark+'<span>'+escape(message)+'</span></span>';
}
const getJson=path=>fetch(path,{signal:AbortSignal.timeout(18000)}).then(response=>{
  if(!response.ok)throw new Error('Service unavailable');
  return response.json();
});
const [{titles,prices,plans,subscriptionPrices={},playable=[]}, capabilities, liveFeed, initialHomeFeed] = await Promise.all([
  getJson('/api/catalog'),
  getJson('/api/app/capabilities').catch(()=>({})),
  getJson('/api/events/live').catch(()=>({results:[]})),
  ['/', '/watchlist','/library','/watch'].includes(location.pathname)?getJson('/api/home-feed').catch(()=>null):null
]);
const routeNames = ['Home','Movies','TV Shows','Watchlist','Live'];
const routes = ['/','/movies','/tv-shows','/watchlist','/sports'];
const pagePaths = [...routes,'/genres','/detect','/watch','/search','/live','/library','/plans','/pricing','/signin','/signup','/profile','/forgot-password','/reset-password','/verify-email','/recover','/status','/contact',...Object.keys(info)];
const footerGroups = {
  Product:[['Home','/'],['Movies','/movies'],['TV Shows','/tv-shows'],['Genres','/genres'],['Pricing','/pricing']],
  Features:[['Search the Catalog','/search'],['Movie Search','/movies'],['TV Search','/tv-shows'],['Watchlist','/watchlist'],['Help & FAQ','/help'],['Pricing','/pricing']],
  Company:[['About','/about'],['Contact','/contact'],['Privacy Policy','/privacy'],['Terms of Service','/terms'],['Playback Agreement','/playback-agreement'],['Copyright Policy','/copyright']],
  Support:[['Help & FAQ','/help'],['Contact Support','/contact'],['Profile','/profile'],['Sign In','/signin']]
};
const movies=titles.filter(title=>title.type!=='tv');
const shows=titles.filter(title=>title.type==='tv');
const translations = {
  fr: {'Discover Movies with AI':'Découvrez des films avec l’IA','Home':'Accueil','Detect':'Identifier','Watch':'Regarder','Live':'En direct','Library':'Bibliothèque','Plans':'Offres','What do you remember?':'De quoi vous souvenez-vous ?','Trending now':'Tendances','Language and currency':'Langue et devise','Describe a scene, an actor, or a line you remember…':'Décrivez une scène, un acteur ou une réplique…','Search results':'Résultats','View all':'Tout voir','Explore the catalog':'Explorer le catalogue','Explore plans':'Voir les offres','Watch the sample':'Voir l’extrait','Done':'Terminé','Text':'Texte','Voice':'Voix','Image':'Image','Audio':'Audio','Video':'Vidéo','Face':'Visage'},
  es: {'Discover Movies with AI':'Descubre películas con IA','Home':'Inicio','Detect':'Identificar','Watch':'Ver','Live':'En directo','Library':'Biblioteca','Plans':'Planes','What do you remember?':'¿Qué recuerdas?','Trending now':'Tendencias','Language and currency':'Idioma y moneda','Describe a scene, an actor, or a line you remember…':'Describe una escena, un actor o una frase…','Search results':'Resultados','View all':'Ver todo','Explore the catalog':'Explorar el catálogo','Explore plans':'Ver planes','Watch the sample':'Ver la muestra','Done':'Listo','Text':'Texto','Voice':'Voz','Image':'Imagen','Audio':'Audio','Video':'Vídeo','Face':'Rostro'}
};
const languageOptions = { en:'English',fr:'Français',es:'Español' };
const t = key => translations[state.language]?.[key] || key;
const markets='AD AL AM AO AT AZ BA BE BF BG BI BJ BW BY CA CD CF CG CH CI CM CV CY CZ DE DJ DK DZ EE EG ER ES ET FI FR GA GB GE GH GI GM GN GQ GR GW HR HU IE IS IT KE KM LI LR LS LT LU LV LY MA MC MD ME MG MK ML MR MT MU MW MZ NA NE NG NL NO PL PT RO RS RU RW SC SD SE SI SK SL SM SN SO SS ST SZ TD TG TN TR TZ UA UG US VA XK ZA ZM ZW'.split(' ');
function initialCountry(){
  try {
    const region=new Intl.Locale(navigator.language).maximize().region;
    return markets.includes(region)?region:'US';
  }catch{return 'US';}
}
const state = {
  language:load('language','en'),currency:load('currency','USD'),country:load('country',initialCountry()),
  saved:load('saved',[]), reminder:load('reminder',[]),releaseReminders:[],progress:{},offline:!navigator.onLine,
  user:await getJson('/api/auth/me').then(data=>data.user).catch(()=>null),
  clue:'', matches:null, followUp:'', engine:'', memberships:[], payments:[], recommendations:[], hero:0, filter:'All', category:'All', eventStatus:'Upcoming'
};
const features = [
  {id:'avatar', image:'avatar-backdrop'},
  {id:'blade', image:'hero'},
  {id:'dune', image:'dune-backdrop'}
];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const playerOrigin = 'https://www.youtube-nocookie.com';
let inlinePreview = null;
const heroPlayback = { playing:!reducedMotion.matches, muted:true, expanded:false, timer:null };
const sampleEvents = [
  {id:'football', type:'Football', title:'Football match', note:'Match broadcast preview', hours:24, icon:'ball'},
  {id:'music', type:'Concerts', title:'Live concert', note:'Concert broadcast preview', hours:48, icon:'music'},
  {id:'awards', type:'Awards', title:'Awards night', note:'Awards broadcast preview', hours:72, icon:'star'}
];
function eventIcon(category){return {Football:'ball',Concerts:'music',Awards:'star'}[category];}
const withEventIcons=items=>items.map(event=>({...event,icon:eventIcon(event.type)}));
const fallbackEvents=sampleEvents.map(event=>({...event,sample:true,status:'Upcoming'}));
let liveEvents=withEventIcons(liveFeed.results||[]);
let events=liveEvents.length?liveEvents:fallbackEvents;
let tracking=null;
const viewerFields=['language','country','currency'];
let pendingCheckout;
let voiceCapture;
let streamPlayer;
const eventStart = new Date();
eventStart.setMinutes(0,0,0);
const icons = {
  logo:'<circle cx="11" cy="11" r="7"/><path d="m16 16 5 5M9.5 8l5 3-5 3z"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="m16 16 5 5"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  pause:'<path d="M9 5v14M15 5v14"/>',
  volume:'<path d="M4 9h4l4-4v14l-4-4H4zM16 9q4 3 0 6m3-9q6 6 0 12"/>',
  mute:'<path d="M4 9h4l4-4v14l-4-4H4zM16 9l5 6m0-6-5 6"/>',
  expand:'<path d="M9 4H4v5m11-5h5v5m0 6v5h-5M4 15v5h5"/>',
  minimize:'<path d="M4 9h5V4m6 0v5h5m0 6h-5v5m-6 0v-5H4"/>',
  left:'<path d="m15 5-7 7 7 7"/>',
  right:'<path d="m9 5 7 7-7 7"/>',
  share:'<path d="M12 15V3m-4 4 4-4 4 4M5 12v8h14v-8"/>',
  message:'<path d="M4 5h16v11H9l-5 4z"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M5 17v4h14v-4"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  play:'<path d="m8 5 12 7-12 7z"/>',
  globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  bookmark:'<path d="M6 4h12v16l-6-4-6 4z"/>',
  text:'<path d="M4 6h16M12 6v14"/>',
  mic:'<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v3"/>',
  image:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m4 17 5-5 4 4 3-3 4 4"/><circle cx="15" cy="9" r="1"/>',
  audio:'<path d="M3 10v4m4-8v12m5-15v18m5-15v12m4-8v4"/>',
  video:'<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>',
  face:'<circle cx="12" cy="12" r="8"/><path d="M9 10h.01m6 0h.01M9 15q3 2 6 0"/>',
  football:'<path d="M4 20C-1 15 5 6 11 4c4-2 7-2 9 0 5 5-1 14-7 16-4 2-7 2-9 0zM7 17 17 7m-8 5 3 3m0-6 3 3"/>',
  ball:'<circle cx="12" cy="12" r="9"/><path d="m12 8 4 3-2 5h-4l-2-5zm0-5v5m4 3 4-2m-6 7 2 4m-6-4-2 4m0-9-4-2"/>',
  bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  soccer:'<circle cx="12" cy="12" r="9"/><path d="m12 7 4 3-1.5 5h-5L8 10zM12 7V3m4 7 4-2m-5.5 7 3 4m-8-4-3 4M8 10 4 8"/>',
  basketball:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M6 5a9 9 0 0 1 0 14M18 5a9 9 0 0 0 0 14"/>',
  baseball:'<circle cx="12" cy="12" r="9"/><path d="M6 5c5 4 5 10 0 14m12-14c-5 4-5 10 0 14"/>',
  tennis:'<ellipse cx="14" cy="8" rx="5" ry="7" transform="rotate(40 14 8)"/><path d="m10 13-6 7m6-12 6 5m-3-9 6 5"/>',
  golf:'<path d="M12 20V3l8 3-8 3"/><ellipse cx="12" cy="20" rx="7" ry="2"/>',
  hockey:'<path d="m17 3-7 15H5a2 2 0 0 0 0 4h7L20 4M4 15h4"/>',
  boxing:'<path d="M7 20v-5l-3-4a2 2 0 0 1 3-2l2 2V6a4 4 0 0 1 8 0v1a3 3 0 0 1 3 3v3l-3 4v3zM7 17h10"/>',
  music:'<path d="M9 18V5l11-2v13"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/>',
  star:'<path d="m12 3 3 6 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  check:'<path d="m4 12 5 5L20 6"/>'
};
const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[name]+'</svg>';
const standaloneMode=matchMedia('(display-mode: standalone)');
const appInstalled=()=>standaloneMode.matches||navigator.standalone===true||
  window.movieDetectInstallCompleted||(!window.movieDetectInstallPrompt&&load('pwa-installed',false));
const installLabel='Install MovieDetectAI';
function installButton(className='plain'){
  return appInstalled()?'':'<button type="button" class="'+className+'" data-action="install" aria-label="'+installLabel+'">'+icon('download')+' '+installLabel+'</button>';
}
let installReminderUntil=load('pwa-reminder-until',0);
function syncInstallReminder(){
  const reminder=document.querySelector('#install-reminder');
  if(!reminder)return;
  if(window.movieDetectInstallCompleted||standaloneMode.matches||navigator.standalone===true)persist('pwa-installed',true);
  const appleMobile=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const safari=navigator.platform.startsWith('Mac')&&/Version\/(?:1[7-9]|[2-9]\d)\b.*Safari/.test(navigator.userAgent);
  const canPrompt=window.movieDetectInstallPrompt||appleMobile||safari;
  reminder.hidden=!(canPrompt&&route()==='/'&&window.top===window&&
    window.isSecureContext&&document.querySelector('meta[name="moviedetect-pwa"][content="enabled"]')&&
    !appInstalled()&&Date.now()>=installReminderUntil);
}
function dismissInstallReminder(){
  installReminderUntil=Date.now()+7*86400000;
  persist('pwa-reminder-until',installReminderUntil);
  syncInstallReminder();
}
async function installApp(){
  if(appInstalled())return;
  const prompt=window.movieDetectInstallPrompt;
  if(prompt && window.top===window){
    try{
      await prompt.prompt();
      const choice=await prompt.userChoice;
      if(choice?.outcome==='accepted'||choice?.outcome==='dismissed'){
        dismissInstallReminder();
        return;
      }
    }catch{}
    finally{window.movieDetectInstallPrompt=null;}
  }
  const url=location.origin+'/';
  const embedded=window.top!==window;
  show('<h2>Install MovieDetectAI</h2>'+
    (embedded?'<p>Open MovieDetect in its own browser tab to install it.</p><a class="button" href="'+escape(url)+'" target="_blank" rel="noopener">Open in browser</a>':'<p>Install MovieDetect from your browser’s menu.</p>')+
    '<ul class="install-steps"><li><strong>Chrome or Edge:</strong> Open the browser menu and select <strong>Install MovieDetect</strong>, or use the install icon in the address bar.</li><li><strong>iPhone or iPad:</strong> In Safari, choose <strong>Share → Add to Home Screen</strong> and enable <strong>Open as Web App</strong> if shown.</li><li><strong>Safari on Mac:</strong> Choose <strong>File → Add to Dock</strong>.</li></ul>');
}
const marks = ['text','mic','image','audio','video','face'];
const modes = ['Text','Voice','Image','Audio','Video','Face'];
const escape = value => String(value).replace(/[&<>"']/g,char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const formatMoney=(value,currency)=>new Intl.NumberFormat(state.language,{style:'currency',currency}).format(value/100);
const formatDate=value=>new Intl.DateTimeFormat(state.language,{dateStyle:'medium'}).format(new Date(value));
const artwork = id => '/art/'+id+'.jpg';
const personPath=/^\/people\/([1-9]\d{0,11})$/;
const route=()=>personPath.test(location.pathname)?'/people':pagePaths.includes(location.pathname)?location.pathname:'/';
let homeFeedData=initialHomeFeed;
const homeMovieIndex=new Map();
function indexHomeFeed(data){
  for(const movie of Object.values(data||{}).flat())homeMovieIndex.set(movie.id,movie);
}
indexHomeFeed(homeFeedData);
const titleById = id => homeMovieIndex.get(id)||titles.find(title => title.id === id);
const brand = () => '<a href="/" data-nav class="brand"><img src="/icon.svg?v=71" alt="" width="34" height="34">MovieDetectAI</a>';

function updateConnection(){
  const banner=document.querySelector('#connection-state');
  if(banner)banner.hidden=!state.offline;
}
function guestProgress(){
  const stored=load('guest-progress',{});
  if(!stored.bunny && Number(load('progress',0))>0){
    stored.bunny={titleId:'bunny',position:Number(load('progress',0)),duration:25,completed:false,updated:0};
  }
  return stored;
}
function resetViewer(){
  state.progress=guestProgress();
  state.recommendations=[];
  state.reminder=load('reminder',[]);
  state.releaseReminders=[];
  state.language=load('language','en');
  state.country=load('country',initialCountry());
  state.currency=load('currency','USD');
}
async function refreshViewer(){
  const userId=state.user?.id;
  if(!userId){resetViewer();return;}
  const data=await getJson('/api/viewer').catch(()=>null);
  if(!data||state.user?.id!==userId)return;
  for(const key of viewerFields)if(data.preferences?.[key])state[key]=data.preferences[key];
  state.reminder=data.reminders;
  state.releaseReminders=data.releaseReminders||[];
  state.progress=Object.fromEntries(data.progress.map(item=>[item.titleId,item]));
  for(const item of pendingProgress(userId)){
    if((state.progress[item.titleId]?.updated??0)<=item.updated)state.progress[item.titleId]=item;
  }
  void syncProgress(userId);
}
function resumePosition(id){
  const item=state.progress[id];
  return item && !item.completed && item.position>=2?item.position:0;
}
function continueWatching(){
  const resume=Object.values(state.progress).filter(item=>resumePosition(item.titleId)>0).sort((a,b)=>b.updated-a.updated)
    .map(item=>[titleById(item.titleId),item]).filter(([title])=>title && (title.sample||playable.includes(title.id))).slice(0,6);
  if(!resume.length)return '';
  const clock=seconds=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');
  return '<section class="section resume-section"><h2>Continue Watching</h2><div class="resume-grid">'+resume.map(([title,item])=>
    '<button type="button" class="resume-card" data-action="'+(title.type==='tv'?'title':'stream-title')+'" data-value="'+title.id+'">'+
    '<img src="'+poster(title)+'" alt=""><span><strong>'+title.title+'</strong><small>Resume at '+clock(item.position)+'</small>'+
    '<progress max="'+item.duration+'" value="'+item.position+'" aria-label="Playback progress"></progress></span>'+icon('play')+'</button>'
  ).join('')+'</div></section>';
}
function trackPlayback(video,id){
  const userId=state.user?.id;
  let last=null,ready=false;
  function save(force=false){
    if(!ready || (state.user?.id??null)!==(userId??null))return;
    const position=video.currentTime;
    const duration=video.duration;
    if(!Number.isFinite(duration)||duration<=0||duration>86400||!Number.isFinite(position))return;
    const completed=video.ended;
    if(position<.5 && !last && !completed)return;
    if(last&&Math.abs(last.position-position)<(force ? .15 : 4)&&last.completed===completed)return;
    const item={titleId:id,position,duration,completed,updated:Date.now()};
    last=item;
    state.progress[id]=item;
    if(userId){queueProgress(userId,item);void syncProgress(userId);}
    else persist('guest-progress',state.progress);
  }
  tracking={video,flush:()=>save(true)};
  const restore=()=>{
    const position=resumePosition(id);
    if(position && position<video.duration-.5)video.currentTime=position;
    ready=true;
  };
  if(video.readyState>=1)restore();else video.addEventListener('loadedmetadata',restore,{once:true});
  video.addEventListener('timeupdate',()=>save());
  for(const event of ['pause','ended','seeked'])video.addEventListener(event,()=>save(true));
}
function stopTracking(){
  if(!tracking)return;
  tracking.flush();
  tracking=null;
}
async function saveEventReminder(id,button){
  const saved=!state.reminder.includes(id);
  button.disabled=true;
  try{
    if(state.user){
      const data=await post('/api/viewer/reminders',{eventId:id,saved});
      state.reminder=data.reminders;
    }else{
      state.reminder=toggle(state.reminder,id);persist('reminder',state.reminder);
    }
    if(['/library','/watchlist'].includes(route()))render();
    eventDetail(id);
    announce(saved?'Event saved to your library.':'Event removed from your library.');
  }catch(error){announce(error.message,true);}
  finally{button.disabled=false;}
}
async function findClueMatches(clue,previous=''){
  const combined=previous?(previous.slice(0,Math.max(0,999-clue.length))+' '+clue).trim():clue;
  let result;
  try{
    if(state.offline)throw new TypeError('Offline');
    result=await post(previous?'/api/search/refine':'/api/detect',previous?
      {query:previous.slice(0,Math.max(0,999-clue.length)),answer:clue,language:state.language}:
      {clue,language:state.language});
  }catch(error){
    if(!(error instanceof TypeError))throw error;
    result={results:matchCatalog(combined,titles),engine:'offline-catalog'};
  }
  return {combined,result};
}
async function searchClue(clue){
  const {result}=await findClueMatches(clue);
  applyTextResult(clue,result);
}
async function refreshLiveEvents(){
  if(!['/','/live','/sports','/library','/watchlist'].includes(route())||state.offline)return;
  const response=await getJson('/api/events/live').catch(()=>null);
  if(!response)return;
  const next=withEventIcons(response.results||[]);
  if(JSON.stringify(next)===JSON.stringify(liveEvents))return;
  liveEvents=next;
  events=liveEvents.length?liveEvents:fallbackEvents;
  if(!dialog.open&&route()==='/'){
    const section=main.querySelector('.home-events');
    if(section){endPreview({resumeHero:true});section.outerHTML=homeEvents();populateHighlights();}
  }else if(!dialog.open&&['/live','/sports','/library','/watchlist'].includes(route()))render();
}
const consentCookie='md_cookie_choice';
function cookieChoice(){
  return document.cookie.split(';').map(value=>value.trim()).find(value=>value.startsWith(consentCookie+'='))?.split('=').at(-1);
}
const optionalCookiesAllowed=()=>cookieChoice()==='optional';
function cookiePanel(){
  let panel=document.querySelector('#cookie-preferences');
  if(panel)return panel;
  panel=document.createElement('aside');
  panel.id='cookie-preferences';
  panel.className='cookie-preferences';
  panel.setAttribute('aria-label','Cookie preferences');
  panel.hidden=true;
  panel.innerHTML='<h2>Your cookie choices</h2><p>Essential cookies keep you signed in. Optional cookies support analytics and recommendations based on your signed-in viewing history.</p>'+
    '<div class="detail-actions"><button class="button outline" type="button" data-cookie-choice="essential">Essential only</button>'+
    '<button class="button" type="button" data-cookie-choice="optional">Allow optional cookies</button></div>'+
    '<a href="/privacy" target="_blank" rel="noopener">Privacy policy</a>';
  panel.addEventListener('click',event=>{
    const choice=event.target.closest('[data-cookie-choice]')?.dataset.cookieChoice;
    if(!choice)return;
    const previous=cookieChoice();
    document.cookie=consentCookie+'='+choice+'; Max-Age=15552000; Path=/; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');
    panel.hidden=true;
    if(previous==='optional'&&choice==='essential'){
      for(const name of document.cookie.split(';').map(value=>value.trim().split('=')[0]).filter(name=>/^_ga(?:_|$)/.test(name))){
        for(const domain of ['',location.hostname])document.cookie=name+'=; Max-Age=0; Path=/'+(domain?'; Domain='+domain:'');
      }
      location.reload();
    }else if(choice==='optional'){
      const path=route();
      void firebaseConfigRequest?.then(async ({config})=>{
        if(!config||!optionalCookiesAllowed()||route()!==path)return;
        const {recordFirebasePage}=await import(firebaseClientModule);
        if(optionalCookiesAllowed()&&route()===path)await recordFirebasePage(config,path);
      }).catch(()=>{});
      if(!main.querySelector('.catalog-ad'))mountCatalogAd(path);
    }
  });
  document.body.append(panel);
  return panel;
}
function renderChrome() {
  syncInstallReminder();
  document.documentElement.lang = state.language;
  document.documentElement.dataset.theme=state.user?.theme||load('theme','dark');
  updateConnection();
  document.querySelector('#header').innerHTML = '<div class="header-inner">'+brand()+
    '<nav aria-label="Main navigation">'+routes.map((path,i)=>'<a href="'+path+'" data-nav '+(route()===path?'aria-current="page"':'')+'>'+t(routeNames[i])+'</a>').join('')+'</nav>'+
    '<div class="header-actions">'+(appInstalled()?'':'<button type="button" class="icon-button header-install" data-action="install" title="Install MovieDetect" aria-label="Install MovieDetect">'+icon('download')+'</button>')+'<button type="button" class="icon-button" data-action="settings" aria-label="'+t('Language and currency')+'">'+icon('globe')+'</button><button type="button" class="button outline button-small" data-action="plans" aria-haspopup="dialog">'+t('Plans')+'</button>'+(state.user?'<button type="button" class="button button-small" data-action="profile" aria-haspopup="dialog">Profile</button>':'<a href="/signin" data-nav class="sign-link">Sign In</a><a href="/signup" data-nav class="button button-small">Get Started</a>')+'<button type="button" class="icon-button mobile-menu" data-action="mobile-menu" aria-label="Open navigation">'+icon('menu')+'</button></div></div>';
  const footer=document.querySelector('#footer');
  const authRoute=['/signin','/signup'].includes(route());
  footer.hidden=authRoute;
  if(authRoute){footer.replaceChildren();return;}
  footer.innerHTML = '<section class="footer-help"><h2>Need Help?</h2><p>Use support and pricing when you need account help, subscription changes, or provider setup guidance.</p><div><button type="button" data-action="support" class="button button-small">Contact Support</button><button type="button" data-action="plans" class="button outline button-small">View Plans</button></div></section>'+
    '<div class="footer-inner footer-links">'+Object.entries(footerGroups).map(([group,links])=>'<section><h2>'+group+'</h2>'+links.map(([label,path])=>path==='/profile'&&state.user?'<button type="button" class="plain footer-plan" data-action="profile">'+label+'</button>':path==='/contact'?'<button type="button" class="plain footer-plan" data-action="support">'+label+'</button>':path==='/pricing'?'<button type="button" class="plain footer-plan" data-action="plans">'+label+'</button>':'<a href="'+path+'" data-nav>'+label+'</a>').join('')+'</section>').join('')+'</div>'+
    '<div class="footer-inner footer-base">'+brand()+'<small>© '+new Date().getFullYear()+' MovieDetect. All rights reserved.</small><button class="plain" type="button" data-action="settings">'+icon('globe')+' '+t('Language and currency')+'</button>'+
    installButton()+'<button type="button" class="plain" data-action="cookie-settings">Cookie choices</button></div><button type="button" class="button ask-ai" data-action="assistant">✦ Ask AI</button>';
}
const dismissedHeroOverlays=new Set();
function heroDismiss(overlay,label){
  return '<button type="button" class="icon-button hero-dismiss" data-action="hero-dismiss" data-value="'+overlay+'" aria-label="'+label+'">'+icon('close')+'</button>';
}
function syncHeroOverlays(){
  if(!heroPlayback.playing)dismissedHeroOverlays.clear();
  document.querySelectorAll('[data-hero-overlay]').forEach(overlay=>{
    overlay.hidden=dismissedHeroOverlays.has(overlay.dataset.heroOverlay);
    overlay.querySelector('.hero-dismiss').hidden=!heroPlayback.playing;
  });
  document.querySelector('#featured')?.classList.toggle('hero-unobstructed',Boolean(document.querySelector('.hero-search'))&&dismissedHeroOverlays.size===2);
}
function detectBox(onHome=false) {
  const input = onHome
    ? '<textarea id="clue" name="clue" required maxlength="1000" rows="3" placeholder="'+t('Describe a scene, an actor, or a line you remember…')+'">'+escape(state.clue)+'</textarea>'
    : '<input id="clue" name="clue" required maxlength="1000" value="'+escape(state.clue)+'" placeholder="'+t('Describe a scene, an actor, or a line you remember…')+'">';
  return '<section class="detect-block'+(onHome?' hero-search':'')+'"'+(onHome?' data-hero-overlay="search"':'')+'>'+(onHome?heroDismiss('search','Hide movie search'):'<div class="spark" aria-hidden="true">✦</div>')+
    '<h1>'+(onHome?(translations[state.language]?.['Discover Movies with AI'] || 'Discover Movies with AI'):t('What do you remember?'))+'</h1>'+
    '<p>'+(onHome?'Describe the movie, ask, upload a frame, or identify an unforgettable scene.':'Find a movie from a scene, a quote, or whatever stuck with you.')+'</p><form id="detect-form" class="search-box">'+
    '<div class="modes" aria-label="Detection modes">'+modes.map((mode,i)=>'<button type="button" class="mode '+(i?'mode-pending':'selected')+'" data-action="mode" data-value="'+i+'" aria-pressed="'+(!i)+'">'+icon(marks[i])+t(mode)+'</button>').join('')+'</div>'+
    '<div class="search-input"><label class="sr-only" for="clue">'+t('Detect')+'</label>'+input+'<button class="button" type="submit">'+(onHome?'':icon('search')+' ')+t('Detect')+'</button></div></form>'+
    (onHome?'':'<div class="examples"><span>Try a clue</span><button data-action="example" data-value="red pill or blue pill">“red pill or blue pill”</button><button data-action="example" data-value="giant sandworms on a desert planet">“giant sandworms”</button></div>')+'</section>';
}
const catalogFeatures={
  '/movies':[{id:'maverick',image:'maverick-backdrop'},{id:'dune',image:'dune-backdrop'}],
  '/tv-shows':[{id:'severance',image:'severance'}]
};
function heroFeatures(){
  if(route()==='/'){
    const upcomingWithTrailers=(homeFeedData?.hero||[]).filter(movie=>titleById(movie.id)?.trailer);
    if(upcomingWithTrailers.length)return upcomingWithTrailers.map(movie=>({id:movie.id,art:movie.backdropUrl||movie.posterUrl}));
    return features.filter(feature=>titleById(feature.id)?.trailer);
  }
  return catalogFeatures[route()]||features;
}
function currentFeature(){const list=heroFeatures();return list[state.hero%list.length];}
function featuredTitle(){return titleById(currentFeature()?.id);}

function playerUrl(title,expanded=false,inline=false) {
  const params=new URLSearchParams({
    autoplay:expanded || inline || heroPlayback.playing ? '1':'0', controls:expanded?'1':'0',
    mute:inline || heroPlayback.muted?'1':'0', playsinline:'1', rel:'0', enablejsapi:'1',
    origin:location.origin
  });
  if(!expanded){params.set('loop','1');params.set('playlist',title.trailer);}
  return playerOrigin+'/embed/'+title.trailer+'?'+params;
}
function heroVisual() {
  const feature=currentFeature();
  const title=featuredTitle();
  return '<div class="hero-visual" style="--art:url('+escape(feature?.art||artwork(feature?.image||'hero'))+')" aria-hidden="true">'+
    (title?.trailer&&!heroPlayback.expanded?'<iframe id="hero-player" tabindex="-1" title="Background trailer" src="'+escape(playerUrl(title))+'" allow="autoplay; encrypted-media" referrerpolicy="strict-origin-when-cross-origin"></iframe>':'')+
    '</div>';
}
function heroTitle() {
  const title=featuredTitle();
  if(!title)return '';
  return '<div class="hero-title-overlay" data-hero-overlay="title">'+heroDismiss('title','Hide featured movie details')+'<button type="button" class="hero-title-card" data-action="title" data-value="'+title.id+'"><span class="eyebrow">'+(route()==='/'&&releaseDate(title)>new Date().toISOString().slice(0,10)?'Upcoming release':'Now discovering')+'</span>'+
    '<strong>'+escape(title.title)+'</strong><span class="hero-description">'+escape(title.description)+'</span><span class="metadata">'+(title.releaseDate?releaseDateLabel(title.releaseDate):title.year)+
    ' <span>·</span> '+title.genre+(title.rating?' <span>·</span> '+title.rating+'/10':'')+'</span></button></div>';
}
function heroControls() {
  if(!featuredTitle()?.trailer)return '';
  const playing=heroPlayback.playing;
  const audio=heroPlayback.muted?'Unmute trailer':'Mute trailer';
  return '<div class="hero-controls" aria-label="Featured trailer controls">'+
    '<button type="button" class="hero-play" data-action="hero-play">'+icon(playing?'pause':'play')+(playing?'Pause':'Play')+'</button>'+
    '<button type="button" class="icon-button" data-action="hero-mute" title="'+audio+'" aria-label="'+audio+'">'+icon(heroPlayback.muted?'mute':'volume')+'</button>'+
    '<button type="button" class="icon-button" data-action="hero-expand" title="Expand trailer" aria-label="Expand trailer">'+icon('expand')+'</button></div>';
}
function hero(catalogHeading=''){
  const content=catalogHeading?'<div class="catalog-feature-heading"><h1>'+catalogHeading+'</h1></div>':detectBox(true);
  return '<section id="featured" class="home-hero'+(catalogHeading?' catalog-feature':'')+'">'+heroVisual()+'<div class="hero-shade"></div>'+
    content+'<div class="hero-overlays">'+heroTitle()+heroControls()+'</div></section>';
}
function refreshHero(parts=['.hero-visual','.hero-title-overlay','.hero-controls']) {
  const renderPart={'.hero-visual':heroVisual,'.hero-title-overlay':heroTitle,'.hero-controls':heroControls};
  for(const part of parts){
    const fragment=document.createRange().createContextualFragment(renderPart[part]());
    const previous=document.querySelector('#featured '+part);
    if(previous)previous.replaceWith(fragment);
    else if(part==='.hero-title-overlay')document.querySelector('.hero-overlays')?.prepend(fragment);
    else if(part==='.hero-controls')document.querySelector('.hero-overlays')?.append(fragment);
  }
  if(parts.includes('.hero-visual')) connectHeroPlayer();
  syncHeroOverlays();
}
function connectHeroPlayer() {
  const player=document.querySelector('#hero-player');
  player?.addEventListener('load',()=>{
    player.contentWindow?.postMessage(JSON.stringify({event:'listening',id:'hero-player'}),playerOrigin);
  },{once:true});
}
window.addEventListener('message',event=>{
  const fullPlayer=dialog.open&&modal.querySelector('[data-full-youtube]');
  if(fullPlayer&&event.origin===playerOrigin&&event.source===fullPlayer.contentWindow){
    let message;
    try{message=typeof event.data==='string'?JSON.parse(event.data):event.data;}catch{return;}
    if(message?.event==='onError')fullPlayer.dispatchEvent(new Event('error'));
    else if(message?.event==='onAutoplayBlocked')fullPlayer.dispatchEvent(new Event('provider-stopped'));
    else{
      const playbackState=message?.event==='onStateChange'?message.info:message?.info?.playerState;
      const transition={0:'stopped',1:'playing',2:'stopped',3:'buffering'}[playbackState];
      if(message?.info?.duration)fullPlayer.dispatchEvent(new CustomEvent('provider-duration',{detail:message.info.duration}));
      if(transition)fullPlayer.dispatchEvent(new Event('provider-'+transition));
    }
    return;
  }
  if(event.origin===playerOrigin && event.source && event.source===inlinePreview?.player?.contentWindow){receivePreviewEvent(event.data);return;}
  const player=document.querySelector('#hero-player');
  if(event.origin!==playerOrigin || !player || event.source!==player.contentWindow) return;
  let data;
  try { data=typeof event.data==='string'?JSON.parse(event.data):event.data; } catch { return; }
  if(data?.event==='onReady'){
    heroCommand(heroPlayback.muted?'mute':'unMute');
    heroCommand(heroPlayback.playing && !inlinePreview?'playVideo':'pauseVideo');
  }
  const playerState=data?.event==='onStateChange'?data.info:data?.info?.playerState;
  if(playerState===1)player.classList.add('is-playing');
  if(playerState===2 && heroPlayback.playing && !dialog.open && !inlinePreview && !document.hidden){
    heroPlayback.playing=false;
    refreshHero(['.hero-controls']);
    scheduleHero();
  }
  if(data?.event==='onError') player.classList.remove('is-playing');
});
function scheduleHero() {
  clearTimeout(heroPlayback.timer);
  if(!document.querySelector('#featured') || heroFeatures().length<2 || !heroPlayback.playing || heroPlayback.expanded || inlinePreview || dialog.open || document.hidden) return;
  heroPlayback.timer=setTimeout(()=>{
    state.hero=(state.hero+1)%heroFeatures().length;
    refreshHero();
    scheduleHero();
  },11000);
}
function playerCommand(player,command) {
  player?.contentWindow?.postMessage(JSON.stringify({event:'command',func:command,args:[]}),playerOrigin);
}
function heroCommand(command) { playerCommand(document.querySelector('#hero-player'),command); }
function toggleHeroPlayback() {
  heroPlayback.playing=!heroPlayback.playing;
  heroCommand(heroPlayback.playing?'playVideo':'pauseVideo');
  refreshHero(['.hero-controls']);
  document.querySelector('[data-action="hero-play"]')?.focus({preventScroll:true});
  scheduleHero();
}
function toggleHeroAudio() {
  heroPlayback.muted=!heroPlayback.muted;
  heroCommand(heroPlayback.muted?'mute':'unMute');
  refreshHero(['.hero-controls']);
  document.querySelector('[data-action="hero-mute"]')?.focus({preventScroll:true});
}
function expandHero() {
  const title=featuredTitle();
  heroPlayback.expanded=true;
  refreshHero(['.hero-visual']);
  scheduleHero();
  dialog.classList.add('hero-expanded');
  show('<iframe class="expanded-player" title="'+title.title+' trailer" src="'+escape(playerUrl(title,true))+'" allow="autoplay; encrypted-media; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>'+
    '<div class="expanded-actions"><button type="button" class="button" data-action="close">'+icon('minimize')+' Minimize</button></div>');
  modal.querySelector('.close')?.remove();
  modal.querySelector('[data-action="close"]').focus();
}
function poster(title) { return title.posterUrl||artwork(title.poster || title.id); }
function cards(items,{featured=false,upcoming=false,editorial=false}={}) {
  return '<div class="poster-grid">'+items.map(title=>{
    const saved=state.user?.saved.includes(title.id);
    const notify=upcoming?'<button type="button" class="icon-button release-card-action" data-action="notify-title" data-value="'+title.id+'" aria-label="Notify Me about '+escape(title.title)+'" title="Notify me">'+icon('bell')+'</button>':'';
    const tools='<div class="card-controls">'+previewControls(title.trailer,title.id,upcoming)+notify+
      '<button type="button" class="icon-button" data-action="card-save" data-value="'+title.id+'" aria-label="'+escape((saved?'Remove ':'Add ')+title.title+(saved?' from watchlist':' to watchlist'))+'">'+icon(saved?'check':'plus')+'</button></div>';
    const date=upcoming?releaseDateLabel(releaseDate(title)):title.year;
    const label='Details for '+title.title;
    const card=posterCard({...title,lookupPreviewId:title.id},poster(title),
      '<button type="button" class="card-open" data-action="title" data-value="'+title.id+'" aria-label="'+escape(label)+'"></button>',
      tools,date,featured);
    return editorial?'<div class="coming-soon-item">'+card+
      (title.description?'<p>'+escape(title.description)+'</p>':'')+'</div>':card;
  }).join('')+'</div>';
}
const validPreview=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{11}$/.test(id);
function previewControls(id,lookupId,iconOnly=false){
  return validPreview(id)||lookupId?'<button type="button" class="card-play'+(iconOnly?' card-play-icon':'')+'" data-action="card-preview" title="Play preview" aria-label="Play preview">'+icon('play')+(iconOnly?'':'<span>Play preview</span>')+'</button>'+
    '<button type="button" class="icon-button card-mute" data-action="card-mute" aria-label="Unmute preview">'+icon('mute')+'</button>':'';
}
function previewAttributes(id,title,lookupId){
  return validPreview(id)||lookupId?' data-preview-id="'+(validPreview(id)?id:'')+'" data-preview-title="'+escape(title)+'"'+
    (lookupId?' data-preview-lookup="'+escape(lookupId)+'"':''):'';
}
function posterCard(title,art,open,controls,date=title.year,featured=false){
  return '<article class="rail-card"'+(title.id?' data-title="'+escape(title.id)+'"':'')+(featured?' data-featured':'')+previewAttributes(title.trailer,title.title,title.lookupPreviewId)+
    '><img src="'+escape(art)+'" alt="" loading="lazy"><div class="card-video"></div>'+open+
    '<span class="preview-state" aria-hidden="true"></span><div class="card-caption"><strong>'+escape(title.title)+'</strong><div><span>'+escape(date)+'</span>'+
    (title.rating?'<span class="card-rating"><b aria-hidden="true">★</b> '+escape(title.rating)+'</span>':'')+'</div></div>'+controls+'</article>';
}
function updatePreview() {
  if(!inlinePreview) return;
  const {card,playing,muted,loaded,failed}=inlinePreview;
  card.classList.toggle('preview-visible',loaded && playing && !failed);
  const toggle=card.querySelector('[data-action="card-preview"]');
  if(toggle){
    const label=playing?'Pause preview':'Play preview';
    toggle.innerHTML=icon(playing?'pause':'play')+'<span>'+(playing?'Pause':'Play')+'</span>';
    toggle.setAttribute('aria-label',label);
    toggle.title=label;
  }
  const sound=card.querySelector('.card-mute');
  if(sound){
    sound.innerHTML=icon(muted?'mute':'volume');
    sound.setAttribute('aria-label',muted?'Unmute preview':'Mute preview');
  }
  card.querySelector('.preview-state').textContent=failed?'Preview unavailable':playing?(loaded?'Preview playing':'Loading preview…'):'Preview paused';
}
function receivePreviewEvent(payload) {
  let data;
  try { data=typeof payload==='string'?JSON.parse(payload):payload; } catch { return; }
  if(data?.event==='onReady') {
    playerCommand(inlinePreview.player,inlinePreview.muted?'mute':'unMute');
    playerCommand(inlinePreview.player,inlinePreview.playing?'playVideo':'pauseVideo');
  }
  const status=data?.event==='onStateChange'?data.info:data?.info?.playerState;
  if(status===1){inlinePreview.loaded=true;inlinePreview.failed=false; clearTimeout(inlinePreview.loadTimer);}
  if(data?.event==='onError'){inlinePreview.failed=true;clearTimeout(inlinePreview.loadTimer);}
  updatePreview();
}
function endPreview({resumeHero=true}={}) {
  if(previewLookup){
    previewLookup.card.querySelector('.preview-state').textContent='';
    previewLookup=null;
  }
  if(!inlinePreview) return;
  const {card,player,loadTimer}=inlinePreview;
  clearTimeout(loadTimer);
  inlinePreview=null;
  player.remove();
  card.classList.remove('preview-active','preview-visible');
  const toggle=card.querySelector('[data-action="card-preview"]');
  if(toggle)toggle.innerHTML=icon('play')+'<span>Play preview</span>';
  card.querySelector('.preview-state').textContent='';
  if(resumeHero && heroPlayback.playing && !dialog.open && !document.hidden) heroCommand('playVideo');
  scheduleHero();
}
let previewLookup=null;
async function requestPreview(card,{hover=false,mute=false}={}){
  if(validPreview(card.dataset.previewId)){
    startPreview(card);
    if(mute&&inlinePreview?.card===card)togglePreviewAudio(card);
    return;
  }
  const id=card.dataset.previewLookup;
  if(!id||previewLookup?.card===card)return;
  endPreview();
  const slot=card.querySelector('.preview-state');
  const request={card};
  previewLookup=request;
  slot.innerHTML=loadingStatus('Finding preview…');
  const result=await getJson('/api/title-preview?'+new URLSearchParams({id})).catch(()=>null);
  if(previewLookup!==request)return;
  previewLookup=null;
  if(!card.isConnected||(hover&&!card.matches(':hover'))||(dialog.open&&!dialog.contains(card))){
    slot.textContent='';
    return;
  }
  if(!validPreview(result?.trailer)){
    slot.textContent='Preview unavailable';
    return;
  }
  card.dataset.previewId=result.trailer;
  startPreview(card);
  if(mute&&inlinePreview?.card===card)togglePreviewAudio(card);
}
function startPreview(card) {
  const title={title:card.dataset.previewTitle,trailer:card.dataset.previewId};
  if(!validPreview(title.trailer) || inlinePreview?.card===card) return;
  endPreview({resumeHero:false});
  heroCommand('pauseVideo');
  const player=document.createElement('iframe');
  player.title=title.title+' preview';
  player.tabIndex=-1;
  player.allow='autoplay; encrypted-media';
  player.referrerPolicy='strict-origin-when-cross-origin';
  player.addEventListener('load',()=>player.contentWindow?.postMessage(JSON.stringify({event:'listening',id:'card-'+title.trailer}),playerOrigin),{once:true});
  player.addEventListener('error',()=>{
    if(inlinePreview?.player===player){inlinePreview.failed=true;updatePreview();}
  },{once:true});
  inlinePreview={card,player,playing:true,muted:true,loaded:false,failed:false,loadTimer:setTimeout(()=>{
    if(inlinePreview?.player===player && !inlinePreview.loaded){inlinePreview.failed=true;updatePreview();}
  },8500)};
  card.classList.add('preview-active');
  player.src=playerUrl(title,false,true);
  card.querySelector('.card-video').append(player);
  scheduleHero();
  updatePreview();
}
function togglePreview(card) {
  if(inlinePreview?.card!==card)return requestPreview(card);
  if(inlinePreview.failed){endPreview({resumeHero:false});return startPreview(card);}
  inlinePreview.playing=!inlinePreview.playing;
  playerCommand(inlinePreview.player,inlinePreview.playing?'playVideo':'pauseVideo');
  updatePreview();
}
function togglePreviewAudio(card) {
  if(inlinePreview?.card!==card)return requestPreview(card,{mute:true});
  if(!inlinePreview || inlinePreview.card!==card) return;
  inlinePreview.muted=!inlinePreview.muted;
  playerCommand(inlinePreview.player,inlinePreview.muted?'mute':'unMute');
  updatePreview();
}
let assistantMessages=[];
let assistantQuery='';
let assistantFromResults=false;
let resultReturn=null;
let detailReturn=null;
const savedTitle=id=>(state.user?.saved||state.saved).includes(id);
const attribution=title=>title.reason||(title.matched?.length?'Matched clues: '+title.matched.join(', '):'This title is a possible match for your clue.');
function confidenceBadge(title){
  return Number.isFinite(title.confidence)&&title.confidence>0&&title.confidence<=1?
    '<span class="match-badge">'+Math.round(title.confidence*100)+'% match</span>':'';
}
function titleMeta(title){
  return '<div class="detail-meta"><span>'+title.year+'</span>'+
    (title.runtime?'<span>'+title.runtime+'m</span>':'')+
    (title.rating?'<span><b aria-hidden="true">★</b> '+title.rating+'</span>':'')+'</div>';
}
function genreTags(title){return '<div class="detail-tags">'+(title.genres||[title.genre]).map(genre=>'<span>'+escape(genre)+'</span>').join('')+'</div>';}
let resultMarket='';
function resultWatchPanel(title){
  const display=new Intl.DisplayNames(state.language,{type:'region'});
  const options=markets.map(code=>({code,name:display.of(code)||code}))
    .sort((a,b)=>a.name.localeCompare(b.name,state.language));
  const viewLink=playable.includes(title.id)?
    '<button type="button" class="button outline" data-action="result-watch" data-value="'+title.id+'">'+
    (title.openFilm?'Free full film details':'MovieDetect playback details')+'</button>':'';
  return '<section class="result-watch" aria-label="Legal watch options"><header><h4>Legal Watch Options</h4>'+
    (capabilities.watchProviders?'<label>Viewing market<select>'+options.map(({code,name})=>
      '<option value="'+code+'">'+escape(name)+'</option>').join('')+'</select></label>':'')+'</header>'+
    viewLink+(capabilities.watchProviders?'<div class="regional-providers" aria-live="polite"></div>':
      '<p class="subtle">Regional provider listings are currently unavailable.</p>')+'</section>';
}


function showResults({scroll=0,focusAction='',focusId=''}={}){
  const [best,...alternatives]=state.matches||[];
  const count=state.matches?.length||0;
  const summary='Found '+count+' '+(count===1?'match':'matches')+(state.clue?' for “'+escape(state.clue)+'”':'');
  const engine=state.engine==='ai-catalog'?'AI-assisted search':state.engine==='offline-catalog'?'Offline catalog search':state.engine==='local-visual'?'Visual catalog search':'Catalog search';
  const follow=state.followUp||'Add a scene, quote, or actor to narrow the results.';
  const resultCards=alternatives.length?'<section class="other-matches"><h3>Other Matches</h3><div class="other-match-grid">'+alternatives.map(title=>
    '<button type="button" class="alternate-match result-card" data-action="result-title" data-value="'+title.id+'"><img src="'+poster(title)+'" alt="" loading="lazy">'+
    '<span><strong>'+escape(title.title)+'</strong><small>'+title.year+'</small></span>'+confidenceBadge(title)+'</button>').join('')+'</div></section>':'';
  const refinement='<section class="search-refine"><div><strong>'+engine+'</strong><p>'+escape(follow)+'</p></div>'+
    '<button type="button" class="button outline" data-action="result-refine">Continue with AI</button></section>';
  const bestCard=best?'<article class="best-match-card" style="--result-art:url('+artwork(best.backdrop||best.poster||best.id)+')">'+
    '<button type="button" class="best-poster" data-action="result-title" data-value="'+best.id+'" aria-label="Details for '+escape(best.title)+'"><img src="'+poster(best)+'" alt=""></button>'+
    '<div class="best-match-content"><div class="best-match-heading"><div><small class="result-eyebrow">Best Match</small><h3>'+escape(best.title)+'</h3></div>'+confidenceBadge(best)+'</div>'+
    titleMeta(best)+genreTags(best)+'<p>'+escape(best.description)+'</p>'+
    '<div class="detail-actions"><button type="button" class="button" data-action="result-title" data-value="'+best.id+'">Open Match</button>'+
    watchlistButton(best.id,'result-save')+
    '<button type="button" class="button outline" data-action="result-info" data-value="'+best.id+'">More Info</button></div>'+
    resultWatchPanel(best)+'<details class="match-reason"><summary>Why this matched</summary><p>'+escape(attribution(best))+'</p></details></div></article>':
    '<p class="empty" role="status">No match in the catalog. Try a more distinctive clue.</p>';
  const results='<section id="results" class="result-screen" tabindex="-1"><header><h2>Search Results</h2><p>'+summary+'</p></header>'+
    bestCard+refinement+resultCards+'</section>';
  show(results,'results');
  const watchPanel=modal.querySelector('.result-watch');
  if(watchPanel&&capabilities.watchProviders){
    const market=watchPanel.querySelector('select');
    const listing=watchPanel.querySelector('.regional-providers');
    market.value=resultMarket||state.country;
    const load=()=>{resultMarket=market.value;void loadWatchOptions(best.id,listing,market.value);};
    market.addEventListener('change',load);
    load();
  }
  const target=focusAction&&modal.querySelector('[data-action="'+CSS.escape(focusAction)+'"]'+(focusId?'[data-value="'+CSS.escape(focusId)+'"]':''));
  (target||modal.querySelector('#results')).focus({preventScroll:true});
  dialog.scrollTop=scroll;
}
function openResultView(id,button){
  resultReturn={scroll:dialog.scrollTop,focusAction:button.dataset.action,focusId:id};
  detail(id,{fromResults:true});
}
function watchlistButton(id,action='save'){
  const saved=savedTitle(id);
  return '<button type="button" class="button outline" data-action="'+action+'" data-value="'+id+'" aria-pressed="'+saved+'">'+icon(saved?'check':'plus')+' '+(saved?'Saved to Watchlist':'Add to Watchlist')+'</button>';
}
function railButtons(){
  return '<div class="rail-controls"><button class="icon-button" type="button" data-action="rail-prev" aria-label="Previous titles">'+icon('left')+'</button><button class="icon-button" type="button" data-action="rail-next" aria-label="Next titles">'+icon('right')+'</button></div>';
}
function shelf(label,items,path='/movies',options={}) {
  const buttons=items.length>1?railButtons():'';
  return '<section class="section home-shelf"'+(options.id?' id="'+options.id+'"':'')+'><div class="section-head"><h2>'+label+'</h2><div class="shelf-actions">'+(path?'<a href="'+path+'" data-nav>'+t('View all')+' '+icon('arrow')+'</a>':'')+buttons+'</div></div>'+(items.length?cards(items,{featured:true,upcoming:options.upcoming}):'<p class="empty">No upcoming releases are scheduled for this market.</p>')+'</section>';
}
function moveRail(button,direction) {
  const rail=button.closest('.home-shelf').querySelector('.poster-grid');
  const first=rail.firstElementChild;
  if(first) rail.scrollBy({left:direction*(first.getBoundingClientRect().width+16)*2,behavior:reducedMotion.matches?'instant':'smooth'});
}
const sortedMovies=[...movies].sort((a,b)=>(b.rating||0)-(a.rating||0));
const newestShows=[...shows].sort((a,b)=>(b.premiere || b.year+'-01-01').localeCompare(a.premiere || a.year+'-01-01'));
const trendingMovies=['blade','dune','matrix','maverick','avatar','oppenheimer','barbie','everything','interstellar','dune-two'].map(titleById).filter(Boolean);
const trendingShows=['alien-earth','knight-seven','severance','pitt','fallout','lastofus','wednesday','dragon'].map(titleById).filter(Boolean);
const recommendedShows=['andor','shogun','arcane','dark','bear','penguin','silo','paradise'].map(titleById).filter(Boolean);
const releaseDate=title=>title.releaseDates?.[state.country]||title.releaseDate||title.nextEpisode||'';
const releaseDateLabel=date=>date?new Intl.DateTimeFormat(state.language,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z')):'Date pending';
const releaseKinds={release:'Release date',provider:'Legal provider availability',playback:'MovieDetect playback'};
function upcomingMovies(){
  const today=new Date().toISOString().slice(0,10);
  return movies.filter(title=>releaseDate(title)>=today).sort((a,b)=>releaseDate(a).localeCompare(releaseDate(b)));
}
function newMovies(){
  return [...movies].filter(title=>!title.sample&&!title.releaseDates).sort((a,b)=>b.year-a.year).slice(0,9);
}
let scheduledShows=[];
let scheduleRequest;
function upcomingShows() {
  const today=new Date().toISOString().slice(0,10);
  const upcoming=[...shows.filter(title=>title.nextEpisode&&title.nextEpisode>=today),...scheduledShows];
  const unique=new Map();
  for(const title of upcoming){
    const key=title.title.toLowerCase();
    if(!unique.has(key)||title.nextEpisode<unique.get(key).nextEpisode)unique.set(key,title);
  }
  return [...unique.values()].sort((a,b)=>a.nextEpisode.localeCompare(b.nextEpisode)).slice(0,16);
}
function loadUpcomingEpisodes(){
  const section=main.querySelector('#upcoming-shows');
  if(!section)return;
  scheduleRequest??=getJson('/api/schedule/upcoming').catch(()=>{scheduleRequest=null;return {};});
  return scheduleRequest.then(data=>{
    if(!data.shows?.length||!section.isConnected)return;
    scheduledShows=data.shows;
    indexHomeFeed({schedule:scheduledShows});
    if(section.contains(inlinePreview?.card))endPreview();
    section.outerHTML=shelf('Upcoming Episodes',upcomingShows(),'/tv-shows',{upcoming:true,id:'upcoming-shows'});
  });
}
function home() {
  const rows=homeFeedData||{};
  const movieRows=[
    ['Trending Now',rows.trending,'Worldwide weekly trends · TMDB'],
    ['New Releases',rows.newReleases,'Released in the last three months'],
    ['Popular',rows.popular,'Worldwide audience vote count · TMDB'],
    ['Top Rated',rows.top,'Worldwide audience ratings · at least 500 votes'],
    ['Action & Sci-fi',rows.action,'Audience ratings and vote count'],
    ['Animation',rows.animation,'Audience ratings and vote count'],
    ['Drama',rows.drama,'Audience ratings and vote count'],
    ['Comedy',rows.comedy,'Audience ratings and vote count'],
    ['Mystery & Thrillers',rows.mystery,'Audience ratings and vote count']
  ];
  const fillSeries=(primary,local)=>[...new Map([...(primary||[]),...local].map(title=>[title.title.toLowerCase()+':'+title.year,title])).values()].slice(0,14);
  const seriesRows=[
    ['Trending TV Shows',fillSeries(rows.trendingShows,trendingShows)],
    ['New TV Releases',fillSeries(rows.newShows,newestShows.slice(0,8))],
    ['Recommended Shows',fillSeries(rows.recommendedShows,recommendedShows)],
    ['Sci-Fi & Fantasy Series',fillSeries(rows.sciFiShows,shows.filter(title=>[title.genre,...(title.genres||[])].some(genre=>['Sci-fi','Fantasy'].includes(genre))))],
    ['Upcoming Episodes',upcomingShows(),{upcoming:true,id:'upcoming-shows'}]
  ];
  return hero()+continueWatching()+
    '<div class="home-movie-rows">'+movieRows.map(([label,items,note])=>homeMovieShelf(label,items,note)).join('')+'</div>'+freeMovieSection()+
    comingSoonShelf(rows.upcoming||[])+
    freeMovieSection(false,'youtube',true)+homeFeatures()+
    '<div class="home-series-rows">'+seriesRows.map(([label,items,options])=>shelf(label,items,'/tv-shows',options)).join('')+'</div>'+
    homeEvents();
}
function homeMovieShelf(label,items,note){
  return '<section class="section home-shelf"><div class="section-head"><div><h2>'+escape(label)+'</h2><p class="subtle">'+escape(note)+'</p></div>'+
    (items?.length>1?railButtons():'')+'</div>'+
    (items?.length?cards(items,{featured:true}):'<p class="empty">No titles available for this row yet.</p>')+'</section>';
}
function comingSoonShelf(items){
  return '<section class="section home-shelf coming-soon-editorial" id="coming-soon"><div class="section-head"><div><h2>Coming Soon</h2>'+
    '<p class="subtle">Scheduled in the next three months</p></div>'+(items.length>1?railButtons():'')+'</div>'+
    (items.length?cards(items,{featured:true,upcoming:true,editorial:true}):
      '<p class="empty">No upcoming releases are currently listed.</p>')+'</section>';
}
function homeFeatures() {
  const features=[
    ['search','AI-Powered Search','Identify titles from scenes, quotes, actors, or other clues.'],
    ['mic','Voice Detection','Speak a clue and review the transcript before searching.'],
    ['image','Image Recognition','Match posters against the indexed catalog.'],
    ['audio','Audio Fingerprinting',capabilities.search?.audio?.enabled?'Transcribe spoken dialogue and search from it.':'Dialogue transcription and soundtrack matching require providers.'],
    ['video','Video Analysis','Compare frames from a short clip with the local catalog.'],
    ['face','Face Recognition','Actor identification from faces requires a provider.']
  ];
  return '<section class="section home-features"><div class="reference-intro"><h2>Powered by Advanced AI</h2><p>Explore the ways MovieDetect can use your clues.</p></div><div class="feature-grid">'+features.map(([glyph,title,body])=>'<article><span>'+icon(glyph)+'</span><h3>'+title+'</h3><p>'+body+'</p></article>').join('')+'</div><a href="/features" class="button outline" data-nav>Explore All Features '+icon('arrow')+'</a></section>';
}
function eventPreviewCard(event,content){
  return '<article class="event-card"'+previewAttributes(event.previewVideoId,event.title)+'>'+content+
    (validPreview(event.previewVideoId)?'<div class="card-video"></div><span class="preview-state" aria-hidden="true"></span>'+
      '<div class="event-preview-controls">'+previewControls(event.previewVideoId)+'</div>':'')+'</article>';
}
const sportsCategories={Football:'football',Basketball:'basketball',Baseball:'baseball',Soccer:'soccer',Tennis:'tennis',
  Golf:'golf',Hockey:'hockey',Boxing:'boxing',Concerts:'music',Awards:'star'};
const highlightsByCountry=new Map();
function highlightsSection(){
  return '<section class="section home-shelf sports-highlights" data-highlights hidden></section>';
}
function populateHighlights(){
  const section=main.querySelector('[data-highlights]');
  if(!section)return;
  const country=state.country;
  if(!highlightsByCountry.has(country)){
    highlightsByCountry.set(country,getJson('/api/events/highlights?'+new URLSearchParams({country})).catch(()=>{
      highlightsByCountry.delete(country);
      return {highlights:[]};
    }));
  }
  return highlightsByCountry.get(country).then(({highlights})=>{
    if(!section.isConnected||state.country!==country||!highlights?.length)return;
    section.innerHTML='<div class="section-head"><div><h2>Sports Highlights</h2><p>Recent clips from official YouTube channels</p></div>'+
      (highlights.length>1?railButtons():'')+'</div><div class="poster-grid highlights-track">'+highlights.map(item=>
        '<article class="highlight-card"><button type="button" data-action="sport-highlight" data-value="'+escape(item.id)+'" aria-label="Watch '+escape(item.title)+'">'+
        '<img src="'+escape(item.poster)+'" alt="" loading="lazy"><span class="highlight-play">'+icon('play')+'</span></button>'+
        '<h3>'+escape(item.title)+'</h3><p>'+escape(item.publisher)+'</p></article>').join('')+'</div>';
    section.dataset.sportsItems=JSON.stringify(highlights.map(({id,title,publisher})=>({id,title,publisher})));
    section.hidden=false;
  });
}
function homeEvents(){
  const active=liveEvents.filter(event=>event.status==='Live Now'&&event.playable&&event.access==='free');
  const replays=liveEvents.filter(event=>event.status==='Replays'&&event.playable&&event.access==='free').sort((a,b)=>eventTime(b)-eventTime(a));
  const upcoming=liveEvents.filter(event=>event.status==='Upcoming').sort((a,b)=>eventTime(a)-eventTime(b));
  const featured=[...active,...upcoming,...replays].slice(0,4);
  return '<section class="home-events"><div class="section"><div class="section-head"><div><h2>Live &amp; Free Events</h2><p>'+
    (active.length?'Watch free live broadcasts and browse the event schedule.':'Browse upcoming events and free replays as they become available.')+
    '</p></div><a href="/sports?status=Upcoming" data-nav>View All Events '+icon('arrow')+'</a></div>'+
    (featured.length?'<div class="event-grid">'+featured.map(event=>{
      const label=event.status==='Live Now'?'Watch live':event.status==='Replays'?'Watch replay':'Event details';
      return eventPreviewCard(event,'<small>'+escape(event.status)+' · '+escape(event.type)+'</small><h3>'+escape(event.title)+
        '</h3><p>'+eventDate(event)+'</p><button class="button" data-action="'+(event.playable?'stream-event':'event')+
        '" data-value="'+escape(event.id)+'">'+label+'</button>');
    }).join('')+'</div>':'<article class="event-update-poster">'+icon('play')+
      '<h3>Live &amp; Free Events are being updated</h3><p>Check back when streaming starts.</p></article>')+
    '<div class="event-shortcuts">'+Object.entries(sportsCategories).map(([category,glyph])=>
      '<a href="/sports?status=Upcoming&amp;category='+category+'" data-nav><span aria-hidden="true">'+icon(glyph)+'</span>'+category+'</a>').join('')+'</div></div>'+highlightsSection()+'</section>';
}
const freeMoviesByRegion=new Map();
function freeMovieSection(full=false,source=null,trending=false){
  const youtube=source==='youtube';
  const label=full?'h1':'h2';
  const market=new Intl.DisplayNames(state.language,{type:'region'}).of(state.country)||state.country;
  const scope=youtube?'youtube':'in-app';
  const nav=youtube?'<a data-nav href="/watch?free=1">All free movies</a>':
    '<a data-nav href="/watch?free=1&amp;source=youtube">Free on YouTube</a>';
  return '<section class="section free-movies'+(full?'':' home-shelf')+'"><div class="section-head"><div><'+label+'>'+
    (youtube?(trending?'Popular Free Movies on YouTube':'Free Movies on YouTube'):'Watch Free')+'</'+label+'><p>'+escape(market)+'</p></div>'+
    '<div class="shelf-actions">'+nav+
    (full?'<button type="button" class="button outline" data-action="settings">Change viewing region</button>':
      '<a data-nav href="/watch?free=1">View all '+icon('arrow')+'</a>')+'</div></div>'+
    '<div data-free-movies="'+(full?'grid':'shelf')+'" data-free-scope="'+scope+'"><p role="status">'+loadingStatus('Checking free viewing options…')+'</p></div></section>';
}
let pendingPlayback=null;
function requirePlaybackAccount(resume){
  if(state.user)return true;
  pendingPlayback={path:location.pathname+location.search,resume};
  show('<h2>Watch free with a MovieDetect account</h2><p>Create a free account or sign in to start watching.</p>'+
    '<div class="detail-actions"><a class="button" href="/signup?redirect=watch" data-nav>Create account</a>'+
    '<a class="button outline" href="/signin?redirect=watch" data-nav>Sign in</a></div>');
  return false;
}
function freeMovieCard(item){
  const known=titleById(item.id);
  const art=item.poster||(known?poster(known):artwork('catalog-placeholder'));
  const action=' data-action="stream-title" data-value="'+escape(item.id)+'" aria-label="'+escape('Watch '+item.title)+'"';
  const entry={...item,trailer:known?.trailer,lookupPreviewId:item.id};
  return posterCard(entry,art,'<button type="button" class="card-open"'+action+'></button>',
    '<div class="card-controls youtube-card-controls"><button type="button" class="card-play"'+action+'>'+
    icon('play')+'<span>Watch Now</span></button></div>');
}
function freeMoviesPage(country,page=1,scope='all'){
  const key=country+':'+scope+':'+page;
  if(!freeMoviesByRegion.has(key)){
    const request=getJson('/api/watch-free?'+new URLSearchParams({country,page,scope})).catch(error=>{
      freeMoviesByRegion.delete(key);
      throw error;
    });
    freeMoviesByRegion.set(key,request);
  }
  return freeMoviesByRegion.get(key);
}
function nextFreeMovies(page){
  return page?'<button type="button" class="button outline" data-action="more-free-movies" data-value="'+page+'">Load more movies</button>':'';
}
function listedFreeMovies(data,scope){
  return scope==='trial'||scope==='youtube'?data.movies:data.movies.filter(item=>scope==='in-app'?item.kind==='in-app':item.kind==='external');
}
const regionalTrendingRequests=new Map();
function loadRegionalTrending(){
  const shelf=main.querySelector('#regional-trending');
  if(!shelf)return;
  const country=state.country;
  if(!regionalTrendingRequests.has(country)){
    regionalTrendingRequests.set(country,getJson('/api/regional-trending?'+new URLSearchParams({country})).catch(()=>{
      regionalTrendingRequests.delete(country);
      return null;
    }));
  }
  void regionalTrendingRequests.get(country).then(data=>{
    if(!shelf.isConnected||state.country!==country)return;
    const available=(data?.ids||[]).map(titleById).filter(Boolean);
    const locallyProduced=movies.filter(title=>!title.sample&&title.productionCountries?.includes(country));
    const selected=available.length?available:locallyProduced;
    if(!selected.length)return;
    if(shelf.contains(inlinePreview?.card))endPreview();
    shelf.querySelector('.poster-grid').outerHTML=cards(selected.slice(0,12),{featured:true});
    const market=new Intl.DisplayNames(state.language,{type:'region'}).of(country)||country;
    const heading=shelf.querySelector('h2');
    heading.textContent=available.length?heading.textContent+' · '+market:'Movies from '+market;
    if(selected.length<2)shelf.querySelector('.rail-controls')?.remove();
  });
}
function loadFreeMovies(){
  return Promise.allSettled([...main.querySelectorAll('[data-free-movies]')].map(loadFreeMovieSection));
}
const filmIndustries={Hollywood:'US',Nollywood:'NG',Bollywood:'IN',Lollywood:'PK',
  'Korean cinema':'KR','Japanese cinema':'JP','French cinema':'FR','British cinema':'GB',
  'Chinese cinema':'CN','German cinema':'DE','Italian cinema':'IT','Mexican cinema':'MX',
  'Canadian cinema':'CA','South African cinema':'ZA','Turkish cinema':'TR'};
const catalogPageSize=24;
function catalogLimit(params){
  const page=Number(params.get('page'));
  return catalogPageSize*(Number.isSafeInteger(page)&&page>0?Math.min(page,500):1);
}
function moreCatalog(params,count){
  const limit=catalogLimit(params);
  if(count<=limit)return '';
  return '<button type="button" class="button outline" data-action="more-catalog">Load more</button>';
}
function catalogSort(params){
  return '<select name="sort" aria-label="Sort results"><option value="">Newest first</option><option value="az" '+
    (params.get('sort')==='az'?'selected':'')+'>A–Z</option></select>';
}
const discoveryKeys=['nowPlaying','runtimeMin','originalLanguage','offer','provider'];
const discoveryOffers={flatrate:'Subscription',free:'Free',ads:'With ads',rent:'Rent',buy:'Buy'};
const discoveryOrders={popular:'Most popular',top:'Top rated'};
const advancedDiscovery=params=>discoveryKeys.some(key=>Boolean(params.get(key)))||Object.hasOwn(discoveryOrders,params.get('sort'));
function filterOptions(entries,value){
  return entries.map(([id,name])=>'<option value="'+escape(id)+'"'+(String(id)===value?' selected':'')+'>'+escape(name)+'</option>').join('');
}
function discoveryControls(kind,params){
  const market=new Intl.DisplayNames(state.language,{type:'region'}).of(state.country);
  const languages=new Intl.DisplayNames(state.language,{type:'language'});
  const originalLanguages=['ar','en','fr','hi','it','ja','ko','pt','es','tr','yo','zh']
    .map(code=>[code,languages.of(code)]).sort((a,b)=>a[1].localeCompare(b[1],state.language));
  const provider=params.get('provider')||'';
  return '<details class="catalog-discovery"'+(advancedDiscovery(params)?' open':'')+'><summary>More discovery filters</summary>'+
    '<form class="catalog-selects" data-discovery-form data-kind="'+kind+'">'+
    (kind==='movie'?'<label>Release<select name="nowPlaying">'+filterOptions([['','Any release'],['1','In theaters in '+market]],params.get('nowPlaying'))+'</select></label>':'')+
    '<label>Original language<select name="originalLanguage">'+filterOptions([['','Any language'],...originalLanguages],params.get('originalLanguage'))+'</select></label>'+
    '<label>Minimum runtime<select name="runtimeMin">'+filterOptions([['','Any runtime'],['30','30 min'],['60','60 min'],['90','90 min'],['120','120 min']],params.get('runtimeMin'))+'</select></label>'+
    '<label>Availability in '+escape(market)+'<select name="offer">'+filterOptions([['','Any offer'],...Object.entries(discoveryOffers)],params.get('offer'))+'</select></label>'+
    '<label>Provider<select name="provider" data-catalog-providers>'+filterOptions([['','Any provider'],...(provider?[[provider,'Selected provider']]:[])],provider)+'</select></label>'+
    '<label>Sort<select name="sort">'+filterOptions([['','Newest first'],['az','A–Z'],...Object.entries(discoveryOrders)],params.get('sort'))+'</select></label>'+
    '<button type="submit" class="button outline">Browse results</button></form>'+
    '<p class="form-status" data-provider-status role="status"></p>\n<small>Availability data by JustWatch via TMDB.</small></details>';
}
async function loadCatalogProviders(){
  const select=main.querySelector('[data-catalog-providers]');
  if(!select)return;
  const details=select.closest('details');
  if(!details.open){
    details.addEventListener('toggle',()=>{if(details.open&&select.isConnected)void loadCatalogProviders();},{once:true});
    return;
  }
  const params=new URLSearchParams({type:select.form.dataset.kind,market:state.country,language:state.language});
  const status=details.querySelector('[data-provider-status]');
  try{
    const {providers}=await getJson('/api/catalog/providers?'+params);
    if(!select.isConnected)return;
    const selected=select.value;
    const entries=providers.map(({id,name})=>[id,name]);
    if(selected&&!entries.some(([id])=>String(id)===selected))entries.unshift([selected,'Selected provider']);
    select.innerHTML=filterOptions([['','Any provider'],...entries],selected);
    status.textContent=providers.length?'':'No provider filters are listed for this market.';
  }catch{if(select.isConnected)status.textContent='Provider filters are temporarily unavailable.';}
}
function loadFreeMovieSection(section){
  const scope=section.dataset.freeScope;
  const request=scope==='youtube'?
    Promise.all([freeMoviesPage(state.country,1,'youtube'),freeMoviesPage(state.country,1,'in-app')]).then(([youtube,all])=>({
      movies:[...youtube.movies,...all.movies.filter(item=>item.provider!=='YouTube')]
    })):freeMoviesPage(state.country,1,scope);
  return request.then(data=>{
    if(!section.isConnected)return;
    const items=listedFreeMovies(data,scope);
    const shelf=section.dataset.freeMovies==='shelf';
    const genreOf=item=>item.genre||titleById(item.id)?.genre||'';
    const countriesOf=item=>item.productionCountries||titleById(item.id)?.productionCountries||[];
    const genres=[...new Set(items.map(genreOf).filter(Boolean))].sort();
    const years=[...new Set([2020,...items.map(item=>item.year).filter(Number.isInteger)])].sort((a,b)=>b-a);
    const platforms=[...new Set(['YouTube','Internet Archive','Wikimedia Commons','Netflix','Prime Video',...items.flatMap(item=>item.providers||[item.provider]).filter(Boolean)])];
    const filters=items.length?'<div class="free-movie-filters">'+
      '<input type="search" aria-label="Search free movies" placeholder="Search free movies">'+
      '<select aria-label="Free movie platform"><option value="">All platforms</option>'+platforms.map(platform=>'<option'+
        (scope==='youtube'&&platform==='YouTube'?' selected':'')+'>'+escape(platform)+'</option>').join('')+'</select>'+
      '<select aria-label="Free movie year"><option value="">All years</option>'+years.map(year=>'<option>'+year+'</option>').join('')+'</select>'+
      '<select aria-label="Free movie genre"><option value="">All genres</option>'+genres.map(genre=>'<option>'+escape(genre)+'</option>').join('')+'</select>'+
      '<select aria-label="Free movie production"><option value="">All film industries</option>'+
      Object.keys(filmIndustries).map(name=>'<option>'+name+'</option>').join('')+'</select></div>':'';
    if(shelf&&items.length>1)section.previousElementSibling.insertAdjacentHTML('beforeend',railButtons());
    section.innerHTML=filters+'<div class="poster-grid free-movie-grid"></div><p class="empty" hidden>No free films match these filters in this region.</p>';
    const grid=section.querySelector('.free-movie-grid');
    const empty=section.querySelector('.empty');
    const renderCards=()=>{
      const genre=section.querySelector('[aria-label="Free movie genre"]')?.value;
      const industry=section.querySelector('[aria-label="Free movie production"]')?.value;
      const platform=section.querySelector('[aria-label="Free movie platform"]')?.value;
      const year=Number(section.querySelector('[aria-label="Free movie year"]')?.value||0);
      const query=section.querySelector('[aria-label="Search free movies"]')?.value.trim().toLowerCase();
      const selected=items.filter(item=>(!genre||genreOf(item)===genre)&&(!industry||countriesOf(item).includes(filmIndustries[industry]))&&
        (!platform||(item.providers||[item.provider]).includes(platform))&&(!year||item.year===year)&&(!query||item.title.toLowerCase().includes(query)));
      if(grid.contains(inlinePreview?.card))endPreview();
      grid.innerHTML=selected.map(freeMovieCard).join('');
      grid.scrollLeft=0;
      empty.hidden=Boolean(selected.length);
      if(!selected.length)empty.textContent=platform?'No verified free in-app movies match your filters on '+platform+'.':'No free films match these filters in this region.';
    };
    section.querySelector('.free-movie-filters')?.addEventListener('change',renderCards);
    section.querySelector('[aria-label="Search free movies"]')?.addEventListener('input',renderCards);
    renderCards();
  }).catch(()=>{
    if(section.isConnected)section.innerHTML='<p class="empty">Free viewing options are temporarily unavailable.</p>';
  });
}
async function loadMoreFreeMovies(page,button){
  button.disabled=true;
  const section=button.closest('[data-free-movies]');
  try{
    const data=await freeMoviesPage(state.country,page,section.dataset.freeScope);
    if(!section.isConnected)return;
    const items=listedFreeMovies(data,section.dataset.freeScope);
    section.querySelector('.free-movie-grid').insertAdjacentHTML('beforeend',items.map(freeMovieCard).join(''));
    button.parentElement.innerHTML=nextFreeMovies(data.nextPage);
    announce(items.length?items.length+' more free movies loaded.':'No verified free links on this page.');
  }catch(error){announce(error.message,true);}
  finally{button.disabled=false;}
}
function watch(kind='all') {
  const items=kind==='tv'?shows:kind==='movie'?movies:titles;
  const filters=['All',...[...new Set(items.flatMap(title=>title.genres||[title.genre]))].sort(),...(kind==='tv'?[]:['Playable sample'])];
  const active=filters.includes(state.filter)?state.filter:'All';
  const params=new URLSearchParams(location.search);
  const year=params.get('year')||'';
  const query=params.get('q')||'';
  const rating=params.get('rating')||'';
  const genre=params.get('genre');
  const production=params.get('country')||'';
  const industry=params.get('industry')||'';
  const alphabetical=params.get('sort')==='az';
  const limit=catalogLimit(params);
  const free=params.get('free')==='1';
  if(free&&kind==='all')return freeMovieSection(true,params.get('source'));
  const upcomingOnly=params.get('upcoming')==='1';
  const advanced=capabilities.tmdbCatalog&&kind!=='all'&&!query&&!free&&!upcomingOnly&&advancedDiscovery(params);
  const countryNames=new Intl.DisplayNames(state.language,{type:'region'});
  const countryOptions=[...new Set(items.flatMap(title=>title.productionCountries||[]))]
    .sort((a,b)=>countryNames.of(a).localeCompare(countryNames.of(b),state.language));
  const selected=items.filter(title=>(!upcomingOnly||releaseDate(title)>=new Date().toISOString().slice(0,10))&&(active==='All'||title.genre===active||title.genres?.includes(active)||(title.sample&&active==='Playable sample')) &&
    (!genre||title.genre===genre||title.genres?.includes(genre)) && (!year||title.year===Number(year)) && (!rating||(title.rating||0)>=Number(rating)) &&
    (!production||title.productionCountries?.includes(production))&&(!industry||title.productionCountries?.includes(filmIndustries[industry]))&&(!free||title.sample||title.freeProvider?.market===state.country) && (!query||[title.title,title.description,title.genre,title.cast,title.clues,...(title.productionCountries||[]).flatMap(code=>[code,countryNames.of(code)])].join(' ').toLowerCase().includes(query.toLowerCase()))).sort((a,b)=>{
      const byName=a.title.localeCompare(b.title,state.language);
      return alphabetical?byName:b.year-a.year||byName;
    });
  const options=(values,current)=>values.map(value=>'<option '+(value===current?'selected':'')+'>'+value+'</option>').join('');
  const browseShelves=active==='All' && !genre && !query && !year && !rating && !production && !industry && !alphabetical && !free && !upcomingOnly&&!advanced;
  const catalogContent=kind==='tv' && browseShelves
    ? shelf('Trending TV Shows',trendingShows,'/tv-shows',{id:'trending-shows'})+
      shelf('New Releases',newestShows.slice(0,9),'/tv-shows',{id:'new-shows'})+
      shelf('Recommended Shows',recommendedShows,'/tv-shows',{id:'recommended-shows'})+
      shelf('Upcoming Episodes',upcomingShows(),'/tv-shows',{upcoming:true,id:'upcoming-shows'})+
      '<section class="section"><h2>All TV Shows</h2>'+cards(selected.slice(0,limit))+moreCatalog(params,selected.length)+'</section>'
    : kind==='movie' && browseShelves
    ? shelf('Trending Now',trendingMovies,'/movies',{id:'regional-trending'})+
      shelf('New Releases',newMovies())+
      shelf('Coming Soon',upcomingMovies(),'/movies?upcoming=1',{upcoming:true,id:'coming-soon'})+
      shelf('Top Rated',sortedMovies.slice(0,9))+
      '<section class="section"><h2>All Movies</h2>'+cards(selected.slice(0,limit))+moreCatalog(params,selected.length)+'</section>'
    : '<section class="section catalog-results">'+(selected.length?cards(selected.slice(0,limit),{upcoming:upcomingOnly})+moreCatalog(params,selected.length):'<p class="empty">No titles match these filters. Try another search.</p>')+'</section>';
  const extended=kind!=='all'&&!free&&!upcomingOnly&&
    (!production||!industry||production===filmIndustries[industry]);
  const remote=extended?'<section class="section extended-catalog" data-kind="'+kind+'" data-country="'+
    escape(production||filmIndustries[industry]||'')+'"'+(advanced||query?' data-auto-discover':'')+'><h2>'+(advanced?'Discovery results':'More titles from TMDB')+'</h2><div data-extended-results></div>'+
    '<button type="button" class="button outline" data-action="extended-catalog" data-page="1">Search more titles</button>'+
    '<p class="form-status" role="status"></p></section>':'';
  const heading=advanced&&params.get('nowPlaying')==='1'?'Now Playing':upcomingOnly?'Coming Soon':free?'Watch Free':kind==='tv'?'TV Shows':kind==='movie'?'Discover Movies':t('Explore the catalog');
  const intro=kind==='tv'?'Find series by title, story clues, mood, and watch interest.':'Search movie titles and clues, then open trailers and available watch options.';
  const featured=kind!=='all'?hero(heading):'';
  return featured+(kind==='movie'&&browseShelves?freeMovieSection():'')+'<section class="catalog-hero '+(kind==='tv'?'catalog-tv':'')+'"><div class="page-heading reference-intro">'+
    (featured?'':'<h1>'+heading+'</h1>')+'<p>'+intro+'</p>'+
    (kind==='movie'?'<p class="catalog-spotlight">Trending now: <button type="button" class="plain" data-action="title" data-value="blade">Blade Runner 2049</button></p>':'')+'</div><div class="section catalog-controls">'+
    '<form id="catalog-search" class="catalog-search"><div class="catalog-query"><input name="q" type="search" aria-label="Search catalog" placeholder="'+(kind==='tv'?'Filter loaded TV shows…':'Describe a scene, title, actor, or mood…')+'" value="'+escape(query)+'"><button class="button">'+icon('search')+' Search</button></div>'+
    '<div class="catalog-selects"><select name="genre" aria-label="Genre"><option value="">All Genres</option>'+options(filters.filter(value=>value!=='All' && value!=='Playable sample'),genre || (active==='All'?'':active))+'</select>'+
    '<select name="year" aria-label="Year"><option value="">All Years</option>'+options([...new Set(items.map(title=>String(title.year)))].sort().reverse(),year)+'</select>'+
    '<select name="rating" aria-label="Minimum rating"><option value="">All Ratings</option>'+options(['1','2','3','4','5','6','7','8','9','10'],rating)+'</select>'+
    '<select name="country" aria-label="Production country"><option value="">All Countries</option>'+countryOptions.map(code=>'<option value="'+code+'" '+(production===code?'selected':'')+'>'+escape(countryNames.of(code))+'</option>').join('')+'</select>'+
    '<select name="industry" aria-label="Film industry"><option value="">All Film Industries</option>'+
    options(Object.keys(filmIndustries).filter(name=>countryOptions.includes(filmIndustries[name])).sort((a,b)=>a.localeCompare(b)),industry)+
    '</select>'+(advanced?'':catalogSort(params))+
    '<button type="submit" class="button outline">Apply filters</button></div></form>'+
    (capabilities.tmdbCatalog?'<div class="catalog-shortcuts"><a class="inline-link" href="/search" data-nav>Search movies, TV and people</a>'+
      (kind==='movie'?'<a class="inline-link" href="/movies?nowPlaying=1&amp;sort=popular" data-nav>Now Playing</a>':'')+'</div>':'')+
    (capabilities.tmdbCatalog&&kind!=='all'&&!free?discoveryControls(kind,params):'')+
    (kind==='all'?'<div class="tabs"><button data-action="filter" data-value="Playable sample" aria-pressed="'+(active==='Playable sample')+'">Playable sample</button></div>':'')+
    (query||genre||year||rating||production||industry||alphabetical||free||upcomingOnly||advanced?'<a class="inline-link clear-catalog" data-nav href="'+route()+'">Clear search and filters</a>':'')+
    '</div></section>'+(advanced&&extended?'':catalogContent)+remote+(state.user&&browseShelves&&optionalCookiesAllowed()?recommendationSection(kind):'');
}

const searchScopes={all:'All results',movie:'Movies',tv:'TV shows',person:'People'};
function peopleCards(people){
  return '<ul class="people-grid">'+people.map(person=>'<li><a class="person-card" href="/people/'+person.id+'" data-nav>'+
    (person.photo?'<img src="'+escape(person.photo)+'" alt="" width="185" height="278" loading="lazy">':
      '<span class="person-placeholder" aria-hidden="true">'+escape([...person.name][0]||'')+'</span>')+
    '<span><strong>'+escape(person.name)+'</strong>'+(person.role||person.department?'<small>'+escape(person.role||person.department)+'</small>':'')+'</span></a></li>').join('')+'</ul>';
}
function catalogSearchPage(){
  const params=new URLSearchParams(location.search);
  const q=(params.get('q')||'').trim().slice(0,150);
  const scope=Object.hasOwn(searchScopes,params.get('scope'))?params.get('scope'):'all';
  return '<section class="page-heading"><h1>Search the catalog</h1></section><section class="section catalog-search-page">'+
    '<form class="catalog-search" data-global-search><div class="catalog-query"><input name="q" type="search" required maxlength="150" aria-label="Movie, TV show or person" '+
    'placeholder="Movie, TV show or person" value="'+escape(q)+'"><button class="button">'+icon('search')+' Search</button></div></form>'+
    (q?'<nav class="catalog-shortcuts" aria-label="Search categories">'+Object.entries(searchScopes).map(([key,label])=>
      '<a class="button outline" href="/search?'+escape(new URLSearchParams({q,scope:key}))+'" data-nav'+(key===scope?' aria-current="page"':'')+'>'+label+'</a>').join('')+'</nav>'+
      '<div data-global-results data-query="'+escape(q)+'" data-scope="'+scope+'">'+
      Object.entries(searchScopes).filter(([key])=>key!=='all').map(([key,label])=>'<section class="catalog-result-group" data-result-kind="'+key+'" hidden><h2>'+label+'</h2><div></div></section>').join('')+
      '<p role="status" class="form-status"></p><button class="button outline" type="button" data-action="global-more" data-page="1" hidden>Load more</button></div>':'')+'</section>';
}
async function loadGlobalSearch(button){
  const section=button?.closest('[data-global-results]');
  if(!section||button.disabled)return;
  const status=section.querySelector('[role="status"]');
  const params=new URLSearchParams({q:section.dataset.query,scope:section.dataset.scope,page:button.dataset.page,language:state.language});
  button.disabled=true;
  status.innerHTML=loadingStatus('Searching the catalog…');
  try{
    const {results,nextPage}=await getJson('/api/catalog/search?'+params);
    if(!section.isConnected)return;
    const titles=results.flatMap(result=>result.title?[result.title]:[]);
    indexHomeFeed({titles});
    for(const group of section.querySelectorAll('[data-result-kind]')){
      const kind=group.dataset.resultKind;
      const entries=results.filter(result=>result.kind===kind);
      if(!entries.length)continue;
      group.hidden=false;
      group.querySelector('div').insertAdjacentHTML('beforeend',kind==='person'?peopleCards(entries.map(item=>item.person)):cards(entries.map(item=>item.title)));
    }
    status.textContent=section.querySelector('[data-result-kind]:not([hidden])')?'':nextPage?'No matches on this page.':'No matching movies, TV shows, or people.';
    button.hidden=!nextPage;
    button.textContent='Load more';
    if(nextPage)button.dataset.page=nextPage;
  }catch{
    if(section.isConnected){status.textContent='Catalog search is temporarily unavailable.';button.textContent='Try again';button.hidden=false;}
  }finally{button.disabled=false;}
}
async function loadPersonPage(section){
  if(!section)return;
  const id=personPath.exec(location.pathname)?.[1];
  const params=new URLSearchParams({id,language:state.language});
  section.innerHTML=loadingStatus('Loading person…');
  try{
    const {person}=await getJson('/api/catalog/person?'+params);
    if(!section.isConnected)return;
    indexHomeFeed({movies:person.movies,series:person.series});
    section.innerHTML='<div class="person-heading">'+(person.photo?'<img src="'+escape(person.photo)+'" alt="" width="342" height="513">':'')+
      '<div><h1>'+escape(person.name)+'</h1>'+(person.department?'<p>'+escape(person.department)+'</p>':'')+
      (person.birthday||person.birthplace?'<p>Born '+[person.birthday?releaseDateLabel(person.birthday):'',person.birthplace?'in '+person.birthplace:''].filter(Boolean).map(escape).join(' ')+'</p>':'')+
      (person.biography?'<p class="person-biography">'+escape(person.biography)+'</p>':'')+'</div></div>'+
      (person.movies.length?shelf('Selected Movies',person.movies,null):'')+(person.series.length?shelf('Selected TV Shows',person.series,null):'')+
      '<p><small>Profile and credits provided by TMDB.</small></p>';
  }catch{if(section.isConnected)section.innerHTML='<h1>Person unavailable</h1><p>The profile could not load. <a class="inline-link" href="/search" data-nav>Search the catalog</a>.</p>';}
}

function recommendationSection(kind){
  const selected=state.recommendations.map(titleById).filter(title=>title&&(kind==='all'||(kind==='tv')===(title.type==='tv')));
  return '<section class="section"><div class="section-head"><h2>For You</h2><button class="button outline" data-action="recommendations">'+(capabilities.ai?'Get AI recommendations':'Get recommendations')+'</button></div>'+
    (selected.length?cards(selected,{featured:true}):'<p>Get suggestions based on the titles you’ve watched.'+(capabilities.ai?' Your title history helps generate the suggestions.':'')+'</p>')+'</section>';
}

function genres() {
  const list=['Adventure','Fantasy','Animation','Drama','Horror','Action','Comedy','History','Western','Thriller','Crime','Documentary','Science Fiction','Mystery','Music','Romance','Family','War','TV Movie'];
  const current=new URLSearchParams(location.search).get('genre');
  const normalized=current==='Science Fiction'?'Sci-fi':current;
  const options=list.includes(current)?'<section class="section"><div class="section-head"><h2>'+current+' Movies</h2><a href="/genres" data-nav>Browse All Genres</a></div>'+
    (()=>{const matched=movies.filter(title=>title.genre===normalized||title.genres?.includes(normalized));return matched.length?cards(matched):'<p class="empty">No titles in this genre yet.</p>';})()+'</section>':
    '<section class="section genres-grid reference-genres">'+list.map((genre,i)=>'<a class="genre-tile genre-'+i%8+'" href="/genres?genre='+encodeURIComponent(genre)+'" data-nav>'+genre+'</a>').join('')+'</section>';
  return '<section class="reference-band genre-banner"><div class="page-heading reference-intro"><h1>Browse by Genre</h1><p>Explore movies by mood, category, and story style.</p></div></section>'+options;
}
const eventTime=event=>event.start?Date.parse(event.start):eventStart.getTime()+event.hours*3600000;
const eventDate=event=>new Intl.DateTimeFormat(state.language,{dateStyle:'medium',timeStyle:'short'}).format(eventTime(event));
function live() {
  const params=new URLSearchParams(location.search);
  const category=params.get('category')||state.category;
  const statuses=['Live Now','Upcoming','Replays'];
  const requestedStatus=params.get('status');
  const eventStatus=statuses.includes(requestedStatus)?requestedStatus:state.eventStatus;
  const query=params.get('q')||'';
  const selected=events.filter(event=>(category==='All'||event.type===category||category==='Soccer'&&event.type==='Football')&&
    (query?[event.title,event.type,event.note].join(' ').toLowerCase().includes(query.toLowerCase()):event.status===eventStatus))
    .sort((a,b)=>params.get('sort')==='az'?a.title.localeCompare(b.title):eventTime(b)-eventTime(a)||a.title.localeCompare(b.title));
  const search='<form id="catalog-search" class="catalog-search"><div class="catalog-query"><input type="search" name="q" aria-label="Search events" placeholder="Search events" value="'+
    escape(query)+'"><button class="button">Search</button>'+catalogSort(params)+'</div></form>';
  return '<section class="page-heading"><h1>Live &amp; Sports Events</h1><p>Football, concerts, and awards. All times are local to you.</p></section><section class="section live-stage"><div class="live-screen">'+icon('play')+'<strong>No stream selected</strong><p>Choose a live event or replay from the schedule below.</p></div><aside><h2>Selected Event</h2><p>'+(liveEvents.length?'Select an event to see viewing options.':'No real broadcasts are listed. Sample events are shown for demonstration.')+'</p></aside></section><section class="section">'+search+'<div class="tabs">'+statuses.map(status=>'<button data-action="status" data-value="'+status+'" aria-pressed="'+(eventStatus===status)+'">'+status+'</button>').join('')+'</div>'+
    '<div class="tabs secondary">'+['All','Football','Concerts','Awards'].map(type=>'<button data-action="category" data-value="'+type+'" aria-pressed="'+(category===type)+'">'+type+'</button>').join('')+'</div>'+
    (selected.length?'<div class="event-grid">'+selected.slice(0,catalogLimit(params)).map(event=>eventPreviewCard(event,'<div class="event-icon">'+icon(event.icon)+'</div><small>'+(event.sample?'Sample event · ':'')+event.type+'</small><h2>'+escape(event.title)+'</h2><p>'+eventDate(event)+'</p><button class="button outline" data-action="'+(event.playable?'stream-event':'event')+'" data-value="'+event.id+'">'+(event.playable?(event.status==='Live Now'?'Watch live':'Watch replay'):'Event details')+'</button>')).join('')+'</div>':
    (query?'<p class="empty">No events match this search.</p>':'<p class="empty">No '+(eventStatus==='Replays'?'replays':eventStatus==='Live Now'?'live events':'upcoming events')+' in this category.</p>'))+moreCatalog(params,selected.length)+'</section>'+highlightsSection();
}
function library() {
  const selected=(state.user?.saved||state.saved).map(titleById).filter(Boolean);
  const savedEvents=events.filter(event=>state.reminder.includes(event.id));
  return '<section class="page-heading"><h1>'+t('Library')+'</h1><p>'+(state.user?'Your watchlist, progress, and saved events are synced to your account.':'Your viewing progress and saved events are stored on this device.')+'</p></section>'+
    continueWatching()+'<section class="section library-content"><h2>Watchlist</h2>'+
    (selected.length?cards(selected):'<p class="empty">Save a title to see it here.</p>')+'<h2>Event reminders</h2>'+
    (savedEvents.length?'<ul class="saved-events">'+savedEvents.map(event=>'<li><button class="plain" data-action="event" data-value="'+event.id+'">'+escape(event.title)+' · '+eventDate(event)+'</button></li>').join('')+'</ul>':
      '<p class="empty">Upcoming events you save appear here.</p>')+'</section>';
}
let selectedBillingTerm=1;
const billingLabels={1:'Monthly',3:'Quarterly',12:'Yearly'};
const billingCurrency='NGN';
function pricing(inPopup=false) {
  const heading=inPopup?'h2':'h1';
  const tiers=subscriptionPrices[billingCurrency]||[];
  const benefits={
    Standard:['Full playback for eligible movies and TV episodes','Watchlist and viewing progress across devices','Manage your membership and payments in Profile'],
    Premium:['Everything in Standard','Eligible live broadcasts and event replays','Save reminders for upcoming events']
  };
  const list=items=>'<ul>'+items.map(item=>'<li>'+icon('check')+escape(item)+'</li>').join('')+'</ul>';
  return '<section class="comparison-page"><div class="page-heading reference-intro"><'+heading+'>Choose Your Plan</'+heading+'>'+
    '<p>Plan prices and checkout are in Nigerian naira (NGN).</p><div class="billing-toolbar">'+
    '<label>Billing period <select data-billing-term>'+Object.entries(billingLabels).map(([term,label])=>
      '<option value="'+term+'" '+(Number(term)===selectedBillingTerm?'selected':'')+'>'+label+
      (term==='3'?' · 10% off':term==='12'?' · 20% off':'')+'</option>').join('')+'</select></label></div></div>'+
    '<div class="section comparison-grid">'+
    '<article class="plan-card comparison-card free"><div class="comparison-label"><h2>Free</h2><p class="plan-price"><strong>'+
    formatMoney(0,billingCurrency)+'</strong></p></div><div class="comparison-includes">'+list(['Browse and search the catalog','Watch available trailers','Find viewing options in your region'])+
    '</div><a class="button" href="'+(state.user?'/watch':'/signup')+'" data-nav>Start Free</a></article>'+
    tiers.map(tier=>{
      const term=tier.terms.find(option=>option.months===selectedBillingTerm);
      return '<article class="plan-card comparison-card '+(tier.name==='Premium'?'monthly':'')+
        '"><div class="comparison-label"><h2>'+escape(tier.name)+'</h2><p class="plan-price"><strong>'+formatMoney(term.total,billingCurrency)+
        '</strong> <small>per '+(term.months===1?'month':term.months===3?'quarter':'year')+'</small></p>'+
        (term.discount?'<p>Save '+term.discount+'% against monthly billing</p>':'')+'</div><div class="comparison-includes">'+
        list(benefits[tier.name]||[])+'</div><button class="button" type="button" data-action="subscription-checkout" data-value="'+
        tier.id+'">Choose '+escape(tier.name)+'</button></article>';
    }).join('')+'</div><section class="section comparison-faq">'+
    '<article><h2>How does billing work?</h2><p>Passes end at the close of the selected term. Quarterly and yearly plans can be paid upfront or in three installments.</p></article>'+
    '<article><h2>What can I watch?</h2><p>Sign in to watch available full movies and shows that are at least 12 years old and rated below 5 out of 10. For TV, eligibility is based on the series premiere and rating. Provider availability can vary.</p></article>'+
    '</section></section>';
}
function referencePricing(){return pricing();}
function authPage(signup=false) {
 const heading=signup?'Create account':'Sign in';
 const params=new URLSearchParams(location.search);
 const redirect=params.get('redirect');
 const supabase=capabilities.supabaseAuth&&params.get('provider')==='supabase';
 const next=new URLSearchParams();
 if(['/admin','/profile','/library','/watchlist','watch'].includes(redirect))next.set('redirect',redirect);
 if(supabase)next.set('provider','supabase');
 const alternatePage=(signup?'/signin':'/signup')+(next.size?'?'+next:'');
 if(supabase)next.delete('provider'); else next.set('provider','supabase');
 const alternateProvider=(signup?'/signup':'/signin')+(next.size?'?'+next:'');
 const intro=signup?'<aside class="signup-intro">'+brand()+
   '<h2>Find the films you remember.</h2><p>Save your discoveries, find where to watch, and pick up where you left off.</p>'+
   '<ol><li>Create your account</li><li>Verify your email</li><li>Accept the playback agreement before your first full video</li></ol></aside>':
   '<div class="auth-intro">'+brand()+'</div>';
 return '<section class="auth-page'+(signup?' signup-page':'')+'">'+intro+'<div class="auth-form-column"><form class="stack-form reference-auth" id="account-form" data-signup="'+signup+'"'+(supabase?' data-provider="supabase"':'')+'>'+
 '<div><h1>'+heading+'</h1><p>'+(signup?'Use an email you can access so you can verify your account.':'Enter your credentials to access your account.')+'</p></div>'+
 (signup?'<label>Full name<input name="name" required maxlength="100" autocomplete="name" placeholder="Enter your full name"></label>':'')+
 '<label>Email<input name="email" type="email" required maxlength="254" autocomplete="email" placeholder="Enter your email"></label><label>Password<input name="password" type="password" required maxlength="128" '+(signup?'minlength="8"':'')+' autocomplete="'+(signup?'new-password':'current-password')+'" placeholder="'+(signup?'At least 8 characters':'Enter your password')+'"></label>'+
 (signup?'<label>Confirm password<input name="confirmation" type="password" required placeholder="Confirm your password" autocomplete="new-password"></label><label class="check-label"><input required type="checkbox"> I agree to the <a href="/terms" target="_blank" rel="noopener">Terms of Service</a> and <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</label>':'<a class="inline-link" href="/recover'+(supabase?'?provider=supabase':'')+'" data-nav>Forgot password?</a>')+
 (capabilities.humanSiteKey?'<div data-human-widget><p role="status">'+loadingStatus('Loading human verification…')+'</p></div>':'')+
 '<p role="status" class="form-status"></p><button class="button">'+heading+(supabase?' with Supabase':'')+'</button>'+
 (capabilities.supabaseAuth?'<a class="inline-link" href="'+escape(alternateProvider)+'" data-nav>'+(supabase?'Use MovieDetect credentials':'Use Supabase Auth')+'</a>':'')+
 '<div class="auth-alternate">'+(signup?'Already have an account? ':'Don’t have an account? ')+'<a class="inline-link" data-nav href="'+escape(alternatePage)+'">'+(signup?'Sign in':'Sign up')+'</a></div></form>'+
 (supabase?'':'<section class="stack-form reference-auth firebase-auth" data-firebase-auth hidden></section>')+
 '<button type="button" class="plain inline-link" data-action="cookie-settings">Cookie choices</button></div></section>';
}
function profile() {
 if(!state.user)return '<section class="page-heading"><h1>Profile</h1><p>Sign in to manage your account and watchlist.</p><a class="button" href="/signin" data-nav>Sign In</a></section>';
 const membershipCards=state.memberships.map(member=>'<article class="plan-card"><h3>'+member.plan+(member.sandbox?' · Test':'')+'</h3><p>'+
  (member.manualPending?'Awaiting manual payment review':member.replaced?'Replaced by a plan change':
    member.paid+' of '+member.steps+' payments complete'+(member.expired?' · Ended':member.paused?' · Paused':member.active?' · Active':''))+'</p>'+
  (member.paid&&!member.replaced?'<p>Paid through '+formatDate(member.accessUntil)+'</p>':'')+
  (member.nextDue&&!member.expired&&!member.paused?'<p>'+formatMoney(member.amountDue,member.currency)+' due '+formatDate(member.nextDue)+'</p>':'')+
  (member.canPause?'<button type="button" class="button outline" data-action="membership-pause" data-value="'+escape(member.id)+'" data-paused="'+String(member.paused)+'">'+(member.paused?'Resume membership':'Pause membership')+'</button>':'')+
  (member.canPay?'<button class="button" data-action="pay-installment" data-value="'+escape(member.id)+'">Pay installment</button>':'')+
  (member.newCheckout?'<button class="button" data-action="restart-checkout" data-value="'+escape(member.id)+'">Start new checkout</button>':'')+
  (member.requiresPaymentAssistance?'<button class="button outline" data-action="support">Contact support for this payment</button>':'')+'</article>').join('');
 const payment=new URLSearchParams(location.search).get('payment');
 const user=state.user;
 const avatar=user.avatar?'<img class="profile-avatar" alt="" src="'+escape(user.avatar)+'">':
   '<span class="profile-avatar" aria-hidden="true">'+escape(Array.from(user.name)[0]?.toUpperCase()||'?')+'</span>';
 const due=user.installmentReminders?state.memberships.find(member=>!member.paused&&!member.expired&&member.nextDue&&!member.sandbox&&Date.parse(member.nextDue)-Date.now()<=7*86400000&&
   (member.canPay||Date.parse(member.nextDue)>Date.now())):null;
 const payments=state.payments.map(record=>'<li><span><strong>'+escape(record.plan)+'</strong>'+
   (record.installment?' · Installment '+record.installment:'')+'<small>'+(record.paidAt?formatDate(record.paidAt):'Date unavailable')+
   ' · '+(record.manual?'Manual payment':record.sandbox?'Test payment':'Paid')+'</small></span><div><strong>'+formatMoney(record.amount,record.currency)+'</strong>'+
'</div></li>').join('');
 const current=state.memberships.filter(member=>member.active&&!member.sandbox).map(member=>member.plan).join(' + ')||'Free';
 const sections=[['personal','face','Profile'],['preferences','globe','Preferences'],
   ['security','check','Sign-in & security'],['reminders','bookmark','Reminders'],['billing','star','Billing']];
 const hasEmail=!user.email?.endsWith('@firebase.invalid');
 return '<div class="account-page"><header class="account-cover"><div><h1>Account settings</h1>'+
   '<p>Manage your MovieDetect profile, viewing preferences, and membership.</p></div>'+
   '<a class="button outline" href="/watchlist" data-nav>'+icon('bookmark')+' Watchlist</a></header>'+
   '<div class="account-layout"><aside class="account-sidebar"><div class="account-identity">'+avatar+
   '<div><strong>'+escape(user.name)+'</strong><span>'+escape(current)+' plan</span></div></div>'+
   '<nav aria-label="Account settings">'+sections.map(([id,glyph,label])=>
     '<a href="#'+id+'">'+icon(glyph)+' '+escape(label)+'</a>').join('')+'</nav>'+
   '<button type="button" class="plain account-signout" data-action="signout">Sign out '+icon('arrow')+'</button></aside>'+
   '<div class="account-content">'+
   (payment==='return'?'<p class="account-message" role="status">Payment status updates after confirmation from Monnify.</p>':
     '')+
   '<section id="personal" class="account-card"><h2>Profile</h2><p>Choose your display name, picture, and appearance.</p>'+
   '<form id="profile-form" class="account-form"><div class="account-fields">'+
   '<label>Display name<input name="name" value="'+escape(user.name)+'" required maxlength="100" autocomplete="name"></label>'+
   '<label>Appearance<select name="theme">'+['dark','light'].map(theme=>'<option value="'+theme+'" '+
     (theme===(user.theme||load('theme','dark'))?'selected':'')+'>'+theme[0].toUpperCase()+theme.slice(1)+'</option>').join('')+'</select></label></div>'+
   '<div class="account-picture">'+avatar+'<div><label>Profile picture<input name="avatar" type="file" accept="image/jpeg,image/png,image/webp"></label>'+
   (user.avatar?'<label class="check-label"><input name="removeAvatar" type="checkbox"> Remove current picture</label>':'')+
   '</div></div><div class="account-save"><button class="button" type="submit">Save profile</button><p class="form-status" role="status"></p></div></form></section>'+
   '<section id="preferences" class="account-card"><h2>Viewing preferences</h2><p>Set the language, market, and currency MovieDetect uses for your account.</p>'+
   '<form id="settings-form" class="account-form" data-account-settings><div class="account-fields account-region">'+preferenceFields()+
   '</div><div class="account-save"><button class="button" type="submit">Save preferences</button><p class="form-status" role="status"></p></div></form></section>'+
   '<section id="security" class="account-card"><h2>Sign-in &amp; security</h2>'+
   (hasEmail?'<div class="account-row"><div><strong>Email address</strong><p>'+escape(user.email)+'</p></div>'+
     '<span class="account-badge'+(user.emailVerified?' verified':'')+'">'+(user.emailVerified?'Verified':'Awaiting verification')+'</span></div>'+
     (!user.emailVerified?(capabilities.email?'<button class="button outline" type="button" data-action="verify-email-request">Send verification link</button>':
     '<p>Verification email is currently unavailable.</p>'):'')+
     '<div class="account-row"><div><strong>Password recovery</strong><p>Use the recovery option for your sign-in method.</p></div>'+
     '<a class="button outline" href="/forgot-password" data-nav>Reset MovieDetect password</a>'+
     (capabilities.supabaseAuth?'<a class="inline-link" href="/recover?provider=supabase" data-nav>Reset Supabase password</a>':'')+
     '<a class="inline-link" href="/signin" data-nav>Firebase sign-in options</a></div>'+
     (capabilities.supabaseAuth?'<a class="button outline" href="/signin?provider=supabase&amp;redirect=%2Fprofile" data-nav>Link Supabase sign-in</a>':''):
     '<div class="account-row"><div><strong>Phone sign-in</strong><p>Use your mobile number and SMS code to sign in.</p></div></div>')+
   '</section><section id="reminders" class="account-card"><h2>Reminders</h2>'+
   '<form id="reminder-settings-form" class="account-form"><label class="check-label"><input name="installmentReminders" type="checkbox" '+
    (user.installmentReminders?'checked':'')+'> Show upcoming installment reminders in your account</label>'+
   '<div class="account-save"><button class="button outline" type="submit">Save reminders</button><p class="form-status" role="status"></p></div></form>'+
   releaseRemindersPanel()+'</section>'+
   '<section id="billing" class="account-card profile-billing"><h2>Membership &amp; billing</h2>'+
   '<div class="account-row"><div><strong>'+escape(current)+' plan</strong><p>Pausing premium access keeps your original paid-through date.</p></div>'+
   '<button type="button" class="button outline" data-action="plans">View plans</button></div>'+
   '<p>Monnify presents available Nigerian naira payment options at checkout.</p>'+
   (due?'<p class="billing-reminder" role="status">Installment reminder · '+formatMoney(due.amountDue,due.currency)+' due '+formatDate(due.nextDue)+'</p>':'')+
   '<h3>Memberships</h3>'+(membershipCards?'<div class="plan-grid">'+membershipCards+'</div>':'<p class="empty">No memberships yet.</p>')+
   '<h3>Payment history</h3>'+(payments?'<ul class="payment-history">'+payments+'</ul>':'<p class="empty">No payments recorded.</p>')+'</section>'+
   '<section class="account-card account-help"><h2>Need help?</h2><button type="button" class="button outline" data-action="support">Contact support</button>'+
   '<a class="inline-link" href="/privacy" data-nav>Privacy policy</a></section></div></div></div>';
}
function releaseRemindersPanel(){
  const reminders=state.releaseReminders;
  const marketName=code=>new Intl.DisplayNames(state.language,{type:'region'}).of(code)||code;
  const statuses={
    scheduled:'Scheduled', 'release-date-reached':'Scheduled date reached', available:'Available',
    'provider-unconfigured':'Provider feed not connected','lookup-unavailable':'Could not check provider',waiting:'Awaiting updates'
  };
  const list=reminders.map(reminder=>{
    const title=titleById(reminder.titleId)||reminder.title;
    if(!title)return '';
    const status=statuses[reminder.status]||statuses.waiting;
    return '<li><div><strong>'+escape(title.title)+'</strong><small>'+releaseKinds[reminder.kind]+' · '+escape(marketName(reminder.country))+'</small>'+
      '<small>'+status+(reminder.date?' · '+releaseDateLabel(reminder.date):'')+'</small></div><div class="release-actions">'+
      (reminder.link?'<button class="button outline" type="button" data-action="title" data-value="'+escape(title.id)+'">View providers</button>':
        reminder.kind==='playback'&&reminder.status==='available'?'<button class="button outline" type="button" data-action="title" data-value="'+title.id+'">View title</button>':'')+
      '<button class="button outline" type="button" data-action="release-remove" data-value="'+title.id+'" data-kind="'+reminder.kind+'" data-country="'+reminder.country+'" aria-label="Remove '+releaseKinds[reminder.kind]+' reminder for '+escape(title.title)+'">Remove</button></div></li>';
  }).join('');
  return '<section class="release-reminders"><h3>Release reminders</h3>'+
    (list?'<p>Dates and availability can change. Check for updates when you open MovieDetect.</p><ul class="payment-history">'+list+'</ul>'+
      '<button type="button" class="button outline" data-action="release-check">Check for updates</button>':
      '<p>Use Notify Me on a title to add an in-app reminder.</p>')+'</section>';
}
function notifyTitle(id){
  const title=titleById(id);
  if(!title)return;
  const country=state.country;
  const market=new Intl.DisplayNames(state.language,{type:'region'}).of(country)||country;
  const choices=[
    ...(releaseDate(title)?[['release',releaseDateLabel(releaseDate(title))]]:[]),
    ['provider',capabilities.watchProviders?'Check listing changes for this market.':'Regional provider checks start once the feed is connected.'],
    ['playback','Check whether MovieDetect adds a playable source.']
  ];
  show('<section class="release-dialog"><h2>Notify Me</h2><p>'+escape(title.title)+' · '+escape(market)+'</p>'+
    (state.user?'<p>Manage these in-app reminders in Profile.</p><ul class="payment-history">'+choices.map(([kind,description])=>{
      const saved=state.releaseReminders.some(row=>row.titleId===id&&row.kind===kind&&row.country===country);
      return '<li><div><strong>'+releaseKinds[kind]+'</strong><small>'+description+'</small></div>'+
        '<button class="button outline" type="button" data-action="release-toggle" data-value="'+id+'" data-kind="'+kind+'" data-country="'+country+'" data-saved="'+saved+'" aria-pressed="'+saved+'">'+
        (saved?'Following':'Follow')+'</button></li>';
    }).join('')+'</ul><button type="button" class="button outline" data-action="profile">Manage reminders</button>':
      '<p>Sign in to save reminders to your account.</p><a class="button" href="/signin" data-nav>Sign In</a>')+
    '</section>','release');
}
async function changeReleaseReminder(id,button,saved){
  button.disabled=true;
  const fromProfile=Boolean(button.closest('.account-page'));
  const scroll=dialog.scrollTop;
  try{
    const {reminders}=await post('/api/viewer/releases',{titleId:id,kind:button.dataset.kind,country:button.dataset.country,saved});
    state.releaseReminders=reminders;
    if(!button.isConnected)return;
    if(fromProfile)render();else if(dialog.open)notifyTitle(id);
    dialog.scrollTop=scroll;
    announce(saved?'Reminder saved.':'Reminder removed.');
  }catch(error){announce(error.message,true);}
  finally{button.disabled=false;}
}
function showProfile(){
  if(!state.user){navigate('/signin?redirect=%2Fprofile');return;}
  if(dialog.open)dialog.close();
  navigate('/profile');
}
function verifyEmail(){
  const token=location.hash.slice(1);
  const hasLink=/^[a-f0-9]{64}$/.test(token);
  return '<section class="auth-page"><div class="auth-form-column"><div class="stack-form reference-auth"><h1>Verify your email</h1>'+
    (hasLink?'<form id="verify-email-form"><p>Confirm your email to finish setting up your account.</p>'+
      '<p class="form-status" role="status"></p><button class="button" type="submit">Verify email</button></form>':
      state.user?.emailVerified?'<p>Your email is verified.</p><a class="button" href="/profile" data-nav>Continue to profile</a>':
      state.user?'<p>Verify <strong>'+escape(state.user.email)+'</strong> to unlock full playback and checkout.</p>'+
      (capabilities.email?'<button type="button" class="button" data-action="verify-email-request">Send verification link</button>'+
      '<p class="form-status" data-verification-status role="status"></p>':
      '<p>Use the same email in the sign-in options below. If you create a Firebase account, follow its verification email and then sign in here with that address.</p>'):
      '<p>Open the verification link from your inbox or sign in to request another one.</p><a class="button" href="/signin" data-nav>Sign in</a>')+
    '</div>'+(!hasLink&&state.user&&!state.user.emailVerified&&!capabilities.email?
    '<section class="stack-form reference-auth firebase-auth" data-firebase-auth hidden></section>':'')+'</div></section>';
}
async function sendVerificationLink(button){
  if(button)button.disabled=true;
  const status=main.querySelector('[data-verification-status]');
  const report=(message,error=false)=>{
    if(status?.isConnected)status.textContent=message;
    else announce(message,error);
  };
  try{
    const result=await post('/api/auth/verification/request');
    report(result.verified?'Your email is already verified.':'Check your inbox for the verification link.');
    if(button?.isConnected&&!result.verified)button.textContent='Resend verification link';
  }catch(error){report(error.message,true);}
  finally{if(button)button.disabled=false;}
}
async function profilePicture(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024)
    throw new Error('Choose a JPEG, PNG, or WebP image under 8 MB.');
  const image=await createImageBitmap(file).catch(()=>{throw new Error('The picture could not be opened.');});
  try{
    const canvas=document.createElement('canvas');
    canvas.width=192;canvas.height=192;
    const size=Math.min(image.width,image.height);
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#101820';ctx.fillRect(0,0,192,192);
    ctx.drawImage(image,(image.width-size)/2,(image.height-size)/2,size,size,0,0,192,192);
    return canvas.toDataURL('image/jpeg',0.82);
  }finally{image.close();}
}
function information(path) {
 const [heading,intro,sections]=info[path];
 const policies=['/playback-agreement','/terms','/privacy','/copyright'];
 const links=policies.includes(path)?'<nav class="section policy-links" aria-label="Related policies">'+
   policies.filter(policy=>policy!==path).map(policy=>'<p><a class="inline-link" href="'+policy+'" data-nav>'+
   escape(info[policy][0])+'</a></p>').join('')+'</nav>':'';
 return '<section class="reference-band info-banner"><div class="page-heading"><h1>'+heading+'</h1><p>'+intro+'</p><a class="button button-small" href="/contact" data-nav>Contact Support</a></div></section>'+
 '<section class="section info-list">'+sections.map(([title,body])=>'<article><h2>'+escape(title)+'</h2><p>'+escape(body)+'</p></article>').join('')+'</section>'+links;
}
function supportLinks(){
  const {email,phone}=capabilities.supportContact||{};
  const direct=[
    email?'<a class="button outline" href="mailto:'+escape(email)+'">'+escape(email)+'</a>':'',
    phone?'<a class="button outline" href="tel:'+escape(phone)+'">'+escape(phone)+'</a>':''
  ];
  const external=Object.entries(capabilities.supportChannels||{}).map(([name,url])=>
    '<a class="button outline" href="'+escape(url)+'" target="_blank" rel="noopener">'+escape(name)+'</a>');
  const links=[...direct,...external].filter(Boolean);
  return links.length?'<div class="page-actions">'+links.join('')+'</div>':'';
}
function supportForm(){
  return '<form id="contact-form" class="stack-form"><h2>Send a message</h2>'+
    '<label>Name<input name="name" autocomplete="name" maxlength="100" value="'+escape(state.user?.name||'')+'"></label>'+
    '<label>Email<input name="email" autocomplete="email" maxlength="254" type="email" required value="'+escape(state.user?.email||'')+'"></label>'+
    '<label>Subject<input name="subject" maxlength="150" required></label>'+
    '<label>Message<textarea name="message" maxlength="4000" required rows="5"></textarea></label>'+
    '<p role="status" class="form-status"></p><button class="button" type="submit">Send message</button></form>';
}
function supportPopup(){
  show('<section class="support-panel"><h2>MovieDetect Support</h2>'+
    '<p>Ask the support assistant a question or send a message to the team.</p>'+
    '<section class="support-chat"><h3>Support assistant</h3><div class="assistant-messages" role="log" aria-label="Support conversation"></div>'+
    '<form id="support-chat-form"><label>Your question<input name="question" required maxlength="500" placeholder="Playback, payments, or your account"></label>'+
    '<button class="button" type="submit">Send</button></form></section>'+
    '<details class="support-contact"><summary>Contact the team</summary>'+supportLinks()+supportForm()+'</details>'+
    '<button type="button" class="button outline" data-action="help-popup">Browse Help &amp; FAQ</button></section>','support');
}
function helpContent(){
  return info['/help'][2].map(([question,answer])=>'<details><summary>'+escape(question)+'</summary><p>'+escape(answer)+'</p></details>').join('');
}
function supportAnswer(question){
  const topics=[
    [/pause|resume|renew|expire|downgrade/i,'How do I pause my membership?'],
    [/payment|monnify|receipt|bill|instal|card/i,'How do payments and installments work?'],
    [/password|reset|recover/i,'How do I reset my password?'],
    [/verify|login|sign in|account/i,'How do I verify my email?'],
    [/watch|video|stream|playback|netflix|prime/i,'Why can some titles only be watched through another provider?'],
    [/install|pwa|offline/i,'How do I install MovieDetect?'],
    [/search|ai|clue|identify/i,'How does MovieDetect identify a movie?']
  ];
  const topic=topics.find(([pattern])=>pattern.test(question))?.[1];
  return info['/help'][2].find(([label])=>label===topic)?.[1]||'Open Help & FAQ for common topics, or use Contact the team to send us your question.';
}
function contact(){
  return '<section class="reference-band info-banner"><div class="page-heading reference-intro"><h1>Contact Support</h1>'+
    '<p>Get help with your account, payments, or playback.</p><button type="button" class="button" data-action="support">Open support chat</button>'+
    '</div></section><section class="section reference-contact">'+supportForm()+
    '<aside class="profile-panel"><h2>Other ways to get help</h2>'+supportLinks()+
    '<button type="button" class="button outline" data-action="help-popup">Help &amp; FAQ</button></aside></section>';
}
function recovery() {
 const params=new URLSearchParams(location.search);
 const supabase=params.get('provider')==='supabase';
 const resetPage=route()==='/reset-password';
 const token=supabase?params.get('code'):location.hash.slice(1);
 const isReset=resetPage&&(supabase?/^[A-Za-z0-9_-]{16,128}$/:/^[a-f0-9]{64}$/).test(token||'');
 const provider=supabase?' data-provider="supabase"':'';
 const form=isReset?'<form class="stack-form" id="reset-form"'+provider+'><label>New password<input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="128"></label><label>Confirm password<input name="confirmation" type="password" autocomplete="new-password" required minlength="8" maxlength="128"></label><p role="status" class="form-status"></p><button class="button">Reset password</button></form>':
  '<form class="stack-form" id="recover-form"'+provider+'><label>Email address<input name="email" type="email" required maxlength="254" autocomplete="email"></label><p role="status" class="form-status"></p><button class="button">Send recovery link</button></form>';
 const message=isReset?'Choose a new password.':supabase?
  (resetPage?'This recovery link is missing or expired. Request a new link.':'Open the Supabase recovery link in the same browser you use to request it.'):
  capabilities.email?'We’ll email a recovery link if the address is registered.':'Recovery email requires an email provider.';
 return '<section class="page-heading"><h1>Reset your password</h1><p>'+message+'</p></section><section class="section">'+form+
  '<p><a class="inline-link" href="/signin'+(supabase?'?provider=supabase':'')+'" data-nav>Back to Sign In</a></p></section>';
}
function systemStatus() {
 const components=[
  ['Web app','Preview server is running.'],
  ['Catalog','Local movie and TV catalog. Upcoming TV dates are a TVmaze snapshot.'],
  ['Accounts','Preview accounts and watchlists use local storage on the server.'],
  ['Payments',capabilities.hostedPayments?(capabilities.sandbox?'Monnify sandbox checkout is configured.':'Monnify checkout is configured.'):'Checkout is awaiting Monnify configuration.'],
  ['Email delivery',capabilities.email?'Recovery email is configured.':'Recovery email is unavailable.'],
  ['Playback',liveEvents.length?'A live-event feed is configured.':'No live-event feed is configured.']
 ];
 return '<section class="page-heading"><h1>System Status</h1><p>Current capabilities of the MovieDetect preview.</p><div class="page-actions"><a class="button" href="/api/health">Health Check</a><a class="button outline" href="/contact" data-nav>Contact Support</a></div></section>'+
 '<section class="section event-grid">'+components.map(([name,description])=>'<article class="event-card"><h2>'+name+'</h2><p>'+description+'</p></article>').join('')+'</section>';
}
const views = {'/':home,'/detect':()=>detectBox(),'/watch':()=>watch(),'/search':catalogSearchPage,
  '/people':()=>'<section class="section person-page" data-person-page></section>',
  '/movies':()=>watch('movie'),'/tv-shows':()=>watch('tv'),'/genres':genres,'/live':live,'/sports':live,'/library':library,'/watchlist':library,'/plans':()=>pricing(),'/pricing':referencePricing,'/profile':profile,'/signin':()=>authPage(),'/signup':()=>authPage(true),'/contact':contact,'/forgot-password':recovery,'/reset-password':recovery,'/verify-email':verifyEmail,'/recover':recovery,'/status':systemStatus};
for (const path of Object.keys(info)) views[path]=()=>information(path);
let adsScript;
function mountCatalogAd(path){
  if(typeof IntersectionObserver!=='function'||!['/','/movies','/tv-shows'].includes(path)||state.offline||state.memberships.some(member=>member.active&&!member.sandbox))return;
  const config=optionalCookiesAllowed()?document.querySelector('meta[name="moviedetect-ads"]')?.content:null;
  if(!config){
    const placement=main.querySelector(path==='/'?'.home-movie-rows > .home-shelf:nth-child(2)':'.catalog-feature');
    placement?.insertAdjacentHTML('afterend','<aside class="catalog-ad catalog-promo" aria-label="MovieDetectAI promotion"><small>MovieDetectAI</small><strong>Find something to watch</strong><a href="/movies" data-nav>Explore movies</a></aside>');
    return;
  }
  const [client,slot]=config.split(' ');
  if(!/^ca-pub-\d{16}$/.test(client)||!/^\d{5,20}$/.test(slot))return;
  const placement=main.querySelector(path==='/'?'.home-movie-rows > .home-shelf:nth-child(2)':'.catalog-feature');
  if(!placement)return;
  const container=document.createElement('aside');
  container.className='catalog-ad';
  container.setAttribute('aria-label','Advertisement');
  container.innerHTML='<small>Advertisement</small><ins class="adsbygoogle" data-ad-client="'+client+
    '" data-ad-slot="'+slot+'" data-ad-format="auto" data-full-width-responsive="true"></ins>';
  placement.after(container);
  const observer=new IntersectionObserver(entries=>{
    if(!entries.some(entry=>entry.isIntersecting))return;
    observer.disconnect();
    if(!container.isConnected)return;
    if(!adsScript){
      adsScript=document.createElement('script');
      adsScript.async=true;
      adsScript.crossOrigin='anonymous';
      adsScript.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client='+client;
      document.head.append(adsScript);
    }
    try{(window.adsbygoogle=window.adsbygoogle||[]).push({});}
    catch{container.remove();}
  },{rootMargin:'180px'});
  observer.observe(container);
}
let firebaseConfigRequest;
async function firebaseEmailClient(payload){
  firebaseConfigRequest??=getJson('/api/auth/firebase/config').catch(()=>{firebaseConfigRequest=null;return {};});
  const {config}=await firebaseConfigRequest;
  if(!config)return null;
  if(payload.action==='signup'&&capabilities.humanSiteKey)
    await post('/api/auth/signup',{humanToken:payload.humanToken,provider:'firebase'});
  const {firebaseEmail}=await import(firebaseClientModule);
  return firebaseEmail(config,payload);
}

let lastFirebasePage;
let humanWidgetLoader;
function mountHumanVerification(container){
  if(!container)return;
  humanWidgetLoader??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    const timeout=setTimeout(fail,15000);
    function cleanup(){
      clearTimeout(timeout);
      delete window.movieDetectTurnstileReady;
    }
    function fail(){
      cleanup();
      script.remove();
      reject(new Error('Turnstile could not load.'));
    }
    window.movieDetectTurnstileReady=()=>{
      cleanup();
      resolve(window.turnstile);
    };
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=movieDetectTurnstileReady';
    script.onerror=fail;
    document.head.append(script);
  }).catch(error=>{humanWidgetLoader=null;throw error;});
  void humanWidgetLoader.then(turnstile=>{
    if(!container.isConnected)return;
    container.replaceChildren();
    container.dataset.widgetId=turnstile.render(container,{
      sitekey:capabilities.humanSiteKey,action:container.closest('form').dataset.signup==='true'?'signup':'signin',
      size:'flexible','response-field-name':'humanToken'
    });
  }).catch(()=>{if(container.isConnected)container.textContent='Human verification could not load. Refresh the page to try again.';});
}
function render() {
  const path=route();
  if(!state.user && ['/watchlist','/library','/profile'].includes(path))history.replaceState(null,'','/signin?redirect='+encodeURIComponent(path));
  const oldWidget=main.querySelector('[data-widget-id]');
  if(oldWidget)window.turnstile?.remove(oldWidget.dataset.widgetId);
  endPreview({resumeHero:false}); renderChrome(); main.innerHTML = views[route()](); connectHeroPlayer(); syncHeroOverlays(); scheduleHero(); loadRegionalTrending(); mountCatalogAd(route());
  void loadPersonPage(main.querySelector('[data-person-page]'));
  void loadGlobalSearch(main.querySelector('[data-global-results] [data-action="global-more"]'));
  void loadCatalogProviders();
  const autoDiscover=main.querySelector('[data-auto-discover] [data-action="extended-catalog"]');
  if(autoDiscover)void loadExtendedCatalog(autoDiscover);
  const sections=Promise.allSettled([loadFreeMovies(),loadUpcomingEpisodes(),populateHighlights()]);
  mountHumanVerification(main.querySelector('[data-human-widget]'));
  const firebasePanel=main.querySelector('[data-firebase-auth]');
  if(lastFirebasePage!==path||firebasePanel){
    const pageChanged=lastFirebasePage!==path;
    lastFirebasePage=path;
    firebaseConfigRequest??=getJson('/api/auth/firebase/config').catch(()=>{firebaseConfigRequest=null;return {};});
    void firebaseConfigRequest.then(async ({config})=>{
      if(!config)return;
      const {mountFirebaseAuth,recordFirebasePage}=await import(firebaseClientModule);
      if(pageChanged&&route()===path&&optionalCookiesAllowed())await recordFirebasePage(config,path);
      if(!firebasePanel?.isConnected)return;
      mountFirebaseAuth(firebasePanel,config,()=>{
        const target=new URLSearchParams(location.search).get('redirect');
        location.assign(['/admin','/watchlist'].includes(target)?target:target==='watch'?'/watch?free=1':'/profile');
      },{allowEmail:path==='/verify-email'});
      firebasePanel.hidden=false;
    }).catch(()=>{});
  }
  if(path==='/'&&!homeFeedData){
    homeFeedData={};
    void getJson('/api/home-feed').then(data=>{
      homeFeedData=data;
      indexHomeFeed(data);
      if(route()==='/'&&!dialog.open){
        const clue=document.querySelector('#clue')?.value;
        render();
        const field=document.querySelector('#clue');
        if(field&&clue)field.value=clue;
      }
    }).catch(()=>{});
  }
  return sections;
}
function navigate(path) { if(route()!==path.split('?')[0])dismissedHeroOverlays.clear(); document.querySelector('#header').classList.remove('header-hidden'); if (location.pathname+location.search!==path) history.pushState(null,'',path); render(); window.scrollTo(0,0); }
function show(content,layout='') {
  endPreview({resumeHero:false});
  stopTracking();
  stopStream();
  heroCommand('pauseVideo');
  document.querySelector('#panel-notice').textContent='';
  dialog.dataset.panel=layout;
  dialog.classList.toggle('cinematic-detail',layout==='detail');
  dialog.classList.toggle('results-dialog',layout==='results');
  dialog.classList.toggle('mobile-drawer',layout==='drawer');
  modal.innerHTML = '<button type="button" class="icon-button close" aria-label="Close" data-action="close">'+icon('close')+'</button>'+content;
  if(dialog.open&&dialog.matches(':modal')!==(layout!=='assistant'))dialog.close();
  if(!dialog.open){
    if(layout==='assistant')dialog.show();
    else dialog.showModal();
  }
  dialog.scrollTop=0;
  scheduleHero();
}
const noticeTimers=new WeakMap();
function announce(message,error=false) {
  const target=dialog.open?document.querySelector('#panel-notice'):notice;
  target.classList.toggle('notice-error',error);
  target.textContent=message;
  clearTimeout(noticeTimers.get(target));
  noticeTimers.set(target,setTimeout(()=>{target.textContent='';},4200));
}
function preferenceFields() {
  const options = (values,current) => Object.entries(values).map(([value,label])=>'<option value="'+value+'" '+(value===current?'selected':'')+'>'+label+'</option>').join('');
  const display=new Intl.DisplayNames(state.language,{type:'region'});
  const marketOptions=Object.fromEntries(markets.map(code=>[code,display.of(code)||code]).sort((a,b)=>a[1].localeCompare(b[1],state.language)));
  return '<label>Interface language<select name="language">'+options(languageOptions,state.language)+'</select></label>'+
    '<label>Viewing market<select name="country">'+options(marketOptions,state.country)+'</select></label>'+
    '<label>Billing currency<select name="currency">'+options(Object.fromEntries(Object.keys(prices).map(key=>[key,key])),state.currency)+'</select></label>';
}
function settings() {
  show('<h2>'+t('Language and currency')+'</h2><form id="settings-form">'+
    preferenceFields()+'<button class="button" type="submit">'+t('Done')+'</button></form>');
}
function shareTitleUrl(id){
  const url=new URL('/watch',location.origin);
  url.searchParams.set('title',id);
  return url.href;
}
function shareMenu(title){
  const url=encodeURIComponent(shareTitleUrl(title.id));
  const name=encodeURIComponent(title.title);
  return '<details class="title-share"><summary class="button outline">'+icon('share')+' Share</summary><div>'+
    '<a href="https://wa.me/?text='+name+'%20'+url+'" target="_blank" rel="noopener">WhatsApp</a>'+
    '<a href="https://twitter.com/intent/tweet?text='+name+'&amp;url='+url+'" target="_blank" rel="noopener">Twitter</a>'+
    '<a href="mailto:?subject='+name+'&amp;body='+url+'">Email</a>'+
    '<button type="button" class="plain" data-action="copy-title" data-value="'+title.id+'">Copy link</button></div></details>';
}
function feedback(id){
  const title=titleById(id);
  if(!title)return;
  detailReturn={id,fromResults:Boolean(resultReturn&&!resultReturn.chat),scroll:dialog.scrollTop,focus:'title-feedback'};
  show('<h2>Feedback</h2><p>'+escape(title.title)+'</p>'+
    '<form id="title-feedback-form" data-title="'+id+'"><label>What should we improve?<select name="category" required><option value="match">Match accuracy</option><option value="watch">Viewing information</option><option value="other">Other</option></select></label>'+
    '<label>Details<textarea name="message" rows="4" required maxlength="500"></textarea></label><p class="form-status" role="status"></p><button type="submit" class="button">Send feedback</button></form>','feedback');
}
function recommendationsRail(items,isAI=false){
  return items.length?shelf(isAI?'AI-generated recommendations':'Catalog recommendations',items,null):'';
}
function loadTitleRecommendations(id){
  const panel=modal.querySelector('[data-title-recommendations]');
  if(!panel||!capabilities.ai)return;
  void getJson('/api/title-recommendations?'+new URLSearchParams({id,language:state.language})).then(result=>{
    if(!panel.isConnected||result.engine!=='ai-catalog')return;
    const items=result.ids.map(titleById).filter(Boolean);
    if(items.length)panel.innerHTML=recommendationsRail(items,true);
  }).catch(()=>{});
}
function warmNexstreamConnection(){
  if(!capabilities.nexstreamReady||document.querySelector('link[data-nexstream-connection]'))return;
  const link=document.createElement('link');
  link.rel='preconnect';
  link.href='https://api.codespecters.com';
  link.dataset.nexstreamConnection='';
  document.head.append(link);
}

async function loadSeasonList(select){
  const browser=select.closest('[data-episode-browser]');
  const status=browser.querySelector('[role="status"]');
  const list=browser.querySelector('.episode-list');
  const season=select.value;
  const request=String(Number(list.dataset.request||0)+1);
  list.dataset.request=request;
  const isCurrent=()=>browser.isConnected&&list.dataset.request===request;
  list.replaceChildren();
  status.innerHTML=loadingStatus('Loading episodes…');
  const params=new URLSearchParams({id:browser.dataset.episodeBrowser,season,language:state.language});
  try{
    const {season:data}=await getJson('/api/catalog/season?'+params);
    if(!isCurrent())return;
    const today=new Date().toISOString().slice(0,10);
    status.textContent=data.episodes.length?'':'No episodes are listed for this season.';
    list.innerHTML=data.episodes.map(episode=>'<li class="episode-row">'+(episode.still?
      '<img src="'+escape(episode.still)+'" width="300" height="169" alt="" loading="lazy">':'')+
      '<div><h4>'+episode.number+'. '+escape(episode.name||'Episode '+episode.number)+'</h4>'+
      '<small>'+[episode.airDate?releaseDateLabel(episode.airDate):'',episode.runtime?episode.runtime+' min':''].filter(Boolean).map(escape).join(' · ')+'</small>'+
      (episode.overview?'<p>'+escape(episode.overview)+'</p>':'')+
      (episode.airDate>today?'<small>Upcoming episode</small>':'<button type="button" class="button outline" data-action="episode-watch" data-value="'+episode.number+'" aria-label="Watch '+escape(episode.name||'episode '+episode.number)+'">Watch episode</button>')+'</div></li>').join('');
  }catch{if(isCurrent())status.textContent='Episode details are unavailable. You can enter an episode number below.';}
}
async function loadTitleExtras(id,selectedSeason){
  const cast=modal.querySelector('[data-title-cast]');
  if(!cast||!capabilities.tmdbCatalog)return;
  const browser=modal.querySelector('[data-episode-browser]');
  try{
    const {details}=await getJson('/api/catalog/title?'+new URLSearchParams({id,language:state.language}));
    if(!details||!cast.isConnected)return;
    if(details.cast.length||details.crew.length){
      cast.hidden=false;
      cast.innerHTML='<h3>Cast &amp; Crew</h3>'+(details.cast.length?peopleCards(details.cast.slice(0,8)):'')+
        (details.cast.length>8||details.crew.length?'<details class="additional-credits"><summary>More cast and crew</summary>'+
          (details.cast.length>8?peopleCards(details.cast.slice(8)):'')+(details.crew.length?'<h4>Crew</h4>'+peopleCards(details.crew):'')+'</details>':'')+
        '<small>Credits provided by TMDB.</small>';
    }
    if(browser&&details.seasons.length){
      const active=details.seasons.find(season=>String(season.number)===String(selectedSeason))||
        details.seasons.find(season=>season.number>0)||details.seasons[0];
      const options=details.seasons.map(season=>[season.number,season.name||'Season '+season.number]);
      browser.hidden=false;
      browser.innerHTML='<h3>Seasons and episodes</h3><label>Season<select data-tmdb-season>'+filterOptions(options,String(active.number))+
        '</select></label><p role="status" class="form-status"></p><ol class="episode-list"></ol><small>Episode details provided by TMDB.</small>';
      const manual=modal.querySelector('[data-manual-episode]');
      manual.open=false;
      manual.querySelector('summary').hidden=false;
      await loadSeasonList(browser.querySelector('[data-tmdb-season]'));
    }
  }catch{}
}
function detail(id,{fromResults=false,scroll=0,focus='',season}={}) {
  const title=titleById(id);
  if(!title)return;
  warmNexstreamConnection();
  const matched=fromResults?state.matches?.find(item=>item.id===id):null;
  const archive=title.freeProvider?.market===state.country?title.freeProvider:null;
  const canPlay=playable.includes(id);
  const official=title.officialProvider;
  const viewing=archive?'Free viewing is listed with an external provider.':canPlay?'Playback is available to eligible viewers in MovieDetect.':title.sample?'This open film preview is available in MovieDetect.':title.trailer?'No verified watch provider is available yet. You can watch the trailer.':'No verified viewing option is available for this title.';
  const resume=resumePosition(id);
  const episodePicker=title.type==='tv'?
    '<details data-manual-episode open><summary hidden>Enter season and episode numbers</summary><form class="episode-playback" data-episode-title="'+escape(id)+'"><label>Season <input name="season" type="number" min="0" max="999" value="1" required></label>'+
    '<label>Episode <input name="episode" type="number" min="1" max="9999" value="1" required></label>'+
    '<button class="button" type="submit">Watch Episode</button></form></details>':'';
  const watchAction=episodePicker?'':'<button type="button" class="button" data-action="detail-stream" data-value="'+escape(id)+'">'+
    icon('play')+' '+(resume?'Resume':title.openFilm?'Watch full film free':'Watch Now')+'</button>';
  const action=watchAction+(title.trailer?'<button type="button" class="button outline" data-action="inline-trailer" data-value="'+
    escape(id)+'">'+icon('play')+' Play Trailer</button>':'');
  const bannerTrailer=title.trailer?'<button type="button" aria-label="Play trailer for '+escape(title.title)+'" class="banner-trailer-play" data-action="inline-trailer" data-value="'+id+'">'+icon('play')+'</button>':'';
  const rating=title.rating?'<div class="catalog-rating"><span>Catalog rating</span><strong><b aria-hidden="true">★</b> '+title.rating+'/10</strong></div>':'<p>No catalog rating available.</p>';
  const similar=titles.filter(item=>item.id!==id&&item.type===title.type&&(item.genres||[item.genre]).some(genre=>(title.genres||[title.genre]).includes(genre)))
    .sort((a,b)=>(b.rating||0)-(a.rating||0)).slice(0,5);
  const trending=(title.type==='tv'?trendingShows:trendingMovies).filter(item=>item.id!==id);
  const seen=new Set([id,...similar.map(item=>item.id)]);
  const picks=titles.filter(item=>!seen.has(item.id)&&(item.type||'movie')===(title.type||'movie')&&!item.sample)
    .sort((a,b)=>(b.rating||0)-(a.rating||0)).slice(0,8);
  show('<article class="title-screen" data-title="'+id+'"><div class="detail-backdrop" style="--detail-art:url('+escape(title.backdropUrl||artwork(title.backdrop||title.poster||id))+')">'+
    '<div class="detail-media">'+bannerTrailer+'</div><div class="detail-heading"><div><h2>'+escape(title.title)+'</h2>'+titleMeta(title)+'</div>'+
    (matched?confidenceBadge(matched):'')+'</div></div><div class="detail-columns"><div>'+genreTags(title)+
    '<section><h3>Overview</h3><p>'+escape(title.description)+'</p></section><section data-title-cast'+(title.cast?'':' hidden')+'>'+
    (title.cast?'<h3>Cast &amp; Crew</h3><p>'+escape(title.cast)+'</p>':'')+'</section>'+
    '<div class="detail-actions">'+action+watchlistButton(id)+'<button type="button" class="button outline" data-action="notify-title" data-value="'+id+'">Notify Me</button>'+'<button type="button" class="button outline" data-action="title-feedback" data-value="'+id+'">'+icon('message')+' Feedback</button>'+shareMenu(title)+'</div>'+
    '<p class="title-playback-status">Select Watch Now or Watch Episode to check full playback.</p>'+
    (episodePicker?'<section class="episode-browser" data-episode-browser="'+escape(id)+'" hidden></section>'+episodePicker:'')+(title.type==='tv'?'<details class="tv-schedule"><summary>Episode schedule</summary><div data-tv-schedule></div></details>':'')+(releaseDate(title)?'<p>Scheduled '+releaseDateLabel(releaseDate(title))+
      (title.releaseSource?' · <a class="inline-link" href="'+escape(title.releaseSource)+'" target="_blank" rel="noopener">Release source</a>':'')+'</p>':'')+
    '</div><aside><details class="watch-options-dropdown"><summary>Legal Watch Options</summary><div class="watch-options-scroll" role="region" aria-label="Provider listings" tabindex="0"><p class="watch-note">'+viewing+'</p>'+
    (archive?'<div class="watch-provider"><span>'+escape(archive.name)+'<small>Free · US listing</small></span></div>':'')+
    (official?'<div class="watch-provider"><span>'+escape(official.name)+'<small>Official provider · subscription may apply</small></span></div>':'')+
    (title.attribution?'<p>'+escape(title.attribution)+' <a class="inline-link" href="'+escape(title.licenseSource||'https://peach.blender.org/about/')+'" target="_blank" rel="noopener">License</a></p>':'')+
    '<div class="regional-providers" data-watch-id="'+id+'"></div>'+
    (title.type==='tv'&&capabilities.episodeListings?'<button type="button" class="button outline" data-action="episode-listings" data-value="'+escape(id)+'">Browse episode availability</button><div data-episode-listings aria-live="polite"></div>':'')+'</div></details><section><h3>Ratings &amp; Reviews</h3>'+rating+'<div data-omdb></div></section></aside></div>'+(similar.length?'<section class="detail-similar"><h3>Similar titles</h3>'+cards(similar)+'</section>':'')+
    '<div class="detail-rails"><div data-title-recommendations>'+recommendationsRail(picks)+'</div>'+shelf('Trending Now',trending,null)+'</div></article>','detail');
  void loadTitleExtras(id,season);
  loadTitleRecommendations(id);
  const schedulePanel=modal.querySelector('.tv-schedule');
  schedulePanel?.addEventListener('toggle',async()=>{
    const output=schedulePanel.querySelector('[data-tv-schedule]');
    if(!schedulePanel.open||output.dataset.loaded)return;
    output.dataset.loaded='true';
    output.innerHTML=loadingStatus('Checking episode dates…');
    try{
      const {schedule}=await getJson('/api/episode-schedule?'+new URLSearchParams({id}));
      if(!schedule){output.textContent='No episode schedule is available for this show.';return;}
      const rows=(heading,episodes)=>episodes.length?'<h4>'+heading+'</h4><ul>'+episodes.map(item=>
        '<li><strong>S'+item.season+' E'+item.number+' · '+escape(item.name||'Episode')+'</strong><small>'+
        escape(item.airTime?formatDate(item.airTime):item.airDate?releaseDateLabel(item.airDate):'Date unannounced')+'</small></li>').join('')+'</ul>':'';
      output.innerHTML=(schedule.status?'<p>'+escape(schedule.status)+'</p>':'')+
        (rows('Upcoming',schedule.upcoming)||'<p>No announced upcoming episodes.</p>')+rows('Recently aired',schedule.recent)+
        '<small>Schedule data via <a class="inline-link" href="'+escape(schedule.url)+'" target="_blank" rel="noopener">TVmaze</a> · <a class="inline-link" href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a></small>';
    }catch{
      delete output.dataset.loaded;
      output.textContent='Episode schedules are temporarily unavailable.';
    }
  });
  const metadataPanel=modal.querySelector('[data-omdb]');
  if(capabilities.omdb&&metadataPanel)void getJson('/api/title-metadata?'+new URLSearchParams({id})).then(({metadata})=>{
    if(!metadata||!metadataPanel.isConnected)return;
    const details=[['Certification',metadata.certification],['Runtime',metadata.runtime],['Director',metadata.director],
      ['Writer',metadata.writer],['Cast',metadata.cast],['Awards',metadata.awards]];
    metadataPanel.innerHTML='<dl class="title-metadata">'+[...metadata.ratings.map(item=>[item.source,item.value]),...details]
      .filter(([,value])=>value).map(([label,value])=>'<div><dt>'+escape(label)+'</dt><dd>'+escape(value)+'</dd></div>').join('')+
      '</dl><small class="subtle">Ratings and credits via OMDb</small>';
  }).catch(()=>{});
  if(focus)modal.querySelector('[data-action="'+CSS.escape(focus)+'"]')?.focus({preventScroll:true});
  dialog.scrollTop=scroll;
  if(capabilities.watchProviders){
    const options=modal.querySelector('.watch-options-dropdown');
    const primary=modal.querySelector('[data-action="official-watch"]');
    const providers=options.querySelector('.regional-providers');
    let loaded=false;
    const load=()=>{
      if(loaded)return;
      loaded=true;
      void loadWatchOptions(id,providers,state.country);
    };
    if(primary&&title.type!=='tv')load();
    else options.addEventListener('toggle',()=>{if(options.open)load();});
  }
}
function playInlineTrailer(id){
  const title=titleById(id);
  const media=modal.querySelector('.detail-media');
  if(!title?.trailer||!media)return;
  const url=new URL(playerUrl(title,true));
  url.searchParams.set('mute','0');
  if(!media.querySelector('iframe')){
    media.innerHTML='<iframe tabindex="0" title="'+escape(title.title)+' trailer" src="'+escape(url.href)+'" allow="autoplay; fullscreen; encrypted-media" allowfullscreen></iframe>';
  }else media.querySelector('iframe').focus({preventScroll:true});
  dialog.scrollTop=0;
}
function detailPlayback(id,button){
  detailReturn={id,fromResults:Boolean(resultReturn&&!resultReturn.chat),scroll:dialog.scrollTop,focus:button.dataset.action};
  void openStream('title',id);
}
function closePanel(){
  if(detailReturn){
    const {id,...options}=detailReturn;
    detailReturn=null;
    detail(id,options);
  }else if(resultReturn && dialog.dataset.panel!=='results'){
    const origin=resultReturn;
    resultReturn=null;
    if(origin.chat)showAssistant(origin.focusId);else showResults(origin);
  }else dialog.close();
}
function openSharedTitle(){
  if(route()!=='/watch')return;
  const id=new URLSearchParams(location.search).get('title');
  if(!id)return;
  if(titleById(id)){detail(id);return;}
  if(/^(?:tmdb-(?:tv-)?|tvmaze-)[1-9]\d{0,11}$/.test(id))void getJson('/api/movies/'+encodeURIComponent(id)).then(({movie})=>{
    if(route()!=='/watch'||new URLSearchParams(location.search).get('title')!==id||dialog.open)return;
    indexHomeFeed({lookup:[movie]});
    detail(id);
  }).catch(()=>{});
}
function providerLogo(url){
  return url?'<img class="watch-provider-logo" src="'+escape(url)+'" alt="" width="36" height="36" loading="lazy" referrerpolicy="no-referrer">':'';
}
function watchListingCredits(sources){
  return [...new Set(sources.map(source=>source.listingProvider||'Watchmode'))].map(escape).join(' · ');
}
function resultProviderGroups(data,sources,market){
  const groups=new Map();
  for(const [method,names] of data.groups||[]){
    groups.set(method==='Stream'?'Subscription':method,new Map(names.map(name=>[name.toLowerCase(),{name,method,logo:data.logos?.[name],url:data.tmdbLink}])));
  }
  for(const source of sources){
    if(!groups.has(source.method))groups.set(source.method,new Map());
    const providers=groups.get(source.method);
    const name=source.name.toLowerCase();
    providers.set(name,{...source,logo:source.logo||providers.get(name)?.logo});
  }
  return '<div class="result-provider-scroll" role="region" aria-label="Regional providers" tabindex="0">'+
    [...groups].map(([method,providers])=>'<section><h5>'+escape(method)+'</h5><ul>'+[...providers.values()].map(provider=>{
      const label=providerLogo(provider.logo)+'<span>'+escape(provider.name)+'</span>';
      return '<li><div>'+label+'</div></li>';
    }).join('')+'</ul></section>').join('')+'</div><p class="provider-credit">Listings for '+escape(market)+
    (data.groups?.length?' · JustWatch via TMDB':'')+(sources.length?' · '+watchListingCredits(sources):'')+'</p>';
}
const watchRequest=new WeakMap();
async function loadWatchOptions(id,element=modal.querySelector('.regional-providers'),country=state.country){
  if(!element)return;
  const request={};
  watchRequest.set(element,request);
  const isCurrent=()=>element.isConnected&&watchRequest.get(element)===request;
  element.innerHTML=loadingStatus('Checking regional providers…');
  try{
    const data=await getJson('/api/watch-options?'+new URLSearchParams({id,country,language:state.language}));
    if(!isCurrent())return;
    const market=new Intl.DisplayNames(state.language,{type:'region'}).of(country);
    if(!data.available){element.textContent='No official provider listing for '+market+' in this catalog.';return;}
    const sources=data.sources||[];
    if(element.closest('.result-watch')){element.innerHTML=resultProviderGroups(data,sources,market);return;}
    const direct=sources.length?'<ul class="direct-watch-providers">'+sources.map(source=>
      '<li><div class="watch-provider">'+providerLogo(source.logo)+'<span>'+
        escape(source.name)+'<small>'+escape(source.method)+'</small></span></div></li>').join('')+
      '</ul><small>Availability provided by '+watchListingCredits(sources)+'.</small>':'';
    const regional=data.tmdbLink||(data.groups?.length?data.link:null);
    const fallback=regional?'<ul>'+data.groups.map(([label,items])=>'<li><strong>'+escape(label)+'</strong><div class="provider-logo-list">'+items.map(name=>
      '<span>'+providerLogo(data.logos?.[name])+escape(name)+'</span>').join('')+'</div></li>').join('')+'</ul>'+
      '<small>Availability data provided by JustWatch via TMDB.</small>':'';
    element.innerHTML=direct+fallback;
  }catch{if(isCurrent())element.textContent='Regional providers are temporarily unavailable.';}
}
function eventDetail(id) {
  const event=events.find(item=>item.id===id);
  if(!event)return;
  show('<small class="subtle">'+(event.sample?'Sample event · ':'')+event.type+'</small><h2>'+escape(event.title)+'</h2><p>'+eventDate(event)+'</p><p>'+escape(event.note||'')+'</p>'+

    (event.playable?'<button class="button" data-action="stream-event" data-value="'+id+'">Watch</button>':
     '<button class="button outline" data-action="reminder" data-value="'+id+'">'+(state.reminder.includes(id)?'Remove saved reminder':'Save reminder to Library')+'</button>'));

}
const playbackStartupMs=12000;
let playbackCheckTimer;
function stopStream(){
  clearTimeout(playbackCheckTimer);
  playbackCheckTimer=undefined;
  streamPlayer?.destroy();
  streamPlayer=null;
}
async function openStream(kind,id,skip=[],episode={},requestedSource='',switchedAt=null,refresh=false) {
  const resume=()=>openStream(kind,id,skip,episode,requestedSource,switchedAt,refresh);
  if(kind!=='event'&&!requirePlaybackAccount(resume))return;
  const filmTitle=kind==='event'?events.find(event=>event.id===id)?.title:titleById(id)?.title;
  const title=kind==='episode'&&filmTitle?filmTitle+' · S'+episode.season+' E'+episode.episode:filmTitle;
  if(!title)return;
  warmNexstreamConnection();
  show('<h2>'+escape(title)+'</h2><div class="playback-search" role="status">'+
    '<div class="app-loader" data-state="loading">'+loadingMark+'<p>Finding a playback source…</p></div></div>');
  let slot=modal.firstElementChild;
  const watchStarted=performance.now();
  try {
    const progress=switchedAt??(kind==='title'?Math.floor(resumePosition(id)):0);
    const params=new URLSearchParams({kind,id,country:state.country,skip:skip.join(','),progress,...episode});
    if(requestedSource)params.set('source',requestedSource);
    if(refresh)params.set('retry','1');
    const response=await fetch('/api/playback?'+params);
    const data=await response.json();
    if(!dialog.open || modal.firstElementChild!==slot)return;
    if(response.status===401&&kind!=='event'){
      state.user=null;
      requirePlaybackAccount(resume);
      return;
    }
    if(response.status===428&&data.code==='PLAYBACK_AGREEMENT_REQUIRED'){
      show('<h2>Research &amp; Playback Agreement</h2><p>Your MovieDetectAI plan gives you access to eligible in-app playback. Availability varies by title and provider.</p>'+
        '<p>By continuing, you accept the current playback agreement. MovieDetectAI saves your acceptance to your account.</p>'+
        '<p><a class="inline-link" href="/playback-agreement" target="_blank" rel="noopener">Read the full agreement</a></p>'+
        '<div class="detail-actions"><button type="button" class="button" data-agree-playback>Agree and continue</button>'+
        '<button type="button" class="button outline" data-decline-playback>Go back</button></div><p class="form-status" role="status"></p>');
      const agreement=modal.firstElementChild;
      modal.querySelector('[data-decline-playback]').addEventListener('click',()=>kind==='event'?eventDetail(id):detail(id));
      modal.querySelector('[data-agree-playback]').addEventListener('click',async event=>{
        const button=event.currentTarget;
        button.disabled=true;
        try{
          await post('/api/auth/playback-agreement',{version:data.version});
          if(dialog.open&&modal.firstElementChild===agreement)await resume();
        }catch(error){
          if(dialog.open&&modal.firstElementChild===agreement)modal.querySelector('.form-status').textContent=error.message;
        }finally{button.disabled=false;}
      });
      return;
    }
    if(response.status===403){
      show('<h2>'+escape(title)+'</h2><p>'+escape(data.error)+'</p><button type="button" data-action="plans" class="button">Explore plans</button>');
      return;
    }
    if(response.status===404||response.status===503){
      const canListProviders=kind!=='event'&&capabilities.watchProviders;
      const heading=data.code==='PLAYBACK_AGREEMENT_UNAVAILABLE'?'Agreement temporarily unavailable':response.status===503?'Source check incomplete':skip.length?'No alternate in-app stream found':'In-app playback unavailable';
      show('<h2>'+escape(title)+'</h2><section class="playback-unavailable"><h3>'+heading+'</h3>'+
        '<p role="status">'+escape(data.error)+'</p><div class="detail-actions">'+
        '<button type="button" class="button" data-check-playback>Check again</button>'+
        '<button type="button" class="button outline" data-playback-details>Back to details</button></div>'+
        (canListProviders?'<details class="watch-options-dropdown"><summary>Legal Watch Options</summary>'+
          '<div class="watch-options-scroll"><div class="regional-providers" aria-live="polite"></div></div></details>':'')+'</section>');
      modal.querySelector('[data-check-playback]').addEventListener('click',()=>
        openStream(kind,id,[],episode,'',switchedAt,true));
      modal.querySelector('[data-playback-details]').addEventListener('click',()=>{
        if(kind==='event')eventDetail(id);
        else detail(id,{fromResults:Boolean(resultReturn&&!resultReturn.chat)});
      });
      const options=modal.querySelector('.watch-options-dropdown');
      options?.addEventListener('toggle',()=>{
        if(options.open)void loadWatchOptions(id,options.querySelector('.regional-providers'));
      });
      return;
    }
    if(!response.ok)throw new Error(data.error);
    if(data.requiresSelection){
      show('<h2>'+escape(title)+'</h2><section class="playback-unavailable"><h3>Choose a playback source</h3>'+
        '<p>These providers control their own players. The Finder could not confirm that they have the full video.</p><div class="detail-actions">'+
        data.sources.map(choice=>'<button type="button" class="button outline" data-manual-source="'+escape(choice.key)+'">'+
          escape(choice.provider)+' · Playback unverified</button>').join('')+'</div>'+'</section>');
      for(const button of modal.querySelectorAll('[data-manual-source]'))button.addEventListener('click',()=>
        openStream(kind,id,skip,episode,button.dataset.manualSource,switchedAt));
      return;
    }
    const source=data.stream;
    if(source&&!reducedMotion.matches&&!document.hidden){
      const loader=modal.querySelector('.playback-search .app-loader');
      if(loader){
        loader.dataset.state='ready';
        loader.querySelector('p').textContent='Playback source found.';
        await new Promise(resolve=>setTimeout(resolve,340));
        if(!dialog.open||modal.firstElementChild!==slot)return;
      }
    }
    const trialLimit=data.trialLimitSeconds;
    const playerStarted=performance.now();
    const measurePlayback=(milestone,start=playerStarted)=>{
      if(!dialog.open||modal.firstElementChild!==slot)return;
      performance.measure('moviedetect:playback:'+source.type+':'+milestone,{start});
    };
    measurePlayback('finder-response',watchStarted);
    let switched=false;
    const isCurrent=()=>dialog.open&&modal.firstElementChild===slot;
    const stopCheck=()=>{
      if(!isCurrent())return;
      clearTimeout(playbackCheckTimer);
      playbackCheckTimer=undefined;
    };
    const checkAfterDelay=check=>{
      if(!isCurrent()||playbackCheckTimer!==undefined)return;
      playbackCheckTimer=setTimeout(()=>{
        playbackCheckTimer=undefined;
        if(isCurrent())void check();
      },playbackStartupMs);
    };
    const fallback=(force=false,resumePosition)=>{
      if((!data.hasFallback&&force!==true)||switched||!isCurrent())return false;
      switched=true;
      const video=modal.querySelector('video');
      const position=resumePosition??(video&&Number.isFinite(video.currentTime)?Math.floor(video.currentTime):null);
      void openStream(kind,id,[...skip,data.sourceKey],episode,'',position,force);
      return true;
    };
    const rejectShortVideo=duration=>{
      const expected=data.expectedDurationSeconds;
      if(!isCurrent()||!Number.isFinite(duration)||duration<=0||!expected||
        duration>=expected-Math.min(90,expected*.2))return;
      if(data.hasFallback&&fallback(false,switchedAt||0))return;
      stopCheck();
      show('<h2>'+escape(title)+'</h2><p role="status">This source only has a shorter clip. The Finder could not verify a full video.</p>'+
        '<button type="button" class="button outline" data-short-details>Back to title</button>');
      modal.querySelector('[data-short-details]').addEventListener('click',()=>detail(id));
    };
    const addPlaybackControls=media=>{
      const choices=data.sources||[];
      if(!choices.length)return;
      const current=choices.find(choice=>choice.key===data.sourceKey);
      const label=choice=>{
        const parts=[choice.provider,choice.qualityHeight?choice.qualityHeight+'p':choice.providerPage?'Provider page':choice.embedOnly?'Provider quality unverified':'Quality varies'];
        if(choice.rating)parts.push(choice.rating.average.toFixed(1)+'/5 ('+choice.rating.votes+')');
        if(choice.subtitles)parts.push(choice.subtitles+' subtitle tracks');
        return parts.join(' · ');
      };
      const controls=document.createElement('div');
      controls.className='playback-options';
      controls.innerHTML=(choices.length>1?'<label>Playback source<select data-select-source>'+
        choices.map(choice=>'<option value="'+escape(choice.key)+'" '+(choice.key===data.sourceKey?'selected':'')+'>'+
          escape(label(choice))+'</option>').join('')+'</select></label>':'<p>'+escape(label(current||choices[0]))+'</p>')+
        (state.user?'<form data-rate-source><label>Rate this stream<select name="rating" required><option value="">Choose a rating</option>'+
          [5,4,3,2,1].map(value=>'<option value="'+value+'" '+(current?.rating?.mine===value?'selected':'')+'>'+value+' / 5</option>').join('')+
          '</select></label><button type="submit" class="button outline">Save rating</button><p role="status"></p></form>':'');
      media.after(controls);
      controls.querySelector('[data-select-source]')?.addEventListener('change',event=>{
        const next=event.target.value;
        const position=media instanceof HTMLVideoElement?Math.floor(media.currentTime):null;
        void openStream(kind,id,skip,episode,next,position);
      });
      controls.querySelector('[data-rate-source]')?.addEventListener('submit',async event=>{
        event.preventDefault();
        const form=event.currentTarget;
        const rating=Number(form.elements.rating.value);
        const button=form.querySelector('button');
        const status=form.querySelector('[role="status"]');
        button.disabled=true;
        try{
          const query=new URLSearchParams(params);
          query.set('source',data.sourceKey);
          const response=await post('/api/playback?'+query,{rating});
          if(current)current.rating=response.rating;
          const selector=controls.querySelector('[data-select-source]');
          if(selector&&current)selector.selectedOptions[0].textContent=label(current);
          else if(current)controls.querySelector(':scope > p').textContent=label(current);
          status.textContent='Stream rating saved.';
        }catch(error){status.textContent=error.message;}
        finally{button.disabled=false;}
      });
    };
    if(source.type==='provider-page'){
      const url=new URL(source.url);
      if(url.protocol!=='https:'||url.username||url.password)throw new Error('Provider page unavailable.');
      show('<header class="provider-browser-bar"><div><h2>'+escape(title)+'</h2><p>'+escape(source.provider)+
        ' · Provider player</p></div><button class="button outline" type="button" data-provider-back>Back to title</button></header>'+
        '<p class="form-status" role="status">If this player stalls or shows a preview, try another source.</p>'+
        '<iframe class="provider-browser" title="'+escape(title)+' on '+escape(source.provider)+
        '" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen></iframe>'+
        '<button type="button" class="button outline" data-next-playback>Try another source</button>','stream');
      slot=modal.firstElementChild;
      const frame=modal.querySelector('iframe');
      addPlaybackControls(frame);
      modal.querySelector('[data-provider-back]').addEventListener('click',()=>detail(id));
      modal.querySelector('[data-next-playback]').addEventListener('click',()=>fallback(true));
      frame.addEventListener('error',()=>fallback(true));
      frame.src=url.href;
      return;
    }
    if(source.type==='nexstream'||source.type==='vidsrc'){
      const url=new URL(source.url);
      const origin=source.type==='vidsrc'?'https://vidsrc.mov':'https://api.codespecters.com';
      if(url.origin!==origin||!url.pathname.startsWith('/embed/'))throw new Error('Player address unavailable.');
      show('<h2>'+escape(title)+'</h2><p class="form-status" role="status" data-provider-status>Connecting to the video player…</p>'+
        '<p class="research-player-label">Unclaimed AI Research Project</p>'+
        '<iframe class="trailer full-player" title="'+escape(title)+
        '" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen></iframe>'+
        '<div class="detail-actions"><button class="button outline" type="button" data-reload-player>Reload player</button>'+
        '<button class="button outline" type="button" data-fullscreen-player>Fullscreen</button></div>','stream');
      slot=modal.firstElementChild;
      const frame=modal.querySelector('iframe');
      addPlaybackControls(frame);
      const status=modal.querySelector('[data-provider-status]');
      let frameStarted;
      const load=()=>{
        frameStarted=performance.now();
        status.innerHTML=loadingStatus('Connecting to the video player…');
        frame.src=url.href;
      };
      frame.addEventListener('load',()=>{
        if(frameStarted===undefined)return;
        measurePlayback('embed-loaded',frameStarted);
        status.textContent='The provider controls this player. If it shows a preview or stalls, choose Reload player to search for another source.';
      });
      frame.addEventListener('error',()=>fallback(true));
      modal.querySelector('[data-reload-player]').addEventListener('click',()=>fallback(true));
      modal.querySelector('[data-fullscreen-player]').addEventListener('click',async ()=>{
        try{
          if(document.fullscreenElement===frame)await document.exitFullscreen();
          else if(frame.requestFullscreen)await frame.requestFullscreen();
          else if(frame.webkitRequestFullscreen)frame.webkitRequestFullscreen();
          else throw new Error('Unsupported fullscreen');
        }catch{
          status.textContent='Fullscreen is unavailable in this browser. Try the control inside the video player.';
        }
      });
      load();
      return;
    }
    if(source.type==='youtube'){
      const film=kind==='title'?titleById(id):null;
      const embed='https://www.youtube-nocookie.com/embed/'+source.id+'?'+new URLSearchParams({autoplay:'1',playsinline:'1',cc_lang_pref:state.language,enablejsapi:'1',origin:location.origin});
      const credit=film?.attribution&&film.licenseSource?'<p>'+escape(film.attribution)+' · <a class="inline-link" href="'+
        escape(film.licenseSource)+'" target="_blank" rel="noopener">License and film credits</a></p>':'';
      show('<h2>'+escape(title)+'</h2><iframe class="trailer full-player" data-full-youtube title="'+escape(title)+'" src="'+escape(embed)+
        '" allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe>'+credit,'stream');
      slot=modal.firstElementChild;
      const iframe=modal.querySelector('iframe');
      if(data.hasFallback)iframe.insertAdjacentHTML('afterend','<button class="button outline" type="button" data-next-playback>Try another source</button>');
      modal.querySelector('[data-next-playback]')?.addEventListener('click',()=>fallback());
      addPlaybackControls(iframe);
      iframe.addEventListener('error',()=>fallback(true),{once:true});
      iframe.addEventListener('provider-playing',stopCheck);
      iframe.addEventListener('provider-playing',()=>measurePlayback('playing'),{once:true});
      iframe.addEventListener('provider-stopped',stopCheck);
      iframe.addEventListener('provider-duration',event=>rejectShortVideo(event.detail));
      iframe.addEventListener('provider-buffering',()=>checkAfterDelay(()=>fallback(true)));
      checkAfterDelay(()=>fallback(true));
      iframe.addEventListener('load',()=>{
        measurePlayback('embed-loaded');
        const player=iframe.contentWindow;
        player?.postMessage(JSON.stringify({event:'listening',id:'full-playback'}),playerOrigin);
        for(const event of ['onStateChange','onAutoplayBlocked'])
          player?.postMessage(JSON.stringify({event:'command',func:'addEventListener',args:[event]}),playerOrigin);
      },{once:true});
      return;
    }
    if(source.type==='provider'){
      show('<h2>'+escape(title)+'</h2><p role="status">No verified in-app stream is available.</p>');
      return;
    }
    const film=kind==='title'?titleById(id):null;
    const credit=film?.attribution&&film.licenseSource?'<p>'+escape(film.attribution)+' · <a class="inline-link" href="'+
      escape(film.licenseSource)+'" target="_blank" rel="noopener">License and film credits</a></p>':'';
    const subtitles=source.subtitles||[];
    const tracks=subtitles.map(track=>'<track kind="'+escape(track.kind)+'" src="'+escape(track.url)+'" srclang="'+
      escape(track.language)+'" label="'+escape(track.label)+'">').join('');
    const picker=subtitles.length?'<label class="subtitle-picker">Subtitles <select aria-label="Subtitle language">'+
      '<option value="">Off</option>'+subtitles.map((track,index)=>'<option value="'+index+'">'+escape(track.label)+'</option>').join('')+
      '</select></label>':'';
    show('<h2>'+escape(title)+'</h2><video class="full-player" controls playsinline preload="metadata"'+
      (tracks?' crossorigin="anonymous"':'')+' aria-label="'+escape(title)+'">'+tracks+'</video>'+picker+
      (trialLimit?'<p class="subtle">Free trial includes the first 15 minutes of this film.</p>':'')+
      '<p class="form-status" role="status"></p>'+credit,'stream');
    slot=modal.firstElementChild;
    const video=modal.querySelector('video');
    addPlaybackControls(video);
    video.addEventListener('durationchange',()=>rejectShortVideo(video.duration));
    if(switchedAt>0)video.addEventListener('loadedmetadata',()=>{
      if(switchedAt<video.duration)video.currentTime=switchedAt;
    },{once:true});
    if(video.requestVideoFrameCallback)video.requestVideoFrameCallback(()=>measurePlayback('first-frame'));
    else video.addEventListener('playing',()=>measurePlayback('playing'),{once:true});
    const status=modal.querySelector('.form-status');
    const select=modal.querySelector('.subtitle-picker select');
    if(select){
      select.addEventListener('change',()=>{
        const selected=select.value===''?null:video.querySelectorAll('track')[Number(select.value)]?.track;
        for(const track of video.textTracks){
          if(track.kind==='subtitles'||track.kind==='captions')track.mode=track===selected?'showing':'disabled';
        }
      });
    }
    if(kind==='title')trackPlayback(video,id);
    if(trialLimit){
      const enforceLimit=()=>{
        if(video.currentTime<trialLimit)return;
        video.pause();
        if(video.currentTime>trialLimit)video.currentTime=trialLimit;
        status.textContent='You reached the 15-minute MovieDetect trial limit.';
      };
      for(const event of ['timeupdate','seeking','play'])video.addEventListener(event,enforceLimit);
    }
    video.addEventListener('error',()=>fallback(true));
    video.addEventListener('playing',stopCheck);
    video.addEventListener('pause',stopCheck);
    video.addEventListener('ended',stopCheck);
    video.addEventListener('waiting',()=>{if(!video.paused)checkAfterDelay(()=>fallback(true));});
    checkAfterDelay(()=>fallback(true));
    if(source.type==='hls' && !video.canPlayType('application/vnd.apple.mpegurl')){
      const {default:Hls}=await import('/hls.mjs');
      if(!video.isConnected)return;
      if(!Hls.isSupported()){if(fallback())return;throw new Error('This browser does not support this stream.');}
      streamPlayer=new Hls();
      streamPlayer.on(Hls.Events.ERROR,(_,error)=>{if(error.fatal)fallback(true);});
      const hls=streamPlayer;
      hls.on(Hls.Events.MANIFEST_PARSED,()=>{
        const levels=[...new Set(hls.levels.map(level=>level.height).filter(height=>height>0))].sort((a,b)=>b-a);
        if(!video.isConnected||levels.length<2)return;
        video.nextElementSibling?.insertAdjacentHTML('afterbegin','<label>Video resolution<select data-hls-level>'+
          '<option value="-1">Auto</option>'+levels.map(height=>'<option value="'+height+'">'+height+'p</option>').join('')+'</select></label>');
        modal.querySelector('[data-hls-level]')?.addEventListener('change',event=>{
          const height=Number(event.target.value);
          hls.nextLevel=height===-1?-1:hls.levels.findIndex(level=>level.height===height);
        });
      });
      hls.loadSource(source.url);hls.attachMedia(video);
    }else video.src=source.url;
    void video.play().catch(error=>{
      if(error.name==='NotAllowedError'&&isCurrent()){
        stopCheck();
        status.textContent='Select Play to start the video.';
      }
    });
  }catch(error){
    if(!dialog.open||modal.firstElementChild!==slot)return;
    show('<h2>'+escape(title)+'</h2><p role="status">'+escape(error.message||'Playback unavailable.')+'</p>'+
      '<button type="button" class="button" data-retry-playback>Try again</button>');
    modal.querySelector('[data-retry-playback]').addEventListener('click',resume);
  }
}
let quoteVersion = 0;
let activeQuote;
async function refreshMemberships() {
  const data=state.user?await getJson('/api/billing/memberships').catch(()=>null):null;
  state.memberships=data?.memberships||[];
  state.payments=data?.payments||[];
}
async function checkout(plan,split=false,term=3) {
  const version=++quoteVersion;
  show('<h2>'+escape((subscriptionPrices.USD||[]).find(tier=>tier.id===plan)?.name||plans[plan]||'Checkout')+'</h2><p role="status">'+loadingStatus('Preparing the payment schedule…')+'</p>');
  try {
    const quote=await post('/api/quote',{plan,currency:billingCurrency,split,term});
    if(version!==quoteVersion || !dialog.open)return;
    activeQuote={plan,currency:quote.currency,split,term};
    const paymentButton=quote.hosted?'<button class="button" data-action="confirm-quote">Continue to Monnify</button>':'<p role="status">Monnify checkout is awaiting configuration.</p>';
    const manualRequest=state.user&&!split&&[4,5].includes(plan)?'<details class="manual-payment"><summary>Already paid outside Monnify?</summary>'+
      '<form id="manual-payment-request" class="stack-form"><label>Payment reference<input name="reference" required minlength="3" maxlength="120" autocomplete="off"></label>'+
      '<button class="button outline">Request payment review</button><p class="form-status" role="status"></p></form></details>':'';
    const schedule=quote.term===1?'':('<div class="tabs"><button data-action="upfront" data-value="'+plan+'" aria-pressed="'+!split+'">Upfront</button><button data-action="split" data-value="'+plan+'" aria-pressed="'+split+'">3 installments</button></div>');
    show('<h2>'+quote.plan+' · '+quote.term+' '+(quote.term===1?'month':'months')+'</h2><p>Monnify checkout is priced in Nigerian naira (NGN).</p><p class="subtle">'+(quote.sandbox&&quote.hosted?'Test checkout · No real charge':split?'Pay each installment when it becomes due.':'Pay upfront for this access period.')+'</p>'+schedule+
      '<dl class="quote">'+quote.payments.map((item,i)=>'<div><dt>'+(!i?'Due today':formatDate(item.due))+'</dt><dd>'+formatMoney(item.amount,quote.currency)+'</dd></div>').join('')+'<div><dt>Total</dt><dd>'+formatMoney(quote.total,quote.currency)+'</dd></div></dl>'+paymentButton+manualRequest);
  }catch{
    if(version===quoteVersion && dialog.open&&plan>=4)show('<h2>Checkout unavailable</h2><button class="button" data-action="subscription-checkout" data-value="'+plan+'">Retry</button>');
    else if(version===quoteVersion && dialog.open)show('<h2>Checkout unavailable</h2><button class="button" data-action="'+(term===1?'premium-monthly':term===12?'premium-yearly':'checkout')+'" data-value="'+plan+'">Retry</button>');
  }
}
async function payMembership(payload,button) {
  if(!payload)return;
  if(!state.user){
    pendingCheckout=payload;
    if(dialog.open)dialog.close();
    navigate('/signin');
    announce('Sign in to continue to checkout.');
    return;
  }
  if(!state.user.emailVerified){
    pendingCheckout=payload;
    show('<h2>Verify your email before checkout</h2><p>Confirm your email to continue to payment.</p>'+
      '<a class="button" href="/verify-email" data-nav>Verify my email</a>');
    return;
  }
  if(button)button.disabled=true;
  try{
    const result=await post('/api/billing/checkout',payload);
    if(result.url){
      const destination=new URL(result.url);
      if(destination.protocol!=='https:'||!destination.hostname.endsWith('.monnify.com'))throw new Error('Monnify checkout is unavailable.');
      location.assign(destination.href);
      return;
    }
    if(dialog.open)dialog.close();
    await refreshMemberships();
    navigate('/profile');
    announce(result.pending?'Payment confirmation is pending.':'Test membership updated. No payment was taken.');
  }catch(error){
    if(error.code==='MONNIFY_ORDER_INCOMPATIBLE'&&payload.id){
      await refreshMemberships();
      if(route()==='/profile')render();
    }
    announce(error.message,true);
  }
  finally{if(button)button.disabled=false;}
}
function toggle(collection,id) { return collection.includes(id)?collection.filter(item=>item!==id):[...collection,id]; }
const starterClues=['A man chooses between a red pill and a blue pill','A desert planet with giant sandworms'];
function assistantBubble(role,message,results=[]){
  const cards=results.slice(0,3).filter(match=>titleById(match.id)).map(match=>
    '<button class="chat-match" type="button" data-action="chat-title" data-value="'+escape(match.id)+'">'+
    '<img src="'+escape(poster(match))+'" alt="" loading="lazy"><span><strong>'+escape(match.title)+'</strong><small>'+escape(match.year)+'</small></span>'+
    icon('right')+'</button>').join('');
  return '<div class="chat-turn chat-'+role+'"><span class="chat-speaker">'+(role==='user'?'You':'MovieDetect')+'</span>'+
    '<div class="chat-bubble">'+escape(message)+(cards?'<div class="chat-matches">'+cards+'</div>':'')+'</div></div>';
}
function assistantReply(data){
  const count=data.results.length;
  const intro=count?'I found '+count+' possible '+(count===1?'match.':'matches.'):'I couldn’t find a close match yet.';
  return intro+' '+(data.followUp||'Tell me another detail if you’d like to narrow it down.');
}
function assistantTranscript(){
  return assistantBubble('bot','Hi! Tell me a scene, actor, or line you remember, and I’ll help you find the movie or show.')+
    assistantMessages.map(({clue,reply,results})=>assistantBubble('user',clue)+assistantBubble('bot',reply,results)).join('');
}
function assistantPanel(){
  const suggestions=assistantMessages.length?'':'<div class="chat-starters">'+starterClues.map(clue=>
    '<button type="button" class="button outline" data-action="chat-starter" data-value="'+escape(clue)+'">'+escape(clue)+'</button>').join('')+'</div>';
  return '<section class="assistant-panel" aria-label="AI Search Assistant"><header class="chat-header">'+
    '<div><h2>AI Search Assistant</h2><p>Movie and TV discovery</p></div></header>'+
    '<div class="chat-toolbar">'+(assistantFromResults?'<button type="button" class="plain" data-action="chat-results">Back to results</button>':'')+
    '<button type="button" class="plain" data-action="chat-reset">New chat</button></div>'+
    '<div class="assistant-messages" role="log" aria-label="Conversation" tabindex="0">'+assistantTranscript()+'</div>'+suggestions+
    '<form id="assistant-form"><label class="sr-only" for="assistant-clue">Message MovieDetect</label>'+
    '<div class="chat-composer"><input id="assistant-clue" name="clue" maxlength="700" required autocomplete="off" placeholder="Message MovieDetect…">'+
    '<button type="submit" class="button">Send</button></div><p role="status" class="form-status"></p></form></section>';
}
function scrollChat(log){
  log.scrollTop=log.scrollHeight;
}
function showAssistant(focusId=''){
  show(assistantPanel(),'assistant');
  scrollChat(modal.querySelector('.assistant-messages'));
  const target=focusId&&[...modal.querySelectorAll('[data-action="chat-title"]')].reverse().find(button=>button.dataset.value===focusId);
  (target||modal.querySelector('#assistant-clue')).focus({preventScroll:true});
}
function assistant(){
  assistantFromResults=false;
  assistantMessages=[];
  assistantQuery='';
  showAssistant();
}
function refineWithAssistant(){
  assistantFromResults=true;
  assistantQuery=state.clue||'';
  assistantMessages=assistantQuery?[{clue:assistantQuery,reply:assistantReply({results:state.matches||[],followUp:state.followUp}),results:state.matches||[]}]:[];
  showAssistant();
}
async function sendAssistantMessage(clue,form){
  const log=modal.querySelector('.assistant-messages');
  const input=form.querySelector('input');
  const status=form.querySelector('.form-status');
  input.value='';
  modal.querySelector('.chat-starters')?.remove();
  log.insertAdjacentHTML('beforeend',assistantBubble('user',clue));
  status.innerHTML=loadingStatus('MovieDetectAI is searching…');
  scrollChat(log);
  try{
    const {combined,result}=await findClueMatches(clue,assistantQuery);
    if(!form.isConnected||!dialog.open)return;
    assistantQuery=combined;
    const reply=assistantReply(result);
    assistantMessages.push({clue,reply,results:result.results});
    log.insertAdjacentHTML('beforeend',assistantBubble('bot',reply,result.results));
    status.textContent='';
  }catch(error){
    if(!form.isConnected||!dialog.open)return;
    log.lastElementChild.remove();
    input.value=clue;
    status.textContent=error.message||'Search failed. Try again.';
  }
  scrollChat(log);
  input.focus({preventScroll:true});
}
function trailer(id) {
 const title=titleById(id);
 show('<h2>'+title.title+' trailer</h2><iframe class="trailer" title="'+title.title+' trailer" src="https://www.youtube-nocookie.com/embed/'+title.trailer+'" allow="fullscreen; encrypted-media" allowfullscreen></iframe>');
}
async function post(path,payload={}) {
 const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
 const data=await response.json();
 if(!response.ok) throw Object.assign(new Error(data.error || 'Try again.'),{status:response.status,code:data.code});
 return data;
}
async function saveTitle(id,button) {
 const saved=!savedTitle(id);
 button.disabled=true;
 try{
   if(state.user){
     state.user.saved=(await post('/api/watchlist',{titleId:id,saved})).saved;
   }else{
     state.saved=toggle(state.saved,id);
     persist('saved',state.saved);
   }
   if(['/library','/watchlist'].includes(route())) render();
   if(button.isConnected){
     button.setAttribute('aria-pressed',String(saved));
     button.innerHTML=icon(saved?'check':'plus')+' '+(saved?'Saved to Watchlist':'Add to Watchlist');
   }
   announce(saved?'Saved to Watchlist':'Removed from Watchlist');
 }catch(error){announce(error.message,true);}
 finally{button.disabled=false;}
}
function applyTextResult(clue,data){
  if(data.engine==='movie-id')indexHomeFeed({lookup:data.results});
  resultMarket='';
  state.clue=clue;
  state.matches=data.results;
  state.followUp=data.followUp||'';
  state.engine=data.engine;
  voiceCapture?.abort();voiceCapture=null;
  resultReturn=null;detailReturn=null;
  const field=document.querySelector('#clue');
  if(field && clue)field.value=clue;
  showResults();
}
function useMode(value){
  const name=modes[Number(value)];
  if(name==='Text'){document.querySelector('#clue')?.focus();return;}
  if(name==='Face'){
    show('<h2>Face detection</h2><p>Actor identification from faces has no configured provider.</p><button class="button" data-action="close">Done</button>');
    return;
  }
  if(name==='Voice'){
    const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(Speech){
      show('<h2>Voice search</h2><p>Speak a line, a title, or a scene clue. Review the transcription before searching.</p><button type="button" class="button" data-action="voice-listen">Start listening</button><form id="voice-clue-form"><label>Transcription<textarea name="clue" rows="3" required maxlength="1000"></textarea></label><p class="form-status" role="status"></p><button class="button">Search</button></form>');
      return;
    }
    if(!capabilities.search?.audio?.enabled){
      show('<h2>Voice search</h2><p>This browser does not offer speech recognition. Enter your clue as text.</p><button class="button" data-action="close">Done</button>');
      return;
    }
  }
  const mode=name==='Voice'?'audio':name.toLowerCase();
  if(mode==='audio' && !capabilities.search?.audio?.enabled){
    show('<h2>Audio search</h2><p>Dialogue transcription needs a configured provider. Soundtrack identification is unavailable.</p><button class="button" data-action="close">Done</button>');
    return;
  }
  const description=mode==='audio'?'Upload spoken dialogue to turn it into a search clue.':
    mode==='image'?'Compare a poster or frame with the local visual catalog. Your picture stays in your browser.':
    'Compare frames from a short clip with the local visual catalog. Your video stays in your browser.';
  show('<h2>'+escape(name)+' search</h2><p>'+description+'</p><form id="media-clue-form" data-mode="'+mode+'"><label>Choose a file<input type="file" name="file" required accept="'+mode+'/*"></label><p role="status" class="form-status"></p><button class="button">Find matches</button></form>');
}
function listenForClue(button){
  if(voiceCapture)return;
  const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!Speech)return;
  const capture=new Speech();
  const status=modal.querySelector('.form-status');
  const field=modal.querySelector('textarea');
  voiceCapture=capture;
  capture.lang=({en:'en-US',fr:'fr-FR',es:'es-ES'})[state.language]||'en-US';
  capture.onresult=event=>{field.value=event.results[0][0].transcript;status.textContent='Review your clue, then select Search.';};
  capture.onerror=()=>{status.textContent='Speech recognition could not hear you. You can type the clue instead.';};
  capture.onend=()=>{if(voiceCapture===capture)voiceCapture=null;button.disabled=false;};
  try {button.disabled=true;status.textContent='Listening…';capture.start();}
  catch {voiceCapture=null;button.disabled=false;status.textContent='Speech recognition is unavailable.';}
}
async function loadExtendedCatalog(button){
  const container=button.closest('.extended-catalog');
  const status=container.querySelector('[role="status"]');
  const params=new URLSearchParams(location.search);
  params.set('type',container.dataset.kind);
  params.set('country',container.dataset.country);
  params.set('market',state.country);
  params.set('language',state.language);
  params.set('page',button.dataset.page);
  if(button.dataset.index==='1')params.set('index','1');
  button.disabled=true;
  status.innerHTML=loadingStatus('Checking the extended catalog…');
  try{
    const data=await getJson('/api/catalog/discover?'+params);
    if(!container.isConnected)return;
    const used=new Set([...main.querySelectorAll('.rail-card[data-title]')].map(card=>card.dataset.title));
    const results=data.results.filter(title=>!used.has(title.id));
    indexHomeFeed({results});
    if(results.length)container.querySelector('[data-extended-results]').insertAdjacentHTML('beforeend',cards(results));
    status.textContent=results.length?results.length+' additional titles loaded.':data.nextPage?'No new matches on this page.':'No more matching titles.';
    if(data.source==='index')button.dataset.index='1';
    if(data.nextPage){button.dataset.page=data.nextPage;button.textContent='Load more titles';}
    else button.hidden=true;
  }catch{if(container.isConnected){status.textContent='The extended catalog is temporarily unavailable.';button.textContent='Try again';}}
  finally{button.disabled=false;}
}
const actions = {
  'cookie-settings':()=>{const panel=cookiePanel();panel.hidden=false;panel.querySelector('button').focus();},
  'dismiss-install':dismissInstallReminder,
  'verify-email-request':(_,button)=>sendVerificationLink(button),
  'episode-listings':async(id,button)=>{
    const output=button.nextElementSibling;
    output.innerHTML=loadingStatus('Checking episode availability…');
    button.disabled=true;
    try{
      const {seasons}=await getJson('/api/watch-options?'+new URLSearchParams({
        id,country:state.country,language:state.language,granularity:'episode'
      }));
      const offers=sources=>[...new Set(sources.map(item=>item.name+' · '+item.method))].map(escape).join(', ');
      output.innerHTML=seasons.length?seasons.map(season=>'<details><summary>'+escape(season.title||'Season')+'</summary>'+
        (season.sources.length?'<p>'+offers(season.sources)+'</p>':'')+
        '<ul>'+season.episodes.map(episode=>'<li><strong>'+escape(episode.title||'Episode')+'</strong><p>'+
          (offers(episode.sources)||'No regional listing')+'</p></li>').join('')+'</ul></details>').join(''):
        'No episode listings for this viewing region.';
    }catch{output.textContent='Episode listings are temporarily unavailable.';}
    finally{button.disabled=false;}
  },
  profile:showProfile,
  'notify-title':notifyTitle,
  'release-toggle':(id,button)=>changeReleaseReminder(id,button,button.dataset.saved!=='true'),
  'release-remove':(id,button)=>changeReleaseReminder(id,button,false),
  'release-check':async(_,button)=>{
    button.disabled=true;
    try{
      state.releaseReminders=(await getJson('/api/viewer/releases?check=1')).reminders;
      if(!button.isConnected)return;
      render();
      announce('Release reminders checked.');
    }catch(error){announce(error.message,true);}
    finally{button.disabled=false;}
  },
  support:supportPopup,
  'help-popup':()=>show('<h2>Help &amp; FAQ</h2><div class="faq-list">'+helpContent()+'</div><button type="button" class="button" data-action="support">Open support chat</button>','support'),
  'membership-pause':async(id,button)=>{
    button.disabled=true;
    try{
      const paused=button.dataset.paused!=='true';
      await post('/api/billing/pause',{id,paused});
      await refreshMemberships();
      if(button.isConnected)render();
      announce(paused?'Membership paused. Your paid-through date stays the same.':'Membership resumed.');
    }catch(error){announce(error.message,true);}
    finally{button.disabled=false;}
  },
  recommendations:async(_,button)=>{
    button.disabled=true;
    try{
      const response=await getJson('/api/viewer/recommendations');
      state.recommendations=response.results;
      if(state.recommendations.length)render();
      announce(state.recommendations.length?'Recommendations updated.':'Watch some titles to get personalized recommendations.');
    }catch(error){announce(error.message,true);}
    finally{button.disabled=false;}
  },
  settings, assistant, trailer, plans:()=>show(pricing(true),'plans'),
  'mobile-menu':()=>show('<h2>MovieDetect</h2><div class="mobile-nav-links">'+routes.map((path,i)=>'<a data-nav href="'+path+'">'+t(routeNames[i])+'</a>').join('')+
    '<button type="button" class="button outline" data-action="settings">'+t('Language and currency')+'</button>'+installButton('plain')+(state.user?'<button type="button" class="button outline" data-action="profile">Profile</button>':'<a data-nav href="/signin">Sign In</a><a data-nav href="/signup">Get Started</a>')+'</div>','drawer'), install:installApp, title:id=>detail(id), event:eventDetail,
  signout:async()=>{try{await post('/api/auth/signout');state.user=null;state.memberships=[];state.payments=[];pendingCheckout=null;resetViewer();if(dialog.open)dialog.close();navigate('/');}catch(error){announce(error.message);}}, close:closePanel,
  mode:useMode,'voice-listen':(_,button)=>listenForClue(button),
  'sport-highlight':(id,button)=>{
    const items=JSON.parse(button.closest('[data-sports-items]').dataset.sportsItems);
    const item=items.find(video=>video.id===id);
    if(!item||!validPreview(id))return;
    show('<h2>'+escape(item.title)+'</h2><p>'+escape(item.publisher)+' · Sports highlight</p>'+
      '<iframe class="trailer full-player" title="'+escape(item.title)+'" src="'+playerOrigin+'/embed/'+id+
      '?autoplay=1&amp;playsinline=1&amp;rel=0" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen></iframe>','stream');
  },
  'stream-title':id=>openStream('title',id),'stream-event':id=>openStream('event',id),
  'confirm-quote':(_,button)=>payMembership(activeQuote,button),
  'pay-installment':(id,button)=>payMembership({id},button),
  'restart-checkout':id=>{
    const quote=state.memberships.find(member=>member.id===id)?.newCheckout;
    if(quote)void checkout(quote.plan,quote.split,quote.term);
  },
  example:value=>{ document.querySelector('#clue').value=value; document.querySelector('#detect-form').requestSubmit(); },
  'hero-dismiss':overlay=>{
    if(!heroPlayback.playing)return;
    dismissedHeroOverlays.add(overlay);
    syncHeroOverlays();
    document.querySelector('[data-action="hero-play"]')?.focus({preventScroll:true});
  },
  'hero-play':toggleHeroPlayback, 'hero-mute':toggleHeroAudio, 'hero-expand':expandHero,
  'card-preview':(_,button)=>togglePreview(button.closest('[data-preview-id]')),
  'card-mute':(_,button)=>togglePreviewAudio(button.closest('[data-preview-id]')),
  'card-save':async(id,button)=>{
    if(!state.user){announce('Sign in to add this title to your watchlist.',true);return;}
    button.disabled=true;
    try {
      const saved=!state.user.saved.includes(id);
      state.user.saved=(await post('/api/watchlist',{titleId:id,saved})).saved;
      button.innerHTML=icon(saved?'check':'plus');
      button.setAttribute('aria-label',(saved?'Remove ':'Add ')+titleById(id).title+(saved?' from watchlist':' to watchlist'));
      announce(saved?'Saved to Watchlist':'Removed from Watchlist');
    } catch(error){announce(error.message,true);}
    finally{button.disabled=false;}
  },
  'more-free-movies':(page,button)=>loadMoreFreeMovies(Number(page),button),
  'rail-prev':(_,button)=>moveRail(button,-1), 'rail-next':(_,button)=>moveRail(button,1),
  'extended-catalog':(_,button)=>loadExtendedCatalog(button),
  'global-more':(_,button)=>loadGlobalSearch(button),
  'episode-watch':(episode,button)=>{
    const browser=button.closest('[data-episode-browser]');
    const id=browser.dataset.episodeBrowser;
    const season=browser.querySelector('[data-tmdb-season]').value;
    detailReturn={id,season,fromResults:Boolean(resultReturn&&!resultReturn.chat),scroll:dialog.scrollTop};
    void openStream('episode',id,[],{season,episode});
  },
  'more-catalog':()=>{
    const url=new URL(location.href);
    url.searchParams.set('page',String(catalogLimit(url.searchParams)/catalogPageSize+1));
    history.replaceState(null,'',url);
    const scroll=window.scrollY;
    render();
    window.scrollTo(0,scroll);
  },
  filter:value=>{ state.filter=value; const url=new URL(location.href); if(url.searchParams.has('genre')) {url.searchParams.delete('genre');history.replaceState(null,'',url);} render(); }, category:value=>{ state.category=value; const url=new URL(location.href);url.searchParams.delete('category');history.replaceState(null,'',url);render(); }, status:value=>{
    state.eventStatus=value;
    const url=new URL(location.href);
    url.searchParams.set('status',value);
    url.searchParams.delete('page');
    history.replaceState(null,'',url);
    render();
  },
  save:saveTitle,'result-save':saveTitle,
  'result-title':openResultView,'result-info':openResultView,'result-watch':openResultView,
  'result-refine':refineWithAssistant,
  'chat-reset':assistant,
  'chat-results':()=>showResults({focusAction:'result-refine'}),
  'chat-title':id=>{resultReturn={chat:true,focusId:id};detail(id);},
  'chat-starter':clue=>{
    const form=modal.querySelector('#assistant-form');
    form.elements.clue.value=clue;
    form.requestSubmit();
  },
  'official-watch':()=>{
    const options=modal.querySelector('.watch-options-dropdown');
    if(!options)return;
    options.open=true;
    const summary=options.querySelector('summary');
    summary.scrollIntoView({block:'nearest'});
    summary.focus({preventScroll:true});
  },
    'inline-trailer':playInlineTrailer,'title-feedback':feedback,
  'detail-stream':(id,button)=>detailPlayback(id,button),
  'copy-title':async id=>{
    try{await navigator.clipboard.writeText(shareTitleUrl(id));announce('Title link copied.');}
    catch{announce('Could not copy the link. Use another sharing option.',true);}
  },
  reminder:saveEventReminder,
  checkout:value=>checkout(+value),
  'subscription-checkout':value=>checkout(Number(value),false,selectedBillingTerm),
  'premium-monthly':()=>checkout(3,false,1),'premium-yearly':()=>checkout(3,false,12),
  upfront:value=>checkout(+value,false,activeQuote?.term||3),split:value=>checkout(+value,true,activeQuote?.term||3),
};
document.addEventListener('change',event=>{
  if(event.target.matches('[data-tmdb-season]')){void loadSeasonList(event.target);return;}
  if(!event.target.matches('[data-billing-term]'))return;
  selectedBillingTerm=Number(event.target.value);
  if(dialog.contains(event.target))show(pricing(true));
  else render();
  (dialog.open?dialog:main).querySelector('[data-billing-term]')?.focus({preventScroll:true});
});
document.addEventListener('click',event=>{
  const nav=event.target.closest('[data-nav]');
  if(nav && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.button===0){event.preventDefault(); if(dialog.open)dialog.close(); navigate(nav.getAttribute('href'));openSharedTitle();return;}
  const button=event.target.closest('[data-action]');
  if(button && Object.hasOwn(actions,button.dataset.action)) actions[button.dataset.action](button.dataset.value,button);
});
let hoverTimer;
document.addEventListener('pointerover',event=>{
  const card=event.target.closest('[data-preview-id]');
  if(!card || card.contains(event.relatedTarget) || event.pointerType!=='mouse' || reducedMotion.matches || (dialog.open&&!dialog.contains(card))) return;
  clearTimeout(hoverTimer);
  hoverTimer=setTimeout(()=>{if(card.isConnected&&card.matches(':hover')&&(!dialog.open||dialog.contains(card)))void requestPreview(card,{hover:true});},350);
});
document.addEventListener('pointerout',event=>{
  const card=event.target.closest('[data-preview-id]');
  if(!card || card.contains(event.relatedTarget) || event.pointerType!=='mouse') return;
  clearTimeout(hoverTimer);
  if(inlinePreview?.card===card||previewLookup?.card===card)endPreview();
  else card.querySelector('.preview-state').textContent='';
});
document.addEventListener('focusout',event=>{
  const card=event.target.closest('[data-preview-id]');
  if(card && !card.contains(event.relatedTarget) && !card.matches(':hover') && inlinePreview?.card===card) endPreview();
});
dialog.addEventListener('cancel',event=>{
  if(resultReturn||detailReturn){event.preventDefault();closePanel();}
});
dialog.addEventListener('close',()=>{
  if(dialog.open)return;
  if(dialog.contains(inlinePreview?.card)||dialog.contains(previewLookup?.card))endPreview();
  resultReturn=null;detailReturn=null;
  document.querySelector('#panel-notice').textContent='';
  delete dialog.dataset.panel;
  quoteVersion++;
  voiceCapture?.abort();
  voiceCapture=null;stopTracking();stopStream();
  modal.querySelector('video')?.pause();
  dialog.classList.remove('cinematic-detail','mobile-drawer','results-dialog');
  modal.replaceChildren();
  if(heroPlayback.expanded){
    heroPlayback.expanded=false;
    dialog.classList.remove('hero-expanded');
    modal.replaceChildren();
    refreshHero(['.hero-visual']);
    document.querySelector('[data-action="hero-expand"]')?.focus({preventScroll:true});
    scheduleHero();
  } else if(heroPlayback.playing) heroCommand('playVideo');
  scheduleHero();
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){clearTimeout(hoverTimer);endPreview({resumeHero:false});}
  scheduleHero();
});
window.addEventListener('popstate',()=>{
  if(dialog.open)dialog.close();
  render();
  if(!dialog.open && new URLSearchParams(location.search).has('title'))setTimeout(openSharedTitle,0);
});
const backToTop=document.createElement('button');
backToTop.type='button';
backToTop.className='button outline back-to-top';
backToTop.textContent='Back to top ↑';
backToTop.hidden=window.scrollY<640;
backToTop.addEventListener('click',()=>window.scrollTo({top:0,behavior:reducedMotion.matches?'instant':'smooth'}));
document.body.append(backToTop);
const stickyHeader=document.querySelector('#header');
let previousScroll=Math.max(0,window.scrollY);
let scrollDirection=0;
let scrollDistance=0;
let updatingHeader=false;
window.addEventListener('scroll',()=>{
  if(updatingHeader) return;
  updatingHeader=true;
  requestAnimationFrame(()=>{
    const current=Math.max(0,window.scrollY);
    backToTop.hidden=current<640;
    const delta=current-previousScroll;
    const direction=Math.sign(delta);
    if(direction!==scrollDirection){scrollDistance=0;scrollDirection=direction;}
    scrollDistance+=Math.abs(delta);
    if(current<24) stickyHeader.classList.remove('header-hidden');
    else if(scrollDistance>=10 && direction<0) stickyHeader.classList.remove('header-hidden');
    else if(scrollDistance>=14 && direction>0 && current>stickyHeader.offsetHeight && !stickyHeader.contains(document.activeElement)) stickyHeader.classList.add('header-hidden');
    previousScroll=current;
    updatingHeader=false;
  });
},{passive:true});
stickyHeader.addEventListener('focusin',()=>stickyHeader.classList.remove('header-hidden'));

document.addEventListener('submit',async event=>{
  const episodeForm=event.target.closest('[data-episode-title]');
  if(episodeForm){
    event.preventDefault();
    const {season,episode}=Object.fromEntries(new FormData(episodeForm));
    const id=episodeForm.dataset.episodeTitle;
    detailReturn={id,fromResults:Boolean(resultReturn&&!resultReturn.chat),scroll:dialog.scrollTop};
    void openStream('episode',id,[],{season,episode});
    return;
  }
  const form=event.target;
  if(form.matches('[data-global-search]')){
    event.preventDefault();
    const q=new FormData(form).get('q').trim();
    if(q)navigate('/search?'+new URLSearchParams({q}));
    return;
  }
  if(form.matches('[data-discovery-form]')){
    event.preventDefault();
    const params=new URLSearchParams(location.search);
    for(const key of ['q','page','free','upcoming'])params.delete(key);
    for(const [key,value] of new FormData(form)){if(value)params.set(key,value);else params.delete(key);}
    state.filter='All';
    navigate(location.pathname+(params.size?'?'+params:''));
    return;
  }
  if(form.id==='manual-payment-request'){
    event.preventDefault();
    const button=event.submitter;
    const status=form.querySelector('.form-status');
    button.disabled=true;
    status.textContent='Submitting for review…';
    try{
      const reference=new FormData(form).get('reference');
      const {membership}=await post('/api/billing/manual-request',{...activeQuote,reference});
      await refreshMemberships();
      if(!form.isConnected)return;
      dialog.close();
      navigate('/profile');
      announce(membership.manualPending?'Payment reference submitted for review.':'This payment is already on your account.');
    }catch(error){status.textContent=error.message;}
    finally{button.disabled=false;}
    return;
  }
  if(form.id==='title-feedback-form'){
    event.preventDefault();
    const fields=Object.fromEntries(new FormData(form));
    const status=form.querySelector('.form-status');
    const button=form.querySelector('button[type="submit"]');
    button.disabled=true;
    try{
      await post('/api/title-feedback',{titleId:form.dataset.title,...fields});
      if(form.isConnected){closePanel();announce('Feedback saved.');}
    }catch(error){status.textContent=error.message;}
    finally{button.disabled=false;}
    return;
  }
  if(['profile-form','reminder-settings-form','verify-email-form'].includes(form.id)){
    event.preventDefault();
    const button=form.querySelector('button[type="submit"]');
    const status=form.querySelector('.form-status');
    button.disabled=true;status.textContent='';
    try{
      if(form.id!=='verify-email-form'){
        const data=new FormData(form);
        const reminders=form.id==='reminder-settings-form';
        const payload={name:reminders?state.user.name:data.get('name'),theme:reminders?(state.user.theme||load('theme','dark')):data.get('theme'),
          installmentReminders:reminders?data.has('installmentReminders'):state.user.installmentReminders};
        const file=data.get('avatar');
        if(file?.size)payload.avatar=await profilePicture(file);
        else if(data.has('removeAvatar'))payload.avatar='';
        state.user=(await post('/api/auth/profile',payload)).user;
        if(form.isConnected){
          render();
          const saved=document.getElementById(form.id);
          saved.querySelector('.form-status').textContent=reminders?'Reminder settings saved.':'Profile saved.';
          saved.querySelector('button[type="submit"]').focus({preventScroll:true});
        }
      }else{
        await post('/api/auth/verification/confirm',{token:location.hash.slice(1)});
        state.user=(await getJson('/api/auth/me')).user;
        const playback=state.user?.emailVerified?pendingPlayback:null;
        if(playback)pendingPlayback=null;
        history.replaceState(null,'',playback?.path||(state.user?'/profile':'/signin'));
        render();
        announce('Email verified.');
        if(playback)await playback.resume();
        else if(state.user?.emailVerified&&pendingCheckout){
          const selection=pendingCheckout;
          pendingCheckout=null;
          if(!selection.id)await checkout(selection.plan,selection.split,selection.term);
        }
      }
    }catch(error){status.textContent=error.message;}
    finally{button.disabled=false;}
    return;
  }
  if(form.id==='settings-form'){
    event.preventDefault();
    const data=Object.fromEntries(new FormData(form));
    const button=form.querySelector('button[type="submit"]');
    button.disabled=true;
    try{
      if(state.user)await post('/api/viewer/preferences',data);
      for(const key of viewerFields){state[key]=data[key];if(!state.user)persist(key,state[key]);}
      if(form.hasAttribute('data-account-settings')){
        render();
        const saved=document.getElementById(form.id);
        if(saved){
          saved.querySelector('.form-status').textContent='Preferences saved.';
          saved.querySelector('button[type="submit"]').focus({preventScroll:true});
        }
      }else{dialog.close();render();}
    }catch(error){
      const status=form.querySelector('.form-status');
      if(status)status.textContent=error.message;
      else announce(error.message,true);
    }
    finally{button.disabled=false;}
    return;
  }
  if(form.id==='support-chat-form'){
    event.preventDefault();
    const field=form.elements.question;
    const question=field.value.trim();
    if(!question)return;
    const log=form.parentElement.querySelector('[role="log"]');
    const clue=document.createElement('p');
    clue.className='assistant-clue';clue.textContent='You: '+question;
    const reply=document.createElement('p');
    reply.textContent='Support assistant: '+supportAnswer(question);
    log.append(clue,reply);
    log.scrollTop=log.scrollHeight;
    form.reset();
    field.focus();
    return;
  }
  if(form.id==='catalog-search'){
   event.preventDefault(); const params=new URLSearchParams(location.search);
   state.filter='All';
   params.delete('page');
   for(const [key,value] of new FormData(form)) {if(value.trim()) params.set(key,value.trim()); else params.delete(key);}
   if(params.get('q')&&['/movies','/tv-shows'].includes(route())){
     for(const key of discoveryKeys)params.delete(key);
     if(Object.hasOwn(discoveryOrders,params.get('sort')))params.delete('sort');
   }
   navigate(location.pathname+(params.size?'?'+params:'')); return;
  }
  if(['media-clue-form','voice-clue-form'].includes(form.id)){
   event.preventDefault();
   const fields=new FormData(form);
   const status=form.querySelector('.form-status');
   const button=form.querySelector('button');
   button.disabled=true;status.innerHTML=loadingStatus('Looking for a match…');
   try{
    if(form.id==='voice-clue-form'){
      const clue=fields.get('clue').trim();
      if(!clue)throw new Error('Enter or record a clue.');
      await searchClue(clue);
    }else{
      const mode=form.dataset.mode;
      const file=fields.get('file');
      if(mode==='audio'){
        if(!file.size||file.size>8*1024*1024)throw new Error('Choose an audio file under 8 MB.');
        const response=await fetch('/api/transcribe',{method:'POST',headers:{'Content-Type':file.type},body:file});
        const audio=await response.json();
        if(!response.ok || !audio.text)throw new Error(audio.error||'No spoken dialogue was found.');
        await searchClue(audio.text);
      }else{
        const matched=await matchMediaClue(file,mode);
        if(!dialog.open || !form.isConnected)return;
        applyTextResult('',{results:matched.map(id=>titleById(id)).filter(Boolean).map(title=>({...title,reason:'Visual match in the indexed catalog.'})),engine:'local-visual'});
      }
    }
   }catch(error){status.textContent=error.message||'Unable to analyze this file.';}
   finally{button.disabled=false;}
   return;
  }
  if(['account-form','contact-form','assistant-form','recover-form','reset-form'].includes(form.id)){
   event.preventDefault();
   const payload=Object.fromEntries(new FormData(form));
   const status=form.querySelector('.form-status');
   const button=form.querySelector('button[type="submit"], button.button');
   button.disabled=true; status.textContent='';
   try {
    if(form.id==='account-form'){
     const signingUp=form.dataset.signup==='true';
     if(capabilities.humanSiteKey&&!payload.humanToken)throw new Error('Complete the human verification before continuing.');
     if(signingUp && payload.password!==payload.confirmation) throw new Error('The passwords must match.');
     delete payload.confirmation;
     const endpoint='/api/auth/'+(signingUp?'signup':'signin');
     let authResult;
     if(form.dataset.provider==='supabase'){
       authResult=await post(endpoint,{...payload,provider:'supabase'});
     }else{
       const firebaseSignup=signingUp&&!capabilities.email;
       authResult=firebaseSignup?await firebaseEmailClient({...payload,action:'signup'}):null;
       if(!authResult){
         try{state.user=(await post(endpoint,payload)).user;}
         catch(error){
           if(signingUp||error.status!==401)throw error;
           authResult=await firebaseEmailClient({...payload,action:'signin'});
           if(!authResult)throw error;
         }
       }
     }
     if(authResult?.verificationRequired){
       form.reset();
       status.textContent='Check your inbox for the verification link. Once verified, sign in with the same email.';
       return;
     }
     if(authResult?.signedIn)state.user=(await getJson('/api/auth/me')).user;
     if(!state.user)throw new Error('The sign-in session could not be established. Try again.');
     await Promise.all([refreshMemberships(),refreshViewer()]);
     const next=new URLSearchParams(location.search).get('redirect');
     if(next==='/admin'){location.assign('/admin');return;}
     if(!state.user.emailVerified&&next!=='watch'){
       navigate('/verify-email');
       if(signingUp&&capabilities.email)await sendVerificationLink(main.querySelector('[data-action="verify-email-request"]'));
       return;
     }
     const playback=next==='watch'?pendingPlayback:null;
     pendingPlayback=null;
     navigate(playback?.path||(next==='watch'?'/watch?free=1':['/watchlist','/library'].includes(next)?next:'/profile'));
     if(playback)await playback.resume();
     if(pendingCheckout){
       const selection=pendingCheckout;pendingCheckout=null;
       await checkout(selection.plan,selection.split,selection.term);
     }
    } else if(form.id==='contact-form'){
     const response=await post('/api/contact',payload);
     form.reset();status.textContent=response.delivered?'Message sent to support.':'Message recorded. Email delivery is currently unavailable.';
    } else if(form.id==='recover-form'){
     if(form.dataset.provider==='supabase')await post('/api/auth/recover',{...payload,provider:'supabase'});
     else{
       if(capabilities.email)await post('/api/auth/recover',payload);
       const firebase=await firebaseEmailClient({...payload,action:'reset'});
       if(!capabilities.email&&!firebase)throw new Error('Password recovery is temporarily unavailable.');
     }
     form.reset();status.textContent='If the address is registered, check your inbox for a recovery link.';
    } else if(form.id==='reset-form'){
     if(payload.password!==payload.confirmation)throw new Error('The passwords must match.');
     if(form.dataset.provider==='supabase'){
       const token=new URLSearchParams(location.search).get('code');
       await post('/api/auth/reset',{token,password:payload.password,provider:'supabase'});
       const signIn='/signin?provider=supabase';
       state.user=null;state.memberships=[];state.payments=[];resetViewer();history.replaceState(null,'',signIn);navigate(signIn);
       announce('Supabase password reset. Sign in with your new password.');
       return;
     }
     await post('/api/auth/reset',{token:location.hash.slice(1),password:payload.password});
     state.user=null;state.memberships=[];state.payments=[];resetViewer();history.replaceState(null,'','/signin');navigate('/signin');
     announce('Password reset. Sign in with your new password.');
    } else {
     const clue=payload.clue.trim();
     if(!clue)throw new Error('Enter a clue to get started.');
     await sendAssistantMessage(clue,form);
    }
   } catch(error){
     status.textContent=error.message;
     const widget=form.querySelector('[data-widget-id]');
     if(widget)window.turnstile?.reset(widget.dataset.widgetId);
   } finally{button.disabled=false;}
   return;
  }
  if(form.id!=='detect-form')return;
  event.preventDefault();
  const button=form.querySelector('[type=submit]');
  const clue=new FormData(form).get('clue').trim();
  if(!clue){announce('Enter a clue to get started.');return;}
  button.disabled=true; button.innerHTML=loadingStatus('Searching…');
  try {
    await searchClue(clue);
  } catch { announce('Search is unavailable. Try again.'); }
  finally { button.disabled=false; button.innerHTML=(form.closest('.hero-search')?'':icon('search')+' ')+t('Detect'); }
});
if(state.user)await Promise.all([refreshMemberships(),refreshViewer()]);
else resetViewer();
const initialSections=render();
if(!cookieChoice())cookiePanel().hidden=false;
if(route()==='/'){
  let timer;
  await Promise.race([initialSections,new Promise(resolve=>{timer=setTimeout(resolve,6000);})]);
  clearTimeout(timer);
}
openSharedTitle();
window.addEventListener('offline',()=>{state.offline=true;updateConnection();});
window.addEventListener('online',()=>{
  state.offline=false;updateConnection();void syncProgress(state.user?.id);void refreshLiveEvents();
});
window.addEventListener('pagehide',()=>{tracking?.flush();void syncProgress(state.user?.id);});
setInterval(()=>{if(!document.hidden){void refreshLiveEvents();void syncProgress(state.user?.id);}},60000);


window.addEventListener('moviedetect-install-change',renderChrome);
standaloneMode.addEventListener('change',renderChrome);
