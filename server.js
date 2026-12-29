const http=require('http'),fs=require('fs'),path=require('path'),{WebSocketServer}=require('ws');
const server=http.createServer((req,res)=>{if(req.url.split('?')[0]!=='/'&&req.url!=='/index.html'){res.writeHead(404);return res.end('not found')}
res.writeHead(200,{'content-type':'text/html; charset=utf-8'});fs.createReadStream(path.join(__dirname,'index.html')).pipe(res)});
const wss=new WebSocketServer({server,maxPayload:1024}),players=new Map();let nextId=1;
const num=(v,min,max)=>Number.isFinite(v)?Math.max(min,Math.min(max,v)):0,text=(v,n)=>String(v??'').replace(/[\u0000-\u001f]/g,'').slice(0,n);
const send=(room,msg)=>{const s=JSON.stringify(msg);wss.clients.forEach(c=>{if(c.readyState===1&&c.room===room)c.send(s)})};
wss.on('connection',(ws,req)=>{ws.room=(new URL(req.url,'http://x').searchParams.get('room')||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8)||'PUBLIC';if(players.size>=30)return ws.close(1013,'full');const id=nextId++;let lastChat=0,count=0;ws.alive=true;
const reset=setInterval(()=>count=0,1000);ws.on('pong',()=>ws.alive=true);
ws.on('message',raw=>{if(++count>30)return;let m;try{m=JSON.parse(raw)}catch{return}if(!m)return;
if(m.t==='pos')players.set(id,{room:ws.room,id,name:text(m.name,12)||'ผู้เล่น'+id,x:num(m.x,0,1200),y:num(m.y,0,31000),z:num(m.z,0,200),a:num(m.a,-10000,10000),walk:!!m.walk,area:['farm','road','house'].includes(m.area)?m.area:'farm'});
if(m.t==='chat'&&Date.now()-lastChat>800){lastChat=Date.now();const msg=text(m.msg,80);if(msg)send(ws.room,{t:'chat',name:players.get(id)?.name||'ผู้เล่น'+id,msg})}});
ws.on('error',()=>{});ws.on('close',()=>{clearInterval(reset);players.delete(id)});ws.send(JSON.stringify({t:'hi',id}))});
setInterval(()=>new Set([...wss.clients].map(c=>c.room)).forEach(room=>send(room,{t:'state',list:[...players.values()].filter(p=>p.room===room)})),100);
setInterval(()=>wss.clients.forEach(c=>{if(!c.alive)return c.terminate();c.alive=false;c.ping()}),30000);
server.listen(process.env.PORT||3000,'0.0.0.0',()=>console.log('ready'));
