const views={
  overview:['Overview','Account, payment, and support activity across MovieDetect.'],
  accounts:['Accounts','Review viewer accounts, email verification, and playback agreements.'],
  catalog:['Catalog','Browse titles currently known to MovieDetect.'],
  playback:['Playback & integrations','Pause source types for new playback requests and check provider configuration.'],
  billing:['Billing','Approve manual subscription requests and review payment history.'],
  messages:['Support messages','Review and resolve messages sent through Contact Support.'],
  feedback:['Title feedback','Review and resolve reports submitted from title pages.']
};
const main=document.querySelector('main');
const content=document.querySelector('#content');
const status=document.querySelector('#status');
const nav=document.querySelector('nav');
const toolbar=document.querySelector('#toolbar');
const planDialog=document.querySelector('#plan-dialog');
const planForm=planDialog.querySelector('form');
const planStatus=planDialog.querySelector('#plan-status');
const paymentDialog=document.querySelector('#payment-dialog');
const paymentForm=paymentDialog.querySelector('form');
const paymentStatus=paymentDialog.querySelector('#payment-status');
const paymentCancel=paymentForm.querySelector('[data-close-payment]');
const paymentSubmit=paymentForm.querySelector('button[type="submit"]');
const plans=['Free','Movies','Live','All Access','Standard','Premium','Basic'];
const sources={nexstream:'NexStream',vidsrc:'VidSrc',youtube:'YouTube',mp4:'MP4',webm:'WebM',hls:'HLS'};
const escaped=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const date=value=>value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'—';
const money=(amount,currency)=>new Intl.NumberFormat(undefined,{style:'currency',currency}).format(Number(amount)/100);
const badge=(value,positive)=>'<span class="badge'+(positive?'':' muted')+'">'+escaped(value)+'</span>';
let view='overview';
let page=1;
let query='';
let request=0;
const activeView=()=>Object.hasOwn(views,location.hash.slice(1))?location.hash.slice(1):'overview';

