import express from 'express'
import {createServer} from 'node:http'
import {Server} from 'socket.io'
import {randomInt} from 'node:crypto'
import {MongoClient} from 'mongodb'
import {networkInterfaces} from 'node:os'
import {maps,worlds,begin,use,dist} from './world.js'
const app=express(),server=createServer(app),io=new Server(server,{maxHttpBufferSize:32768,cors:{origin:'https://null-floor-backrooms.netlify.app'}})
const rooms=new Map(),alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const palette=['#ffd351','#7ee5cc','#ff8e70','#bba0ff','#88caff','#ff9fcc']
let runs,dbStatus='disabled'
if(process.env.MONGODB_URI){
  dbStatus='connecting'
  const client=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:7000})
  client.connect().then(async()=>{
    const collection=client.db('null_floor').collection('runs')
    await collection.findOne({},{projection:{_id:1}})
    runs=collection;dbStatus='connected';console.log('MongoDB connected')
  }).catch(e=>{dbStatus='offline';console.error('MongoDB unavailable',e.name,e.code);client.close()})
}
app.use(express.static('public'))
app.use('/three',express.static('node_modules/three/build'))
app.get('/health',(_,res)=>res.json({database:dbStatus,floors:maps.length}))
function send(r,volatile=false){
  const s=r.s
  if(s.phase!=='playing')return io.to(s.code).emit('state',s)
  const crew=s.players.map(({id,name,level,down,color,mic})=>({id,name,level,down,color,mic}))
  for(const p of s.players){
    const out=io.to(p.id)
    const view=p.level===maps.length?{phase:'escaped',players:crew,level:maps.length}:r.floors[p.level]
    ;(volatile?out.volatile:out).emit('state',{...s,...view,crew,total:s.elapsed})
  }
}
function finish(r){
  if(r.s.phase==='playing'&&r.s.players.every(p=>p.level===maps.length)){
    r.s.phase='won';cue(r,['win','Entire crew escaped'])
  }
}
function cue(r,event){
  if(!event)return
  io.to(r.s.code).emit('cue',...event)
  const s=r.s
  if(s.phase==='won'||s.phase==='lost'){
    send(r)
    runs?.insertOne({endedAt:new Date(),result:s.phase,seconds:Math.round(s.elapsed),size:r.size,standing:s.players.filter(p=>!p.down).length,objectives:r.floors.reduce((n,f)=>n+f.breakers.length,0),levels:maps.length})
      .catch(e=>console.error('Run save failed',e.name,e.code))
  }
}
io.on('connection',socket=>{
  let room,p,moved=0,credit=.35,lastPing=0,lastAction=0,lastJoin=0,packets=0,epoch=0
  socket.use((_,next)=>{
    if(Date.now()-epoch>1000){epoch=Date.now();packets=0}
    if(++packets>160)return socket.disconnect(true)
    next()
  })
  function leave(){
    if(!room)return
    const s=room.s
    socket.leave(s.code)
    if(room.floors)for(const f of room.floors)f.players=f.players.filter(q=>q!==p)
    s.players=s.players.filter(q=>q!==p)
    if(!s.players.length)rooms.delete(s.code)
    else{
      s.host=s.players[0].id
      io.to(s.code).emit('cue','leave',p.name+' left')
      finish(room);send(room)
    }
    room=p=null
  }
  socket.on('leave',leave);socket.on('disconnect',leave)
  socket.on('enter',(data,reply)=>{
    if(typeof reply!=='function')return
    if(room||Date.now()-lastJoin<350)return reply('Wait a moment and retry.')
    lastJoin=Date.now()
    const name=String(data?.name??'').trim().replace(/[\x00-\x1f<>]/g,'').slice(0,16)
    if(!name)return reply('Enter a callsign.')
    let code=String(data?.code??'').trim().toUpperCase()
    if(data?.create===true){
      do{code=Array.from({length:6},()=>alphabet[randomInt(alphabet.length)]).join('')}while(rooms.has(code))
      rooms.set(code,{s:{code,host:socket.id,phase:'lobby',players:[]}})
    }
    const r=rooms.get(code)
    if(!r)return reply('Room not found. Check the code.')
    if(r.s.phase!=='lobby')return reply('This crew has already started.')
    if(r.s.players.length>=6)return reply('Room full. Six players maximum.')
    if(r.s.players.some(q=>q.name.toLowerCase()===name.toLowerCase()))return reply('Callsign already in use.')
    room=r
    p={id:socket.id,name,color:palette.find(c=>!r.s.players.some(q=>q.color===c))}
    r.s.players.push(p);socket.join(code)
    reply(null,maps);send(r);socket.to(code).emit('cue','join',name+' joined')
  })
  socket.on('start',()=>{
    if(!room||room.s.host!==socket.id||room.s.phase==='playing')return
    room.ai=maps.map(()=>({}));room.size=room.s.players.length
    room.floors=begin(room.s.players)
    Object.assign(room.s,{phase:'playing',elapsed:0})
    send(room);cue(room,['start','Find the three red breakers'])
  })
  socket.on('lobby',()=>{
    if(room&&room.s.host===socket.id&&['won','lost'].includes(room.s.phase)){
      room.s.phase='lobby';send(room)
    }
  })
  let lastText=0
  socket.on('chat',text=>{
    if(!room||typeof text!=='string'||!text.trim()||Date.now()-lastText<500)return
    lastText=Date.now()
    io.to(room.s.code).emit('chat',{name:p.name,text:text.trim().slice(0,180),level:p.level})
  })
  socket.on('mic',value=>{
    if(!room)return
    p.mic=value===true;send(room)
  })
  socket.on('signal',msg=>{
    if(!room||!p.mic||!room.s.players.some(q=>q.id===msg?.to&&q.mic&&q!==p))return
    io.to(msg.to).emit('signal',{from:p.id,data:msg.data})
  })
  socket.on('input',v=>{
    if(!room||room.s.phase!=='playing'||p.level===maps.length||p.down||!v||v.level!==p.level||![v.x,v.z,v.yaw,v.pitch].every(Number.isFinite))return
    const now=Date.now(),d=dist(p,v)
    credit=Math.min(1.8,credit+(now-moved)*(v.running?.0065:.00365));moved=now
    if(d>credit||!worlds[p.level].clear(p,v))return socket.emit('correct',{level:p.level,x:p.x,z:p.z})
    credit-=d
    Object.assign(p,{moving:d>.008,x:v.x,z:v.z,yaw:v.yaw,pitch:v.pitch,light:!!v.light,running:!!v.running&&d>.005})
    room.ai[p.id]=now
  })
  socket.on('action',()=>{
    if(!room||room.s.phase!=='playing'||Date.now()-lastAction<250)return
    lastAction=Date.now()
    const event=use(room.floors,p)
    if(event){cue(room,event);finish(room);send(room)}
  })
  socket.on('pingHere',()=>{
    if(!room||room.s.phase!=='playing'||p.level===maps.length||Date.now()-lastPing<1500)return
    lastPing=Date.now()
    const s=room.floors[p.level]
    s.pings=s.pings.filter(q=>q.name!==p.name)
    s.pings.push({x:p.x,z:p.z,name:p.name,color:p.color,until:s.elapsed+9})
    cue(room,['ping',p.name+(p.down?' needs help':' marked a location')])
  })
})
let last=performance.now()
setInterval(()=>{
  const now=performance.now(),dt=Math.min(.2,(now-last)/1000);last=now
  for(const r of rooms.values()){
    const s=r.s
    if(s.phase!=='playing')continue
    s.elapsed+=dt
    for(const p of s.players)if(Date.now()-r.ai[p.id]>400)p.moving=p.running=false
    for(const f of r.floors)if(f.players.length){
      f.pings=f.pings.filter(q=>q.until>f.elapsed)
      cue(r,worlds[f.level].advance(f,r.ai[f.level],dt))
    }
    send(r,true)
  }
},50)
server.listen(Number(process.env.PORT||4317),'0.0.0.0',()=>{
  console.log('NULL FLOOR http://localhost:'+server.address().port)
  for(const net of Object.values(networkInterfaces()).flat())if(net.family==='IPv4'&&!net.internal)console.log('LAN http://'+net.address+':'+server.address().port)
})
