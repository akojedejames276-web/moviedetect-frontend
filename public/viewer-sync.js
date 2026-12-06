export function readPreference(key,fallback){
  try{return JSON.parse(localStorage.getItem('md-'+key))??fallback;}
  catch{return fallback;}
}
export function writePreference(key,value){
  try{localStorage.setItem('md-'+key,JSON.stringify(value));}
  catch{}
}
const syncing=new Set();
export function queueProgress(userId,item){
  const key='progress-outbox-'+userId;
  const queue=readPreference(key,{});
  queue[item.titleId]=item;
  writePreference(key,queue);
}
export function pendingProgress(userId){
  return Object.values(readPreference('progress-outbox-'+userId,{}));
}
export async function syncProgress(userId){
  if(!userId||syncing.has(userId)||!navigator.onLine)return;
  const key='progress-outbox-'+userId;
  syncing.add(userId);
  try {
    for(let attempt=0;attempt<4;attempt++){
      const items=pendingProgress(userId);
      if(!items.length)break;
      for(const item of items){
        const response=await fetch('/api/viewer/progress',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({...item,viewerId:userId}),keepalive:true
        });
        if(!response.ok)return;
        const queue=readPreference(key,{});
        if(queue[item.titleId]?.updated===item.updated){delete queue[item.titleId];writePreference(key,queue);}
      }
    }
  }catch{}
  finally{syncing.delete(userId);}
}