async function api(section,body){
  const response=await fetch('/api/admin/'+section,body?{
    method:'POST',headers:{'Content-Type':'application/json','X-MovieDetect-Admin':'1'},body:JSON.stringify(body)
  }:{cache:'no-store'});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Object.assign(new Error(data.error||'Dashboard temporarily unavailable.'),{status:response.status});
  return data;
}
function table(headers,rows){
  return '<div class="panel table-wrap"><table><thead><tr>'+headers.map(header=>'<th scope="col">'+header+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map((cell,index)=>'<td data-label="'+headers[index]+'"><div>'+cell+'</div></td>').join('')+
    '</tr>').join('')+'</tbody></table></div>';
}
function renderOverview({stats,activity,proceeds=[],expiring=[],expiringCount=0}){
  const cards={accounts:'Viewer accounts',verified:'Verified email addresses',paid:'Paid membership orders',pending:'Open support items'};
  return '<div class="cards">'+Object.entries(cards).map(([key,label])=>'<article class="card muted">'+label+'<strong>'+
    Number(stats[key]).toLocaleString()+'</strong></article>').join('')+'</div>'+
    '<section class="panel"><h2>Memberships expiring in 10 days ('+escaped(expiringCount)+')</h2>'+
    table(['Account','Plan','Paid through'],expiring.map(item=>[escaped(item.userId),escaped(item.plan),escaped(date(item.date))]))+
    '</section><section class="panel"><h2>Recorded proceeds</h2>'+table(['Currency','Payment source','Payments','Amount'],proceeds.map(item=>[
      escaped(item.currency),item.manual?'Manual confirmation':item.sandbox?'Online test':'Online',escaped(item.payments),escaped(money(item.amount,item.currency))
    ]))+'</section><section class="panel"><h2>Recent admin activity</h2>'+(activity.length?'<ul class="list">'+activity.map(item=>
    '<li><div>'+escaped(item.action)+'<div class="muted meta">'+escaped(item.target)+'</div></div><time class="muted meta">'+
    escaped(date(item.created))+'</time></li>').join('')+'</ul>':'<p class="muted">Dashboard actions will appear here.</p>')+'</section>';
}
function renderPlayback({sources:items,integrations}){
  return '<div class="two-col"><section class="panel"><h2>Playback sources</h2><ul class="list">'+items.map(({source,enabled})=>
    '<li><div>'+escaped(sources[source])+'<div class="meta">'+badge(enabled?'Allowed':'Paused',enabled)+'</div></div>'+
    '<button class="btn" type="button" data-source="'+source+'" data-enabled="'+!enabled+'" aria-label="'+
    (enabled?'Pause ':'Enable ')+escaped(sources[source])+'">'+(enabled?'Pause':'Enable')+'</button></li>').join('')+
    '</ul></section><section class="panel"><h2>Provider configuration</h2><ul class="list">'+Object.entries(integrations).map(([label,configured])=>
    '<li>'+escaped(label)+badge(configured?'Configured':'Missing',configured)+'</li>').join('')+'</ul></section></div>';
}
function renderRows(rows){
  if(!rows.length)return '<div class="panel muted">No results found.</div>';
  if(view==='accounts')return table(['Name','Email','Email verification','Account review','Playback agreement','Paid orders','Actions'],rows.map(item=>[
    escaped(item.name),escaped(item.email),badge(item.verified_at?'Verified':'Pending',item.verified_at),
    badge(item.account_approved?'Approved':'Awaiting review',Boolean(item.account_approved)),
    item.agreement_at?badge(item.approved?'Approved':'Signed',Boolean(item.approved))+' '+escaped(date(item.agreement_at)):'Pending',
    escaped(item.paid_orders),
    '<button class="btn" type="button" data-account-review="'+escaped(item.id)+'" data-approved="'+!item.account_approved+'">'+
    (item.account_approved?'Reopen account review':'Approve account')+'</button> '+
    (item.agreement_at?'<button class="btn" type="button" data-review-account="'+escaped(item.id)+'" data-approved="'+!item.approved+'">'+(item.approved?'Reopen agreement':'Approve agreement')+'</button> ':'')+
    '<button class="btn" type="button" data-suspend-account="'+escaped(item.id)+'" data-suspended="'+!item.suspended+'">'+(item.suspended?'Restore account':'Suspend account')+'</button> '+
    '<button class="btn" type="button" data-edit-account="'+escaped(item.id)+'" data-name="'+escaped(item.name)+'">Edit name</button> '+
    '<button class="btn" type="button" data-plan-account="'+escaped(item.id)+'" data-email="'+escaped(item.email)+
    '" data-email-pending="'+!item.verified_at+'">Assign or change plan</button> '+
    '<button class="btn" type="button" data-account="'+escaped(item.id)+'">Sign out all sessions</button>'
  ]));
  if(view==='catalog')return table(['Title','Type','Year','Genre','Rating'],rows.map(item=>[
    '<a href="/watch?title='+encodeURIComponent(item.id)+'">'+escaped(item.title)+' ↗</a>',
    escaped(item.type==='tv'?'TV show':'Movie'),escaped(item.year),escaped(item.genre),escaped(item.rating??'—')
  ]));
  if(view==='billing')return table(['Account','Plan','Order','Payments','Started','Actions'],rows.map(item=>{
    const paid=Number(item.paid)>0;
    const pending=item.manual_reference&&!paid&&!item.replaced_at;
    const total=money(item.total,item.currency);
    const plan=(plans[item.plan]||'Membership')+' · '+item.term+' mo';
    const mode=item.replaced_at?'Replaced':pending?'Awaiting review':item.manual_reference?'Manual payment':item.sandbox?'Sandbox':'Live';
    const verification=item.checkout_pending?'<button class="btn" type="button" data-verify-payment="'+escaped(item.id)+'">Verify Monnify payment</button> ':'';
    const action=pending?'<button class="btn primary" type="button" data-manual-request="'+escaped(item.id)+
      '" data-summary="'+escaped(item.email+' · '+plan+' · '+total)+'" data-reference="'+escaped(item.manual_reference)+'">Approve payment</button>':
      paid&&!item.replaced_at?'<button class="btn" type="button" data-membership="'+escaped(item.id)+'" data-pause="'+
        !item.paused_at+'">'+(item.paused_at?'Resume':'Pause')+'</button>':'';
    return [escaped(item.email),escaped(plan+' · '+total),
      badge(mode,paid&&!item.replaced_at)+(item.paused_at&&!item.replaced_at?' · Paused':'')+
      '<div class="muted meta">'+escaped(item.id)+'</div>'+
      (item.manual_reference?'<div class="meta">'+(item.manual_reference.startsWith('MD-ADMIN-')?'Approval ID ':'Reference ')+escaped(item.manual_reference)+'</div>':''),
      escaped(item.payments)+' recorded'+(item.split?' · installments':''),escaped(date(item.started)),verification+action];
  }));
  return rows.map(item=>'<article class="panel"><div class="section-head"><h2>'+escaped(item.title_id||item.email||'Support message')+
    '</h2>'+badge(item.resolved?'Resolved':'Open',!item.resolved)+'</div><p class="muted meta">'+
    [item.category,item.title_id&&item.email,date(item.created)].filter(Boolean).map(escaped).join(' · ')+'</p>'+
    '<p class="msg">'+escaped(item.message)+'</p><button class="btn" type="button" data-item="'+escaped(item.id)+
    '" data-resolved="'+!item.resolved+'">'+(item.resolved?'Reopen':'Mark resolved')+'</button></article>').join('');
}
async function load(){
  const id=++request;
  main.querySelector('h1').textContent=views[view][0];
  main.querySelector('#subtitle').textContent=views[view][1];
  for(const link of nav.querySelectorAll('a'))if(link.hash==='#'+view)link.setAttribute('aria-current','page');
  else link.removeAttribute('aria-current');
  content.setAttribute('aria-busy','true');
  try{
    const data=await api(view+'?'+new URLSearchParams({q:query,page}));
    if(id!==request)return;
    nav.hidden=false;
    toolbar.innerHTML='<button class="btn" type="button" data-refresh>Refresh</button>';
    if(view==='overview')content.innerHTML=renderOverview(data);
    else if(view==='playback')content.innerHTML=renderPlayback(data);
    else content.innerHTML='<form id="search"><label>Search <input name="query" type="search" maxlength="100" value="'+
      escaped(query)+'"></label><button class="btn" type="submit">Search</button></form>'+renderRows(data.rows)+
      '<div class="paging"><span>Page '+page+'</span><div class="actions"><button class="btn" type="button" data-page="-1"'+
      (page===1?' disabled':'')+'>Previous</button><button class="btn" type="button" data-page="1"'+
      (!data.more?' disabled':'')+'>Next</button></div></div>';
  }catch(error){
    if(id!==request)return;
    nav.hidden=true;
    toolbar.replaceChildren();
    const link=error.status===401?'<a class="btn primary" href="/signin?redirect=%2Fadmin">Sign in to MovieDetect</a>':
      error.status===403?'<a class="btn primary" href="/profile">Open profile and verify your email</a>':'';
    content.innerHTML='<div class="panel"><h2>'+escaped(error.message)+'</h2><div class="actions meta">'+link+
      '<button class="btn" type="button" data-refresh>Try again</button></div></div>';
  }finally{
    if(id===request)content.setAttribute('aria-busy','false');
  }
}
window.addEventListener('hashchange',()=>{
  view=activeView();
  page=1;
  query='';
  status.textContent='';
  void load();
});
function updatePlanFields(){
  const free=planForm.elements.plan.value==='0';
  const fields=planForm.querySelector('fieldset');
  fields.hidden=free;
  fields.disabled=free;
}
planForm.elements.plan.addEventListener('change',updatePlanFields);
planForm.querySelector('[data-close-plan]').addEventListener('click',()=>planDialog.close());
planForm.addEventListener('submit',async event=>{
  event.preventDefault();
  const data=new FormData(planForm);
  const userId=Number(planForm.dataset.userId);
  const plan=Number(data.get('plan'));
  const term=Number(data.get('term'));
  const payload={userId,plan,term,currency:'NGN',reference:data.get('reference')};
  const button=event.submitter;
  button.disabled=true;
  planStatus.textContent='Preparing plan change…';
  try{
    let message='Change '+planForm.dataset.email+' to '+plans[plan]+'?';
    if(plan){
      const response=await fetch('/api/quote',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({plan,term,currency:payload.currency,split:false})});
      const quote=await response.json();
      if(!response.ok)throw new Error(quote.error||'Could not load the plan price.');
      message='Confirm receipt of '+money(quote.total,quote.currency)+' for '+planForm.dataset.email+' and assign '+plans[plan]+'?';
    }
    if(!planDialog.open||!confirm(message+' This replaces their current plan.'))return;
    const result=await api('manual-membership',payload);
    planDialog.close();
    status.textContent=result.membership?'Recorded payment and assigned '+result.membership.plan+'.':'Changed membership to Free.';
    await load();
  }catch(error){planStatus.textContent=error.message;return;}
  finally{
    button.disabled=false;
    if(planStatus.textContent==='Preparing plan change…')planStatus.textContent='';
  }
});
paymentCancel.addEventListener('click',()=>paymentDialog.close());
paymentDialog.addEventListener('cancel',event=>{
  if(paymentSubmit.disabled)event.preventDefault();
});
paymentForm.addEventListener('submit',async event=>{
  event.preventDefault();
  if(paymentSubmit.disabled)return;
  const reference=paymentForm.elements.reference.value.trim();
  paymentSubmit.disabled=paymentCancel.disabled=true;
  paymentStatus.hidden=false;
  paymentStatus.textContent='Approving payment…';
  try{
    const result=await api('manual-membership',{id:paymentForm.dataset.request,reference:reference||undefined,confirmedOffline:true});
    paymentDialog.close();
    status.textContent='Payment approved and '+result.membership.plan+' assigned.';
    await load();
  }catch(error){
    paymentStatus.textContent=error.message;
  }finally{
    paymentSubmit.disabled=paymentCancel.disabled=false;
  }
});
main.addEventListener('submit',event=>{
  if(event.target.id!=='search')return;
  event.preventDefault();
  query=new FormData(event.target).get('query');
  page=1;
  void load();
});
main.addEventListener('click',async event=>{
  const button=event.target.closest('button');
  if(!button)return;
  const {page:step,source,enabled,account,item,resolved}=button.dataset;
  if(step){page+=Number(step);return load();}
  if('refresh' in button.dataset)return load();
  if(button.dataset.planAccount){
    planForm.reset();
    planForm.dataset.userId=button.dataset.planAccount;
    planForm.dataset.email=button.dataset.email;
    planDialog.querySelector('#plan-viewer').textContent=button.dataset.email+
      (button.dataset.emailPending==='true'?' · Email verification pending':'');
    planStatus.textContent='';
    updatePlanFields();
    return planDialog.showModal();
  }
  if(button.dataset.manualRequest){
    paymentForm.reset();
    paymentForm.querySelector('details').open=false;
    paymentForm.dataset.request=button.dataset.manualRequest;
    paymentDialog.querySelector('#payment-request').textContent=button.dataset.summary;
    paymentDialog.querySelector('#submitted-reference').textContent='Viewer’s submitted reference '+button.dataset.reference;
    paymentStatus.textContent='';
    paymentStatus.hidden=true;
    return paymentDialog.showModal();
  }
  let target,payload;
  if(button.dataset.suspendAccount){
    const suspended=button.dataset.suspended==='true';
    if(!confirm(suspended?'Suspend this account and sign out its sessions?':'Restore sign-in for this account?'))return;
    target='account-suspension';
    payload={id:Number(button.dataset.suspendAccount),suspended};
  }else if(button.dataset.accountReview||button.dataset.reviewAccount){
    target=button.dataset.accountReview?'account-review':'agreement-review';
    payload={id:Number(button.dataset.accountReview||button.dataset.reviewAccount),approved:button.dataset.approved==='true'};
  }else if(button.dataset.editAccount){
    const name=prompt('Update display name',button.dataset.name);
    if(!name?.trim())return;
    target='account-name';
    payload={id:Number(button.dataset.editAccount),name};
  }else if(button.dataset.verifyPayment){
    target='verify-payment';
    payload={id:button.dataset.verifyPayment};
  }else if(button.dataset.membership){
    const paused=button.dataset.pause==='true';
    if(!confirm(paused?'Pause this membership?':'Resume this membership?'))return;
    target='membership';
    payload={id:button.dataset.membership,paused};
  }else if(account){
    if(!confirm('Sign this viewer out of every active session?'))return;
    target='sessions';
    payload={id:Number(account)};
  }else if(source){
    if(enabled==='false'&&!confirm('Pause '+sources[source]+' for new playback requests?'))return;
    target='playback';
    payload={source,enabled:enabled==='true'};
  }else if(item){
    target='inbox';
    payload={queue:view,id:Number(item),resolved:resolved==='true'};
  }else return;
  button.disabled=true;
  status.textContent='Saving…';
  try{
    await api(target,payload);
    status.textContent=target==='account-review'?(payload.approved?'Account approved.':'Account review reopened.'):'Changes saved.';
    await load();
  }catch(error){status.textContent=error.message;}
  finally{button.disabled=false;}
});
view=activeView();
void load();
