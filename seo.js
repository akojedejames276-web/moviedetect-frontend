const pages={
  '/':['MovieDetect | Find Movies and TV Shows with AI','Find a movie or TV show from a scene, quote, or actor. Explore trailers, full films, and regional watch options.'],
  '/movies':['Movies | MovieDetect','Browse movies, discover new releases, and find full films to watch.'],
  '/tv-shows':['TV Shows and Series | MovieDetect','Discover TV series, check episode schedules, and find viewing options by season and episode.'],
  '/detect':['Find a Movie from a Clue | MovieDetect','Search for movies and TV shows using a remembered scene, actor, or line.'],
  '/watch':['Watch Free Movies | MovieDetect','Explore full films and regional streaming options.'],
  '/genres':['Movie and TV Genres | MovieDetect','Browse films and shows by genre.'],
  '/live':['Live Events | MovieDetect','Browse live events, upcoming broadcasts, and replays.'],
  '/sports':['Live Sports | MovieDetect','Find live sports, upcoming matches, and replays.'],
  '/pricing':['Plans and Pricing | MovieDetect','Compare MovieDetect plans and billing options.'],
  '/about':['About MovieDetect','Learn how MovieDetect helps you discover movies and TV shows.'],
  '/playback-agreement':['Research Agreement and Playback Notice | MovieDetect','Learn how MovieDetect handles provider subscription checks and authorized playback.'],
  '/terms':['Terms of Service | MovieDetect','Review the terms for MovieDetect accounts, playback, and memberships.'],
  '/privacy':['Privacy Policy | MovieDetect','Learn how MovieDetect handles account information, search clues, viewing activity, and billing.'],
  '/copyright':['Copyright and Anti-Piracy Policy | MovieDetect','Learn how to report suspected copyright infringement on MovieDetect.'],
  '/help':['Help & FAQ | MovieDetect','Get help with accounts, playback, and memberships.']
};
const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export function sitemap(origin){
  return '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
    Object.keys(pages).map(path=>'<url><loc>'+escape(new URL(path,origin).href)+'</loc></url>').join('')+'</urlset>';
}
export function pageTags(url,origin,movie,noIndex=false){
  const canonical=new URL(url.pathname,origin);
  if(movie)canonical.searchParams.set('title',movie.id);
  const [title,description]=movie?[movie.title+' ('+movie.year+') | MovieDetect',movie.description||pages['/watch'][1]]:pages[url.pathname]||pages['/'];
  const photo=movie?.posterUrl||new URL('/icon-512.png',origin).href;
  const noindex=noIndex||!Object.hasOwn(pages,url.pathname)||url.pathname==='/watch'&&url.searchParams.has('title')&&!movie;
  const meta=(key,value,property=false)=>'<meta '+(property?'property':'name')+'="'+key+'" content="'+escape(value)+'">';
  return '<title>'+escape(title)+'</title>'+meta('description',description.slice(0,220))+
    (noindex?meta('robots','noindex, follow'):'<link rel="canonical" href="'+escape(canonical.href)+'">')+
    meta('og:type','website',true)+meta('og:site_name','MovieDetect',true)+meta('og:title',title,true)+
    meta('og:description',description.slice(0,220),true)+meta('og:url',canonical.href,true)+meta('og:image',photo,true)+
    meta('twitter:card','summary_large_image');
}
