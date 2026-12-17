import { foodApi } from './food-api.mjs';
// Optional, single-user Cloudflare Worker. Both tokens must be independent secrets.
import { estimate,lookupProduct } from './estimate.mjs';
function validDay(s){
  if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
  const t=Date.parse(s+'T00:00:00Z');
  return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===s&&
    t<=Date.now()+86400000&&t>Date.now()-32*86400000;
}
export default {
  async fetch(req,env){
    const headers={'Cache-Control':'no-store','Content-Type':'application/json','Vary':'Origin'};
    const reply=(status,data={})=>new Response(status===204?null:JSON.stringify(data),{status,headers});
    const origin=req.headers.get('Origin');
    if(origin){
      if(origin!==env.APP_ORIGIN)return reply(403);
      headers['Access-Control-Allow-Origin']=origin;
      headers['Access-Control-Allow-Headers']='Authorization, Content-Type';
      headers['Access-Control-Allow-Methods']='GET, POST, OPTIONS';
    }
    const route=new URL(req.url).pathname;
    if(req.method==='OPTIONS')return reply(204);
    if(['/meals','/library','/food/sync','/food/access'].includes(route))return foodApi(req,env,reply);
    const write=route==='/steps'&&req.method==='POST';
    if(!(write||route==='/steps'&&req.method==='GET'||(route==='/estimate'||route==='/product')&&req.method==='POST'))return reply(404);
    if(![env.APP_TOKEN,env.STEPS_TOKEN].every(t=>typeof t==='string'&&/^[a-f0-9]{64}$/.test(t))||env.APP_TOKEN===env.STEPS_TOKEN)return reply(503);
    if(req.headers.get('Authorization')!=='Bearer '+(write?env.STEPS_TOKEN:env.APP_TOKEN))return reply(401);
    try{
      if(req.method==='GET'){
        const {keys}=await env.STEPS.list({prefix:'day:'});
        return reply(200,keys.filter(k=>validDay(k.name.slice(4))).map(k=>({date:k.name.slice(4),steps:k.metadata.steps})));
      }
      if(req.headers.get('Content-Type')?.split(';')[0]!=='application/json')return reply(415);
      const text=await req.text();
      if(text.length>(route==='/estimate'?950000:2048))return reply(413);
      let body;try{body=JSON.parse(text)}catch{return reply(400)}
      if(write){
        const date=body?.date,steps=body?.steps;
        if(!validDay(date)||!['number','string'].includes(typeof steps)||!/^\d+$/.test(String(steps))||!Number.isSafeInteger(Number(steps)))return reply(400);
        await env.STEPS.put('day:'+date,'',{metadata:{steps:Number(steps)},expirationTtl:31*86400});
        return reply(200,{saved:true});
      }
      if(route==='/product'){
        const code=body?.code;
        if(typeof code!=='string'||!/^(?:\d{8}|\d{12,14})$/.test(code))return reply(400);
        const product=await lookupProduct(code);
        return product?reply(200,product):reply(404);
      }
      const image=body?.image,description=body?.description??'';
      if(image!==undefined&&(typeof image!=='string'||image.length>940000||!image.startsWith('data:image/jpeg;base64,/9j/')||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(image.slice(23))))return reply(400);
      if(typeof description!=='string'||(!description.trim()&&!image)||description.length>180)return reply(400);
      const values=await estimate(env.AI,description.trim(),image);
      return values?reply(200,values):reply(422);
    }catch{return reply(502)}
  }
};
