// One personal food diary. Only the phone can read the change feed or manage access.
const keys=['kcal','p','c','f'];
const idOK=id=>typeof id==='string' && /^[a-zA-Z0-9_-]{1,96}$/.test(id);
const validDate=d=>typeof d==='string' && /^20\d\d-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d;
const round=n=>Math.round(n*10)/10;
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const digest=async token=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));
function requireInput(ok,msg='invalid_input'){
  if(!ok)throw Object.assign(new Error(msg),{input:true});
}
function name(s){
  requireInput(typeof s==='string' && s.trim() && s.trim().length<=180,'invalid_name');
  return s.trim();
}
function number(n,min=0){
  requireInput(typeof n==='number' && Number.isFinite(n) && n>=min && n<=1000000,'invalid_number');
  return n;
}
function values(v){
  const out={};
  for(const k of keys)if(v[k]!=null)out[k]=number(v[k]);
  return out;
}
function sanitize(v,library){
  requireInput(idOK(v?.id),'invalid_id');
  const item={id:v.id,name:name(v.name),yield:number(v.yield??1,0.001),...values(v)};
  if(library){
    item.product=v.product===true;
    if(item.product)item.yield=100;
    const all=v.ingredients??[];
    requireInput(Array.isArray(all)&&all.length<=100&&(!item.product||!all.length),'invalid_ingredients');
    item.ingredients=all.map(x=>{
      requireInput(x?.kcal!=null,'missing_kcal');
      return {name:name(x.name),grams:number(x.grams,0.001),...values(x)};
    });
    if(all.length)for(const k of keys){
      if(all.every(x=>x[k]!=null))item[k]=number(all.reduce((s,x)=>s+x.grams*x[k]/100,0));
      else delete item[k];
    }
  }else{
    item.amount=number(v.amount??1,0.001);
    item.estimated=v.estimated===true;
    if(v.time!=null && v.time!==''){
      requireInput(typeof v.time==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v.time),'invalid_time');
      item.time=v.time;
    }
  }
  if(v.source==='muse')item.source='muse';
  requireInput(item.kcal!=null,'missing_kcal');
  return item;
}

