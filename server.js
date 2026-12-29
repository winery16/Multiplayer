const http=require('http'),fs=require('fs'),path=require('path'),{WebSocketServer}=require('ws');
const server=http.createServer((req,res)=>{const u=req.url.split('?')[0];if(u!=='/'&&u!=='/index.html'){res.writeHead(404);return res.end('not found')}
res.writeHead(200,{'content-type':'text/html; charset=utf-8'});fs.createReadStream(path.join(__dirname,'index.html')).pipe(res)});
const wss=new WebSocketServer({server,maxPayload:1024});let nextId=1,nextFoe=1;
const num=(v,min,max)=>Number.isFinite(v)?Math.max(min,Math.min(max,v)):0,text=(v,n)=>String(v??'').replace(/[\u0000-\u001f]/g,'').slice(0,n);
const P=i=>({x:400+i%5*84,y:560+Math.floor(i/5)*84}),dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

// ---- โลกของแต่ละห้อง: เซิร์ฟเวอร์เป็นผู้คำนวณทั้งหมด ----
const rooms=new Map(),FILE=process.env.DATA_FILE||path.join(__dirname,'farm-data.json'),CROP=['แครอท','ฟักทอง','สตรอว์เบอร์รี','มะเขือเทศ','ข้าวโพด','เดซี่','ทิวลิป','กุหลาบ','มันฝรั่ง','กะหล่ำดอก','บลูเบอร์รี','แตงโม','ทานตะวัน','มะเขือม่วง','แครนเบอร์รี','องุ่น','หัวไชเท้าหิมะ'],GROW=[20,40,35,35,50,25,40,60,30,55,45,70,45,40,45,50,40],REGROW=[0,0,1,1,0,0,0,0,0,0,1,0,0,1,1,1,0];let dirty=false;
// โหลดฟาร์มที่เคยบันทึกไว้
try{JSON.parse(fs.readFileSync(FILE,'utf8')).forEach(([code,d])=>rooms.set(code,{t:d.t,day:d.day,plots:d.plots,spawn:3,foes:[],players:new Set(),empty:0}))}catch(e){if(e.code!=='ENOENT')console.error('load failed',e.message)}
function persist(){try{fs.writeFileSync(FILE+'.tmp',JSON.stringify([...rooms].map(([c,r])=>[c,{t:r.t,day:r.day,plots:r.plots}])));fs.renameSync(FILE+'.tmp',FILE);dirty=false}catch(e){console.error('save failed',e.message)}}
// ส่งฟาร์มให้ทุกคนในห้องทันทีที่เปลี่ยน
function changed(r,log){dirty=true;all(r,{t:'farm',plots:r.plots,log})}
function getRoom(code){let r=rooms.get(code);if(!r)rooms.set(code,r={t:.15,day:1,spawn:3,foes:[],plots:Array.from({length:20},()=>({s:0,k:0,g:0,w:0,by:''})),players:new Set(),empty:0});return r}
const send=(ws,msg)=>{if(ws.readyState===1)ws.send(JSON.stringify(msg))};
const all=(r,msg)=>r.players.forEach(ws=>send(ws,msg));

function step(r,dt){r.t+=dt/1440;if(r.t>=1){r.t=0;r.day++}const night=r.t>.6;
r.plots.forEach(p=>{if(p.s===2&&p.w&&p.g<1)p.g=Math.min(1,p.g+dt/(GROW[p.k]||30)*(p.f===1?1.5:1))});
if(!night){r.foes=[];return}
if((r.spawn-=dt)<0&&r.foes.length<2){r.spawn=20;const g=Math.random()*5|0;r.foes.push({id:nextFoe++,x:Math.random()<.5?60:1140,y:300+Math.random()*700,g,hp:[3,3,6,2,10][g]})}
r.foes.forEach(f=>{const goal=[...r.players].map(ws=>ws.data).filter(p=>p&&p.area==='farm').sort((a,b)=>dist(a,f)-dist(b,f))[0],d=goal?dist(f,goal):0;if(d>20){f.x+=(goal.x-f.x)/d*[35,35,28,60,18][f.g]*dt;f.y+=(goal.y-f.y)/d*[35,35,28,60,18][f.g]*dt}
if((f.g===0||f.g===2)&&![...r.players].some(ws=>ws.data?.scare))r.plots.forEach((p,i)=>{if(p.s===2&&dist(P(i),f)<35){const owner=p.by;p.s=1;p.w=0;p.g=0;p.by='';changed(r,`สไลม์กินพืชของ ${owner} ช่อง ${i+1}`);all(r,{t:'ate'})}})})}

