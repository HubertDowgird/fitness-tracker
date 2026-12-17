import assert from 'node:assert/strict';
import worker from './worker.mjs';
import {breakdown} from './estimate.mjs';

const item={name:'Naleśnik',kcal:190,p:7,c:23,f:8,grams:180,assumed:false};
const data={food:true,title:'Naleśniki',assumption:'2 pancakes',ingredients:[item]};
assert.equal(breakdown(data).kcal,342);
assert.equal(breakdown(data,'Naleśnik 0,25 kg').kcal,475);
assert.equal(breakdown(data,'80 g naleśnik').kcal,152);
assert.equal(breakdown(data,'2 x 80 g naleśnik').kcal,342);
assert.equal(breakdown({...data,ingredients:[item,{...item,name:'Dżem'}]},'Naleśnik 140 g, 25,5 g Dżem').kcal,314.5);
assert.equal(breakdown({...data,food:false}),null);
for(const values of [{grams:0},{grams:Infinity},{kcal:-2},{kcal:1200},{p:99},{f:null},{assumed:'false'}])
  assert.equal(breakdown({...data,ingredients:[{...item,...values}]}),null);
assert.equal(breakdown({...data,ingredients:Array(13).fill(item)}),null);
const calls=[];
const env={APP_TOKEN:'a'.repeat(64),STEPS_TOKEN:'b'.repeat(64),AI:{
  async run(model,input){
    calls.push({model,input});
    if(model.includes('scout'))return {response:'Two pancakes without filling'};
    return {response:JSON.stringify(data)};
  }
}};
async function post(route,body,token=env.APP_TOKEN){
  return worker.fetch(new Request('https://fitness.test/'+route,{method:'POST',
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify(body)}),env);
}
const image='data:image/jpeg;base64,/9j/2Q==';
for(const route of ['product','estimate']){
  assert.equal((await post(route,{image},env.STEPS_TOKEN)).status,401);
  assert.equal((await post(route,{image},'meal_no_access')).status,401);
}
for(const bad of [{},{image:'https://example.org/image.jpg'},{image:'data:image/svg+xml;base64,QQ=='},{image:12},{description:'x'.repeat(181)}])
  assert.equal((await post('estimate',bad)).status,400);
assert.equal((await post('estimate',{image:'a'.repeat(950001)})).status,413);
assert.equal(calls.length,0);
const meal=await (await post('estimate',{image,description:'180 g'})).json();
assert.equal(meal.kcal,342);
assert.equal(meal.ingredients[0].grams,180);
assert.ok(!JSON.stringify(meal).includes('base64'));
assert.equal(calls.length,2);
assert.match(calls[0].model,/llama-4-scout/);
assert.equal(calls[0].input.messages[1].content[1].image_url.url,image);
assert.match(calls[1].model,/llama-3.3/);
assert.doesNotMatch(JSON.stringify(calls[1]),/base64/);
assert.match(calls[1].input.messages[1].content,/180 g/);
assert.match(calls[1].input.messages[1].content,/Two pancakes/);
env.AI.run=async()=>({response:'NO_FOOD'});
assert.equal((await post('estimate',{image})).status,422);
env.AI.run=async()=>({response:'invalid JSON'});
assert.equal((await post('estimate',{description:'pizza'})).status,502);
assert.equal((await post('product',{code:'123&name=xyz'})).status,400);
const original=globalThis.fetch;
try{
  globalThis.fetch=async (url,options)=>{
    assert.match(url,/^https:\/\/world.openfoodfacts.org\/api\/v2\/product\/12345678\.json\?/);
    assert.ok(!JSON.stringify(options).includes(env.APP_TOKEN));
    assert.ok(options.headers['User-Agent']);
    return Response.json({product:{product_name_pl:'Chleb',nutriments:{'energy-kcal_100g':240,proteins_100g:6,fat_100g:0}}});
  };
  const lookup=await post('product',{code:'12345678'});
  assert.deepEqual(await lookup.json(),{name:'Chleb',code:'12345678',kcal:240,p:6,f:0});
  globalThis.fetch=async()=>Response.json({status:0},{status:404});
  assert.equal((await post('product',{code:'12345678'})).status,404);
}finally{globalThis.fetch=original}
console.log('PASS: ingredient validation, photo isolation and two-stage estimates, barcode lookups, permissions and malformed responses (mock services).');