const initialized=new WeakSet();
async function prepare(db){
  if(initialized.has(db))return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS food_docs (rev INTEGER PRIMARY KEY AUTOINCREMENT, bucket TEXT UNIQUE NOT NULL, body TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS food_access (id INTEGER PRIMARY KEY CHECK(id=1), hash TEXT NOT NULL)')
  ]);
  initialized.add(db);
}
const unpack=row=>row?{bucket:row.bucket,rev:row.rev,...JSON.parse(row.body)}:null;
async function read(db,bucket){
  const row=await db.prepare('SELECT * FROM food_docs WHERE bucket=?').bind(bucket).first();
  return unpack(row)||{bucket,rev:0,items:[],values:{},removed:[]};
}
// Compare and replace one day (or the library) in a single SQLite statement.
// A new revision also orders the change feed. Tombstones block replay of deleted IDs.
async function save(db,old,items,totals){
  const ids=new Set(items.map(x=>x.id));
  requireInput(ids.size===items.length,'duplicate_id');
  if(old.removed.some(id=>ids.has(id)))return null;
  const removed=old.removed.concat(old.items.filter(x=>!ids.has(x.id)).map(x=>x.id));
  const body=JSON.stringify({items,values:totals,removed});
  requireInput(body.length<=400000,'document_too_large');
  const row=await db.prepare(
    'INSERT OR REPLACE INTO food_docs(bucket,body) SELECT ?,? WHERE COALESCE((SELECT rev FROM food_docs WHERE bucket=?),0)=? RETURNING rev'
  ).bind(old.bucket,body,old.bucket,old.rev).first();
  return row?{bucket:old.bucket,rev:row.rev,items,values:totals}:null;
}
function summary(doc,goals){
  const totals={},remaining={},incomplete=[];
  for(const k of keys){
    if(doc.items.some(x=>x[k]==null))incomplete.push(k);
    totals[k]=round(doc.items.reduce((s,x)=>s+(x[k]??0)*x.amount/x.yield,doc.values[k]??0));
    if(goals[k]>0&&!incomplete.includes(k))remaining[k]=round(goals[k]-totals[k]);
  }
  return {date:doc.bucket,rev:doc.rev,meals:doc.items,manual:doc.values,totals,goals,remaining,incomplete};
}
async function requestBody(req){
  requireInput(req.headers.get('Content-Type')?.split(';')[0].trim()==='application/json','expected_json');
  const raw=await req.text();
  requireInput(raw.length<=400000,'request_too_large');
  let v;try{v=JSON.parse(raw)}catch{requireInput(false,'invalid_json')}
  requireInput(v && typeof v==='object' && !Array.isArray(v));
  return v;
}
async function handle(req,env,reply){
  const url=new URL(req.url),path=url.pathname,post=req.method==='POST',db=env.FOOD;
  const auth=req.headers.get('Authorization')||'';
  if(!env.APP_TOKEN||!/^[a-f0-9]{64}$/.test(env.APP_TOKEN)||env.APP_TOKEN===env.STEPS_TOKEN)return reply(503);
  const app=auth==='Bearer '+env.APP_TOKEN;
  if(!app && (path.startsWith('/food/')||!/^Bearer meal_[a-f0-9]{64}$/.test(auth)))return reply(401);
  if(!db)return reply(503,{error:'missing_database'});
  await prepare(db);
  if(!app){
    const access=await db.prepare('SELECT hash FROM food_access WHERE id=1').first();
    if(!access||access.hash!==await digest(auth.slice(7)))return reply(401);
  }
  if(!post&&req.method!=='GET')return reply(405);
  const b=post?await requestBody(req):{};
  if(path==='/food/access'){
    if(!post)return reply(200,{enabled:!!await db.prepare('SELECT id FROM food_access WHERE id=1').first()});
    if(b.action==='revoke'){
      await db.prepare('DELETE FROM food_access WHERE id=1').run();
      return reply(200,{enabled:false});
    }
    requireInput(b.action==='rotate');
    const token='meal_'+hex(crypto.getRandomValues(new Uint8Array(32)));
    await db.prepare('INSERT OR REPLACE INTO food_access(id,hash) VALUES(1,?)').bind(await digest(token)).run();
    return reply(200,{token});
  }
  if(path==='/food/sync'){
    if(!post){
      const after=Number(url.searchParams.get('after')||0);
      requireInput(Number.isSafeInteger(after)&&after>=0);
      const {results}=await db.prepare('SELECT * FROM food_docs WHERE rev>? ORDER BY rev LIMIT 25').bind(after).all();
      return reply(200,{docs:results.map(unpack),more:results.length===25});
    }
    const library=b.bucket==='library';
    requireInput((library||validDate(b.bucket))&&Array.isArray(b.items)&&b.items.length<=(library?1500:300)&&b.values&&typeof b.values==='object');
    const old=await read(db,b.bucket);
    if(b.rev!==old.rev)return reply(409,{error:'stale_revision'});
    const doc=await save(db,old,b.items.map(v=>sanitize(v,library)),values(b.values));
    return doc?reply(200,doc):reply(409,{error:'refresh_required'});
  }
  const library=path==='/library';
  const bucket=library?'library':post?b.date:url.searchParams.get('date');
  requireInput(library||validDate(bucket),'date_must_be_YYYY_MM_DD');
  const old=await read(db,bucket);
  if(!post){
    if(library)return reply(200,{rev:old.rev,items:old.items,goals:old.values});
    return reply(200,summary(old,(await read(db,'library')).values));
  }
  const {id,action='add'}=b;
  requireInput(idOK(id)&&['add','edit','delete'].includes(action),'invalid_action_or_id');
  const items=old.items.slice(),index=items.findIndex(i=>i.id===id);
  if(action!=='add'){
    if(action==='delete'&&old.removed.includes(id))return reply(200,{saved:true,id,deleted:true,rev:old.rev});
    if(index<0)return reply(404,{error:'not_found'});
    if(b.rev!==old.rev)return reply(409,{error:'read_current_rev_first'});
  }
  if(action==='delete')items.splice(index,1);
  else{
    let raw={...(action==='edit'?items[index]:{}),...b,source:'muse'};
    if(!library&&b.libraryId!=null){
      const entry=(await read(db,'library')).items.find(x=>x.id===b.libraryId);
      requireInput(entry,'unknown_library_item');
      requireInput(b.amount!=null,'amount_required');
      raw={...entry,id,source:'muse',amount:b.amount,time:b.time,estimated:false};
    }else if(!library&&action==='add'&&b.estimated==null)raw.estimated=true;
    const item=sanitize(raw,library);
    if(action==='edit')items[index]=item;
    else{
      if(index>=0){
        if(JSON.stringify(items[index])!==JSON.stringify(item))return reply(409,{error:'id_in_use'});
        return reply(200,{saved:true,id,rev:old.rev,duplicate:true});
      }
      if(old.removed.includes(id))return reply(409,{error:'id_already_deleted'});
      requireInput(items.length<(library?1500:300),'too_many_items');
      items.push(item);
    }
  }
  const doc=await save(db,old,items,old.values);
  return doc?reply(200,{saved:true,id,rev:doc.rev,deleted:action==='delete'}):reply(409,{error:'retry_after_read'});
}
export async function foodApi(req,env,reply){
  try{return await handle(req,env,reply)}
  catch(e){return e.input?reply(400,{error:e.message}):reply(503,{error:'food_unavailable'})}
}