// ---- คำสั่งจากผู้เล่น: ตรวจระยะและความถี่ก่อนทุกครั้ง ----
function farmAct(ws,r,m){const me=ws.data,i=m.i;if(!Number.isInteger(i)||i<0||i>19||me.area!=='farm'||dist(me,P(i))>110)return;const p=r.plots[i];
let log='';if(p.s===0){p.s=1;log=`${me.name} พรวนดินช่อง ${i+1}`}else if(p.s===1){if(!m.pay)return;p.s=2;p.k=Number.isInteger(m.k)&&m.k>=0&&m.k<CROP.length?m.k:0;p.g=0;p.f=m.f===1||m.f===2?m.f:0;p.w=m.spr?1:0;p.spr=!!m.spr;p.by=me.name;log=`${me.name} ปลูก${CROP[p.k]}ช่อง ${i+1}`;send(ws,{t:'got',what:'plant',k:p.k,f:p.f})}
else if(p.g>=1){send(ws,{t:'got',what:'harvest',k:p.k,n:p.f===2?2:1});log=`${me.name} เก็บ${CROP[p.k]}ของ ${p.by} ช่อง ${i+1}`;if(REGROW[p.k]){p.g=.5;p.w=p.spr?1:0}else{p.s=1;p.w=0;p.g=0;p.f=0;p.by=''}}else if(!p.w){p.w=1;if(m.wide)r.plots.forEach((q,j)=>{if(q.s===2&&(j/5|0)===(i/5|0))q.w=1});log=`${me.name} รดน้ำช่อง ${i+1}`}else return;changed(r,log)}
function hit(ws,r,m){const f=r.foes.find(f=>f.id===m.id),me=ws.data;if(!f||me.area!=='farm'||dist(me,f)>170)return;
f.hp-=num(m.atk,1,10)|0;const d=dist(f,me)||1;f.x+=(f.x-me.x)/d*30;f.y+=(f.y-me.y)/d*30;
if(f.hp<=0){r.foes=r.foes.filter(x=>x!==f);send(ws,{t:'got',what:'kill',g:f.g})}}

wss.on('connection',(ws,req)=>{if(wss.clients.size>60)return ws.close(1013,'full');
const code=(new URL(req.url,'http://x').searchParams.get('room')||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8)||'PUBLIC';
if(!rooms.has(code)&&rooms.size>=200)return ws.close(1013,'full');
const r=getRoom(code),id=nextId++;r.players.add(ws);ws.alive=true;let count=0,lastChat=0,lastAct=0,lastHit=0;
const reset=setInterval(()=>count=0,1000);ws.on('pong',()=>ws.alive=true);
ws.on('message',raw=>{if(++count>40)return;let m;try{m=JSON.parse(raw)}catch{return}if(!m)return;const now=Date.now();
if(m.t==='pos')ws.data={id,name:text(m.name,12)||'ผู้เล่น'+id,x:num(m.x,0,1200),y:num(m.y,0,41000),z:num(m.z,0,200),a:num(m.a,-10000,10000),walk:!!m.walk,scare:!!m.scare,area:['farm','road','house','village','cave'].includes(m.area)?m.area:'farm'};
if(!ws.data)return;if(ws.data.area!=='house')ws.sleep=false;
if(m.t==='chat'&&now-lastChat>800){lastChat=now;const msg=text(m.msg,80);if(msg)all(r,{t:'chat',name:ws.data.name,msg})}
if(m.t==='act'&&now-lastAct>250){lastAct=now;farmAct(ws,r,m)}
if(m.t==='sleep'&&!ws.sleep&&ws.data.area==='house'){ws.sleep=true;const p=[...r.players];all(r,{t:'chat',name:ws.data.name,msg:`พร้อมนอนแล้ว (${p.filter(w=>w.sleep).length}/${p.length})`})}
if(m.t==='hit'&&now-lastHit>280){lastHit=now;hit(ws,r,m)}});
ws.on('error',()=>{});ws.on('close',()=>{clearInterval(reset);r.players.delete(ws)});send(ws,{t:'hi',id});send(ws,{t:'farm',plots:r.plots})});

setInterval(()=>rooms.forEach((r,code)=>{if(!r.players.size)return;step(r,.1);
if([...r.players].every(ws=>ws.sleep&&ws.data?.area==='house')){r.t=0;r.day++;r.foes=[];r.players.forEach(ws=>ws.sleep=false);r.plots.forEach(p=>{if(p.s===2&&p.w)p.g=1});changed(r,'ทุกคนหลับแล้ว เช้าวันใหม่ ☀️');all(r,{t:'morning'})}
all(r,{t:'state',list:[...r.players].map(ws=>ws.data).filter(Boolean),w:{t:r.t,day:r.day,plots:r.plots,foes:r.foes}})}),100);
setInterval(()=>wss.clients.forEach(c=>{if(!c.alive)return c.terminate();c.alive=false;c.ping()}),30000);
setInterval(()=>{if(dirty||[...rooms.values()].some(r=>r.players.size))persist()},5000);
process.on('SIGTERM',()=>{persist();process.exit(0)});
server.listen(process.env.PORT||3000,'0.0.0.0',()=>console.log('ready'));
