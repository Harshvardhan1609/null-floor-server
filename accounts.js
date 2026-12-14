import {randomBytes,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import pg from 'pg'
const hash=promisify(scrypt), sessions=new Map(), limits=new Map()
const prices={ice:100,amber:150,rose:250,halo:75,cross:125,standard:0,dot:0}
const schema='CREATE TABLE IF NOT EXISTS profiles (handle TEXT PRIMARY KEY, record TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0)'
let read,insert,write,ranking,cache,expires=0
async function leaders(){
  if(!cache||Date.now()>expires){
    expires=Date.now()+10000
    cache=ranking().catch(e=>{cache=null;throw e})
  }
  return cache
}
export let status='starting'
async function init(){
  if(process.env.DATABASE_URL){
    const url=new URL(process.env.DATABASE_URL)
    url.searchParams.set('sslmode','verify-full')
    const pool=new pg.Pool({connectionString:url.href,max:5,connectionTimeoutMillis:10000})
    pool.on('error',()=>console.warn('Account connection interrupted'))
    await pool.query(schema)
    read=async n=>(await pool.query('SELECT * FROM profiles WHERE handle=$1',[n])).rows[0]
    insert=async(n,v)=>(await pool.query('INSERT INTO profiles(handle,record) VALUES($1,$2) ON CONFLICT DO NOTHING',[n,v])).rowCount
    write=async(n,v,i)=>(await pool.query('UPDATE profiles SET record=$2,rev=rev+1 WHERE handle=$1 AND rev=$3',[n,v,i])).rowCount
    ranking=async()=>(await pool.query(`SELECT handle, (record::jsonb->>'clears')::int AS clears FROM profiles WHERE (record::jsonb->>'clears')::int>0 ORDER BY clears DESC,handle LIMIT 20`)).rows
    status='online'
  }else if(!process.env.RENDER){
    const {DatabaseSync}=await import('node:sqlite')
    const db=new DatabaseSync(process.env.PROFILE_FILE||'profiles.sqlite')
    db.exec(schema)
    read=n=>db.prepare('SELECT * FROM profiles WHERE handle=?').get(n)
    insert=(n,v)=>db.prepare('INSERT OR IGNORE INTO profiles(handle,record) VALUES(?,?)').run(n,v).changes
    write=(n,v,i)=>db.prepare('UPDATE profiles SET record=?,rev=rev+1 WHERE handle=? AND rev=?').run(v,n,i).changes
    ranking=async()=>db.prepare("SELECT handle,json_extract(record,'$.clears') AS clears FROM profiles WHERE json_extract(record,'$.clears')>0 ORDER BY clears DESC,handle LIMIT 20").all()
    status='local'
  }else status='disabled'
}
function boot(){init().catch(()=>{status='offline';setTimeout(boot,30000).unref()})}
boot()
setInterval(()=>{limits.clear();for(const [k,v] of sessions)if(v.until<Date.now())sessions.delete(k)},60000).unref()
const fail=error=>{throw {publicError:error}}
async function change(n,mutate){
  for(let i=0;i<8;i++){
    const row=await read(n),record=JSON.parse(row.record)
    const message=mutate(record)
    if(!message||await write(n,JSON.stringify(record),row.rev)){
      const {xp,owned,beam,sight,day}=record
      return {name:n,xp,owned,beam,sight,day,message}
    }
  }
  fail('Busy. Try again.')
}
export function accounts(socket,inRoom){
  let session,busy=false
  socket.emit('storage',{prices})
  const identity=()=>{const s=sessions.get(session);return s?.until>Date.now()?s.name:null}
  socket.on('leaders',async reply=>{
    if(typeof reply!=='function'||!identity())return
    try{reply(await leaders())}catch{reply(null)}
  })
  socket.on('account',async(data,reply)=>{
    if(typeof reply!=='function')return
    if(busy||inRoom())return reply({error:'Return to the menu first.'})
    busy=true
    try{
      const {action,password,item,token}=data||{}
      if(action==='logout'){sessions.delete(session);session=null;return reply({logout:true})}
      if(!read)fail('Accounts waking up. Retry shortly.')
      let name=identity()
      if(action==='login'||action==='register'){
        const ip=process.env.RENDER?socket.handshake.headers['cf-connecting-ip']||socket.handshake.address:socket.handshake.address
        limits.set(ip,(limits.get(ip)||0)+1)
        if(limits.get(ip)>15)fail('Wait one minute before trying again.')
        name=String(data.name).toLowerCase()
        if(!/^[a-z0-9_]{3,16}$/.test(name)||typeof password!=='string'||password.length<10||password.length>128)fail('Use 3–16 letters, digits or _ and a 10–128 character password.')
        const row=await read(name),stored=row&&JSON.parse(row.record)
        const salt=action==='login'&&stored?stored.salt:randomBytes(16).toString('hex')
        const key=await hash(password,salt,64,{N:32768,maxmem:64*1024*1024})
        if(action==='register'){
          if(!await insert(name,JSON.stringify({salt,key:key.toString('hex'),xp:0,owned:['standard','dot'],beam:'standard',sight:'dot'})))fail('Name unavailable.')
        }else if(!stored||!timingSafeEqual(key,Buffer.from(stored.key,'hex')))fail('Incorrect login.')
        session=randomBytes(32).toString('hex')
        sessions.set(session,{name,until:Date.now()+86400000})
      }else if(action==='restore'){session=token;name=identity()}
      if(!name)fail('Please log in again.')
      const profile=await change(name,r=>{
        if(action==='equip'){
          if(typeof item!=='string'||!Object.hasOwn(prices,item))fail('Unknown item.')
          if(!r.owned.includes(item)){
            if(r.xp<prices[item])fail('Insufficient XP.')
            r.xp-=prices[item];r.owned.push(item)
          }
          r[['dot','halo','cross'].includes(item)?'sight':'beam']=item
          return 'Equipped '+item
        }
        const today=new Date().toISOString().slice(0,10)
        if(r.day!==today){r.day=today;r.xp+=25;return 'Daily login +25 XP'}
      })
      reply({...profile,token:session,prices})
    }catch(e){reply({error:e?.publicError||'Account service unavailable. Retry shortly.'})}
    finally{busy=false}
  })
  const reward=async(run,level)=>{
    const name=identity()
    if(!name)return
    try{
      const result=await change(name,r=>{
        r.history??={}
        if(r.history[run]?.includes(level))return
        r.clears=(r.clears??Object.values(r.history).reduce((sum,a)=>sum+a.length,0))+1
        if(Object.keys(r.history).length>=64&&!r.history[run])delete r.history[Object.keys(r.history)[0]]
        ;(r.history[run]??=[]).push(level)
        r.xp+=100;return 'Level '+level+' cleared · +100 XP'
      })
      cache=null
      if(identity()===name)socket.emit('profile',result)
    }catch{socket.emit('cue','error','XP save failed • Account service offline')}
  }
  reward.identity=()=>busy?null:identity()
  return reward
}
