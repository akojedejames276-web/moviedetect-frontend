import { pageTags,sitemap } from './seo.js';
import { createHash,timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile,stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve,extname,sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const root = fileURLToPath(new URL('./public', import.meta.url));
const formats = { '.png':'image/png', '.mjs':'text/javascript; charset=utf-8', '.json':'application/json; charset=utf-8', '.webmanifest':'application/manifest+json', '.svg':'image/svg+xml', '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.jpg':'image/jpeg', '.mp4':'video/mp4' };
const pages = ['/', '/detect','/watch','/search','/live','/library','/plans','/movies','/tv-shows','/genres','/sports','/pricing','/watchlist','/features','/signin','/signup','/profile','/forgot-password','/reset-password','/verify-email','/recover','/status','/help','/contact','/about','/privacy','/terms','/playback-agreement','/copyright'];
const viewerPages=new Set(['/profile','/library','/watchlist']);
const adminPages=new Set(['/admin','/admin/','/admin/index.html']);
const backend=new URL(process.env.BACKEND_URL||'http://127.0.0.1:4100');
const firebaseHosting=new URL('https://moviedetectai.firebaseapp.com');
const firebaseAuthHelpers=new Set([
  '/__/auth/handler','/__/auth/handler.js','/__/auth/iframe','/__/auth/iframe.js',
  '/__/auth/experiments.js','/__/auth/links','/__/auth/links.js','/__/firebase/init.json'
]);
const publicOrigin=new URL(process.env.PUBLIC_ORIGIN||process.env.RENDER_EXTERNAL_URL||'http://localhost:3000');
const adsClient=process.env.MOVIEDETECT_ADSENSE_CLIENT||'';
const adsSlot=process.env.MOVIEDETECT_ADSENSE_SLOT||'';
const adsConfigured=/^ca-pub-\d{16}$/.test(adsClient)&&/^\d{5,20}$/.test(adsSlot);
const shell=await readFile(new URL('./public/index.html',import.meta.url),'utf8');
async function sharedTitle(url){
  const id=url.searchParams.get('title');
  if(url.pathname!=='/watch'||!/^[a-z0-9-]{1,80}$/.test(id||''))return null;
  try{
    const response=await fetch(new URL('/api/movies/'+id,backend),{
      headers:process.env.MOVIEDETECT_PROXY_TOKEN?{'x-moviedetect-proxy':process.env.MOVIEDETECT_PROXY_TOKEN}:{},
      signal:AbortSignal.timeout(2500)
    });
    return response.ok?(await response.json()).movie:null;
  }catch{return null;}
}
if(!['http:','https:'].includes(backend.protocol)||backend.username||backend.password)throw new Error('BACKEND_URL must be an HTTP or HTTPS origin.');

const qaPassword=process.env.MOVIEDETECT_QA_PASSWORD;
const researchQA=process.env.MOVIEDETECT_RESEARCH_QA==='1';
if(researchQA&&(!qaPassword||qaPassword.length<16||!process.env.MOVIEDETECT_PROXY_TOKEN)){
  throw new Error('Research QA requires MOVIEDETECT_QA_PASSWORD (16+ characters) and MOVIEDETECT_PROXY_TOKEN.');
}
const digest=value=>createHash('sha256').update(value).digest();
const qaAuthorization=researchQA?digest('Basic '+Buffer.from('tester:'+qaPassword).toString('base64')):null;

const json=(res,status,data)=>{
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(data));
};
async function pageAccess(req,admin){
  if(!req.headers.cookie)return 401;
  const headers={Cookie:req.headers.cookie};
  if(process.env.MOVIEDETECT_PROXY_TOKEN)headers['x-moviedetect-proxy']=process.env.MOVIEDETECT_PROXY_TOKEN;
  try{
    const response=await fetch(new URL(admin?'/api/admin/access':'/api/auth/me',backend),
      {headers,redirect:'error',signal:AbortSignal.timeout(4000)});
    if(response.status===401||admin&&response.status===403)return response.status;
    if(!response.ok)return 503;
    const data=await response.json();
    return admin?(data.allowed===true?200:403):(data.user?200:401);
  }catch{return 503;}
}
const allowedRequestHeaders=['accept','content-type','cookie','origin','referer','monnify-signature','x-moviedetect-admin'];
const allowedResponseHeaders=['content-type','cache-control','etag','vary','content-disposition','retry-after'];
async function proxy(req,res,url){
  const target=new URL(backend);
  target.pathname=url.pathname;
  target.search=url.search;
  const headers=new Headers();
  for(const key of allowedRequestHeaders){
    const value=req.headers[key];
    if(typeof value==='string')headers.set(key,value);
  }
  headers.set('x-forwarded-proto',publicOrigin.protocol.slice(0,-1));
  if(process.env.MOVIEDETECT_PROXY_TOKEN)headers.set('x-moviedetect-proxy',process.env.MOVIEDETECT_PROXY_TOKEN);
  const regionHeader=process.env.TRUSTED_REGION_HEADER?.toLowerCase();
  const region=regionHeader?req.headers[regionHeader]:null;
  if(typeof region==='string'&&/^[A-Z]{2}$/.test(region))headers.set('x-moviedetect-region',region);
  const abort=new AbortController();
  res.once('close',()=>{if(!res.writableFinished)abort.abort();});
  try{
    const response=await fetch(target,{
      method:req.method,headers,redirect:'manual',signal:AbortSignal.any([abort.signal,AbortSignal.timeout(45000)]),
      ...(['GET','HEAD'].includes(req.method)?{}:{body:req,duplex:'half'})
    });
    for(const key of allowedResponseHeaders){
      const value=response.headers.get(key);
      if(value!==null)res.setHeader(key,value);
    }
    if(qaAuthorization)res.setHeader('Cache-Control','no-store');
    const cookies=response.headers.getSetCookie();
    if(cookies.length)res.setHeader('Set-Cookie',cookies);
    res.writeHead(response.status);
    if(!response.body || req.method==='HEAD')return res.end();
    await pipeline(Readable.fromWeb(response.body),res);
  }catch{
    if(!res.headersSent&&!res.destroyed)json(res,502,{error:'MovieDetect API is temporarily unavailable.'});
    else if(!res.destroyed)res.destroy();
  }
}
async function proxyFirebaseAuth(req,res,url){
  if(!['GET','HEAD','POST'].includes(req.method))return json(res,405,{error:'Method not allowed.'});
  const target=new URL(url.pathname+url.search,firebaseHosting);
  const headers=new Headers();
  for(const key of ['accept','content-type','origin','referer']){
    if(typeof req.headers[key]==='string')headers.set(key,req.headers[key]);
  }
  try{
    const options={method:req.method,headers,redirect:'manual',signal:AbortSignal.timeout(15000)};
    if(req.method==='POST')Object.assign(options,{body:req,duplex:'half'});
    const response=await fetch(target,options);
    const outgoing={'Cache-Control':'no-store'};
    for(const key of ['content-type','content-security-policy','x-content-type-options','x-frame-options']){
      const value=response.headers.get(key);
      if(value)outgoing[key]=value;
    }
    const redirect=response.headers.get('location');
    if(redirect){
      const destination=new URL(redirect,target);
      if(destination.protocol!=='https:'||destination.username||destination.password)throw new Error('Invalid Firebase redirect');
      outgoing.Location=destination.origin===firebaseHosting.origin&&firebaseAuthHelpers.has(destination.pathname)?
        destination.pathname+destination.search+destination.hash:destination.href;
    }
    res.writeHead(response.status,outgoing);
    if(!response.body||req.method==='HEAD')return res.end();
    await pipeline(Readable.fromWeb(response.body),res);
  }catch{
    if(!res.headersSent&&!res.destroyed)json(res,502,{error:'The sign-in helper is temporarily unavailable.'});
    else if(!res.destroyed)res.destroy();
  }
}
createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost');
    const path=url.pathname;
    if(path==='/healthz'){
      const upstream=await fetch(new URL('/api/health',backend),{signal:AbortSignal.timeout(4000)}).catch(()=>null);
      return json(res,upstream?.ok?200:503,{ok:Boolean(upstream?.ok)});
    }
    if(path==='/api/billing/monnify/webhook'&&req.method==='POST')return await proxy(req,res,url);
    if(qaAuthorization&&!timingSafeEqual(qaAuthorization,digest(req.headers.authorization||''))){
      res.writeHead(401,{'WWW-Authenticate':'Basic realm="MovieDetect Research QA"','Cache-Control':'no-store'});
      return res.end('MovieDetect research access required.');
    }
    if(qaAuthorization){
      res.setHeader('X-Robots-Tag','noindex, nofollow');
      res.setHeader('Cache-Control','no-store');
    }
    if(path.startsWith('/api/'))return await proxy(req,res,url);
    if(firebaseAuthHelpers.has(path))return await proxyFirebaseAuth(req,res,url);
    if (!['GET','HEAD'].includes(req.method)) return json(res,404,{error:'Not found'});
    const adminPage=adminPages.has(path.toLowerCase());
    if(adminPage||viewerPages.has(path)){
      const access=await pageAccess(req,adminPage);
      res.setHeader('Cache-Control','private, no-store');
      if(access===401){
        const next=new URLSearchParams({redirect:adminPage?'/admin':path});
        res.writeHead(302,{Location:'/signin?'+next});
        return res.end();
      }
      if(access!==200)return json(res,access,{error:access===403?'A verified administrator account is required.':'Unable to verify your session. Try again shortly.'});
    }
    if(['/robots.txt','/sitemap.xml','/ads.txt'].includes(path)){
      if(path==='/ads.txt'&&!adsConfigured)return json(res,404,{error:'Ads are not configured.'});
      const isMap=path==='/sitemap.xml';
      const body=isMap?sitemap(publicOrigin):path==='/ads.txt'?'google.com, '+adsClient.slice(3)+', DIRECT, f08c47fec0942fa0\n':
        'User-agent: *\n'+(qaAuthorization?'Disallow: /\n':'Disallow: /admin\nDisallow: /api/\nSitemap: '+new URL('/sitemap.xml',publicOrigin).href+'\n');
      res.writeHead(200,{'Content-Type':isMap?'application/xml; charset=utf-8':'text/plain; charset=utf-8'});
      return res.end(req.method==='HEAD'?undefined:body);
    }
    if(pages.includes(path)||/^\/people\/[1-9]\d{0,11}$/.test(path)){
      if(path==='/reset-password'){
        res.setHeader('Cache-Control','private, no-store');
        res.setHeader('Referrer-Policy','no-referrer');
      }
      const tags=pageTags(url,publicOrigin,await sharedTitle(url),Boolean(qaAuthorization));
      const ads=adsConfigured&&!qaAuthorization?'<meta name="moviedetect-ads" content="'+adsClient+' '+adsSlot+'">':'';
      const pwa=qaAuthorization?'':'<meta name="moviedetect-pwa" content="enabled">';
      const pageShell=qaAuthorization?shell.replace(/<link rel="manifest"[^>]+>/,''):shell;
      const body=pageShell.replace(/<title>[^<]*<\/title>/,()=>tags+ads+pwa);
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
      return res.end(req.method==='HEAD'?undefined:body);
    }
    const admin=adminPage||path.toLowerCase().startsWith('/admin/');
    if(admin){
      res.setHeader('Cache-Control','no-store');
      res.setHeader('X-Robots-Tag','noindex, nofollow');
      res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'");
      res.setHeader('X-Content-Type-Options','nosniff');
    }
    const asset=adminPage?'/admin/index.html':pages.includes(path)?'/index.html':path;
    const file = resolve(root,'.'+asset);
    if (!file.startsWith(root+sep)) return json(res,404,{error:'Not found'});
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) return json(res,404,{error:'Not found'});
    const type=formats[extname(file)] || 'application/octet-stream';
    const headers={'Content-Type':type,'Content-Length':info.size};
    const media=type==='video/mp4';
    if(media)headers['Accept-Ranges']='bytes';
    const range=media&&req.headers.range;
    let streamOptions;
    let status=200;
    if(range){
      const match=/^bytes=(\d*)-(\d*)$/.exec(range);
      if(!match || (!match[1]&&!match[2]) || (match[1]===''&&Number(match[2])===0)) {
        res.writeHead(416,{'Content-Range':'bytes */'+info.size});return res.end();
      }
      const start=match[1]===''?Math.max(0,info.size-Number(match[2])):Number(match[1]);
      const end=match[1]!==''&&match[2]!==''?Math.min(info.size-1,Number(match[2])):info.size-1;
      if(!Number.isSafeInteger(start)||start>end){res.writeHead(416,{'Content-Range':'bytes */'+info.size});return res.end();}
      streamOptions={start,end};status=206;
      headers['Content-Range']='bytes '+start+'-'+end+'/'+info.size;headers['Content-Length']=end-start+1;
    }
    res.writeHead(status,headers);
    if(req.method==='HEAD')return res.end();
    const stream=createReadStream(file,streamOptions);
    stream.on('error',()=>res.destroy());
    res.on('close',()=>stream.destroy());
    stream.pipe(res);
  }catch{
    if(!res.headersSent)json(res,500,{error:'Unable to serve this request.'});
    else res.destroy();
  }
}).listen(Number(process.env.PORT||3000),'0.0.0.0');
