import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import worker from './worker.mjs';

// Run the Worker's actual SQL in an isolated SQLite database (Node 22.13+).
const sqlite=new DatabaseSync(':memory:');
const FOOD={
  prepare(sql){
    let args=[];
    return {
      bind(...values){args=values;return this},
      async run(){return sqlite.prepare(sql).run(...args)},
      async first(){return sqlite.prepare(sql).get(...args)||null},
      async all(){return {results:sqlite.prepare(sql).all(...args)}}
    };
  },
  async batch(statements){for(const stmt of statements)await stmt.run()}
};
const env={FOOD,APP_TOKEN:'a'.repeat(64),STEPS_TOKEN:'b'.repeat(64),APP_ORIGIN:'https://test.example'};
const url='https://unit-test.workers.dev';
const date='2026-12-16';
const app=env.APP_TOKEN;
async function api(path,token,body,status=200){
  const req=new Request(url+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
  const result=await worker.fetch(req,env);
  const data=await result.json();
  assert.equal(result.status,status,path+' '+JSON.stringify(data.error));return data;
}
const {token}=await api('/food/access',app,{action:'rotate'});
assert.match(token,/^meal_[a-f0-9]{64}$/);
assert.notEqual(sqlite.prepare('SELECT hash FROM food_access').get().hash,token);
await api('/food/access',token,{action:'rotate'},401);
await api('/steps',token,null,401);
await api('/food/sync',token,null,401);
await api('/meals',env.STEPS_TOKEN,{date},401);
await api('/mealS',token,null,404);
await api('/meals?date=2026-02-31',token,null,400);
const food={id:'toast-1',date,name:'Jajka na grzance',time:'09:45',kcal:425,p:26,c:25,f:20};
await api('/meals',token,{...food,kcal:-1},400);
await api('/meals',token,{...food,id:'bad id'},400);
await api('/meals',token,{...food,time:'24:00'},400);
const readDay=()=>api('/meals?date='+date,token);
const created=await api('/meals',token,food);
assert.ok(created.saved);
assert.ok((await api('/meals',token,food)).duplicate);
await api('/meals',token,{...food,kcal:500},409);
await api('/meals',token,{date,id:food.id,action:'edit',kcal:333,rev:0},409);
await api('/meals',token,{date,id:food.id,action:'edit',kcal:430,rev:created.rev});
const product={id:'skyr',name:'Skyr',product:true,kcal:60,p:10,c:4,f:0};
await api('/library',token,product);
await api('/library',token,{id:'soup',name:'Soup',yield:4,ingredients:[{name:'Peas',grams:200,kcal:80}]});
await api('/meals',token,{id:'s1',date,libraryId:'skyr',amount:150});
await api('/meals',token,{id:'s2',date,libraryId:'soup',amount:2});
let day=await readDay();
assert.equal(day.totals.kcal,600);assert.equal(day.totals.p,41);assert.ok(day.incomplete.includes('f'));
await api('/meals',token,{action:'delete',date,id:'s2',rev:day.rev});
await api('/meals',token,{id:'s2',date,libraryId:'soup',amount:2},409);
assert.equal((await readDay()).totals.kcal,520);
const library=await api('/library',token);
await api('/library',token,{action:'edit',rev:library.rev,id:'skyr',kcal:100});
assert.equal((await readDay()).totals.kcal,520);
console.log('PASS: permissions, validation, retries, conflicts, deletion, product grams and recipe portions.');

const source=readFileSync('index.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const elements=new Map(),storage=new Map();
const el=id=>{
  if(!elements.has(id))elements.set(id,{classList:{add(){},remove(){},toggle(){}},innerHTML:'',value:''});
  return elements.get(id);
};
let offline=false,requests=0;
const ctx=vm.createContext({
  console,crypto,URL,Date,AbortController,confirm:()=>true,navigator:{},setTimeout:()=>0,clearTimeout(){},
  localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  document:{getElementById:el,addEventListener(){}},
  fetch:async(path,options)=>{
    if(offline)throw Error('offline');
    ++requests;
    assert.doesNotMatch(options.body||'',/privateNote|workout|weight|steps|APP_TOKEN/);
    return worker.fetch(new Request(path,{...options,headers:{...options.headers,Origin:env.APP_ORIGIN}}),env);
  }
});
const run=code=>vm.runInContext(code,ctx);
run(source);ctx.config={url,token:app};
run("localStorage.setItem(KS,JSON.stringify(config));cur='2026-12-16';db={[cur]:{kcal:'100',p:'5',steps:'24',weight:'80',notes:'privateNote',workout:{exercises:[]},meals:[{name:'Legacy',yield:1,amount:1,kcal:50,p:0,c:5,f:1}]}};goals={kcal:2200,p:120}");
await run('syncFood()');assert.equal(requests,0);
await run("cloudAction('food-enable',{})");
assert.match(run('foodStatus'),/synced/);
assert.equal(run('db[cur].meals.length'),3);
assert.equal(run('dailyNutrition(db[cur]).kcal'),670);
assert.equal(run('db[cur].weight'),'80');
assert.equal((await readDay()).remaining.kcal,1530);
assert.equal((await readDay()).totals.p,46);
assert.match(run('foodSummary(db[cur])'),/1530 left/);
assert.match(run('foodLog(db[cur])'),/Muse/);
assert.match(run('recipeList()'),/Per 100 g/);
assert.equal(run('recipes.length'),2);
const rev=(await readDay()).rev;
await run('syncFood();');await run('syncFood()');
assert.equal((await readDay()).rev,rev);
offline=true;
run("logMeal({name:'Local',yield:1,kcal:110},1)");
await run("syncFood()");assert.match(run('foodStatus'),/pending/);
await api('/meals',token,{...food,id:'other',kcal:200});
offline=false;await run("syncFood()");
assert.equal((await readDay()).totals.kcal,980);
assert.equal(run('db[cur].meals.length'),5);
run("commitMeals(db[cur].meals.filter(m=>m.id!=='other'))");await run('syncFood()');
assert.equal((await readDay()).totals.kcal,780);
day=await readDay();
await api('/meals',token,{date,action:'delete',id:'toast-1',rev:day.rev});
await run('syncFood()');assert.equal(run('dailyNutrition(db[cur]).kcal'),350);
assert.ok(!run('backupJson()').includes(app));
assert.equal(run('JSON.parse(backupJson()).goals.kcal'),2200);
assert.equal(run("db[cur].notes"),'privateNote');
await run("cloudAction('food-pause',{})");assert.equal(run('cloudOn()'),false);
const replacement=await api('/food/access',app,{action:'rotate'});
await api('/library',token,null,401);
await api('/library',replacement.token);
await api('/food/access',app,{action:'revoke'});
await api('/library',replacement.token,null,401);
console.log('PASS: opt-in, private fields stay local, initial merge, daily balance, offline edits, deletes, revocation.');
sqlite.close();
