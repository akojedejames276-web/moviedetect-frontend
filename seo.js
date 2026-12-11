const pages={
  '/':['MovieDetectAI | Find Movies and TV Shows with AI','Find a movie or TV show from a scene, quote, or actor. Explore trailers, full films, and regional watch options.'],
  '/movies':['Movies | MovieDetectAI','Browse movies, discover new releases, and find full films to watch.'],
  '/tv-shows':['TV Shows and Series | MovieDetectAI','Discover TV series, check episode schedules, and find viewing options by season and episode.'],
  '/detect':['Find a Movie from a Clue | MovieDetectAI','Search for movies and TV shows using a remembered scene, actor, or line.'],
  '/watch':['Watch Free Movies | MovieDetectAI','Explore full films and regional streaming options.'],
  '/genres':['Movie and TV Genres | MovieDetectAI','Browse films and shows by genre.'],
  '/search':['Search Movies, TV and People | MovieDetectAI','Find movie titles, TV shows, and cast or crew profiles.'],
  '/live':['Live Events | MovieDetectAI','Browse live events, upcoming broadcasts, and replays.'],
  '/sports':['Live Sports | MovieDetectAI','Find live sports, upcoming matches, and replays.'],
  '/pricing':['Plans and Pricing | MovieDetectAI','Compare MovieDetectAI plans and billing options.'],
  '/about':['About MovieDetectAI','Learn how MovieDetectAI helps you discover movies and TV shows.'],
  '/playback-agreement':['Research Agreement and Playback Notice | MovieDetectAI','Learn how MovieDetectAI handles provider subscription checks and authorized playback.'],
  '/terms':['Terms of Service | MovieDetectAI','Review the terms for MovieDetectAI accounts, playback, and memberships.'],
  '/privacy':['Privacy Policy | MovieDetectAI','Learn how MovieDetectAI handles account information, search clues, viewing activity, and billing.'],
  '/copyright':['Copyright and Anti-Piracy Policy | MovieDetectAI','Learn how to report suspected copyright infringement on MovieDetectAI.'],
  '/help':['Help & FAQ | MovieDetectAI','Get help with accounts, playback, and memberships.']
};
const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export function sitemap(origin){
  return '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
    Object.keys(pages).map(path=>'<url><loc>'+escape(new URL(path,origin).href)+'</loc></url>').join('')+'</urlset>';
}
export function pageTags(url,origin,movie,noIndex=false){
  const canonical=new URL(url.pathname,origin);
  if(movie)canonical.searchParams.set('title',movie.id);
  const [title,description]=movie?[movie.title+' ('+movie.year+') | MovieDetectAI',movie.description||pages['/watch'][1]]:
    pages[url.pathname]||(url.pathname.startsWith('/people/')?['Cast and Crew | MovieDetectAI','Browse film and television credits.']:pages['/']);
  const photo=movie?.posterUrl||new URL('/icon-512.png',origin).href;
  const noindex=noIndex||!Object.hasOwn(pages,url.pathname)||url.pathname==='/watch'&&url.searchParams.has('title')&&!movie||
    url.pathname==='/search'&&url.searchParams.has('q');
  const meta=(key,value,property=false)=>'<meta '+(property?'property':'name')+'="'+key+'" content="'+escape(value)+'">';
  return '<title>'+escape(title)+'</title>'+meta('description',description.slice(0,220))+
    (noindex?meta('robots','noindex, follow'):'<link rel="canonical" href="'+escape(canonical.href)+'">')+
    meta('og:type','website',true)+meta('og:site_name','MovieDetectAI',true)+meta('og:title',title,true)+
    meta('og:description',description.slice(0,220),true)+meta('og:url',canonical.href,true)+meta('og:image',photo,true)+
    meta('twitter:card','summary_large_image');
}
