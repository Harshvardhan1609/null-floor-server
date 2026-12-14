const original={tile:4,grid:[
'###################',
'#.....#.....#.....#',
'#..#..#.###....#..#',
'#..#........#..#..#',
'#.####..#...##.##.#',
'#.....#.###.......#',
'###.#.#.....#..#..#',
'#...#...#..##.###.#',
'#.#.###.#.........#',
'#.#.....###..#..#.#',
'#...#.#....#.#.##.#',
'###.#.##.#.#......#',
'#...#....#...####.#',
'#.#...##.###....#.#',
'#.###..#....#.#...#',
'#....#...#..#.###.#',
'#..#...#...#......#',
'#....#.......#..#.#',
'###################']}
export const maps=[original,...[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19].map(level=>({tile:4,grid:Array.from({length:19},(_,z)=>Array.from({length:19},(_,x)=>{
  if(!x||!z||x===18||z===18)return '#'
  if(level===4){
    if(z%4===1||z%4===0)return x>=7&&x<=11?'.':'#'
    return Math.abs(x-(Math.floor(z/4)%2?7:11))<=1?'.':'#'
  }
  if(z===17||z===1||x===1||x===17)return '.'
  if(level>=11){
    if(x===9&&z>=14)return '.'
    const ring=Math.max(Math.abs(x-9),Math.abs(z-9))
    const wall=[
      x%3===0&&z%6!==x%5,
      Math.abs(x-9)>2&&z%3===0&&x%4!==0,
      z%3===0&&(x+z)%5!==0,
      ring%3===1&&x!==9&&z!==9,
      x%4===0&&z%4!==2||z%4===0&&x%4===1,
      (x+z)%5===0&&x%3!==0,
      z%2===0&&Math.abs(x-9)!==z%7&&x!==9,
      x%2===0&&z%4!==x%3,
      ring%2===0&&ring>0&&(ring%4?x!==9:z!==9)
    ][level-11]
    return wall?'#':'.'
  }
  if(level===9)return (x===5||x===13)&&z%5!==3||z%4===0&&x%4===0?'#':'.'
  if(level===10&&x===9&&z>=13)return '.'
  if(level===10)return z%2===0&&x!==2&&x!==16&&x!==(z%4?11:7)?'#':'.'
  if(level===5)return (x===7||x===11)&&z%4!==1||z%4===3&&(x<6||x>12)?'#':'.'
  if(level===6)return z%3===0&&x%7!==(z/3)%7||z%3===1&&x%5===0?'#':'.'
  if(level===7&&x===9&&z>=14)return '.'
  if(level===7)return x%5===0&&z%4!==2||z%4===0&&x%5!==3?'#':'.'
  if(level===8)return x%2===0&&z%5!==0&&z!==9?'#':'.'
  if(level===1)return z%3===0&&(x%4===0||z%6===0&&x%4===1)?'#':'.'
  if(level===2)return x%3===0&&z%6!==(x%2?2:5)?'#':'.'
  return z%4===0&&x%5!==Math.floor(z/4)||x%4===0&&z%4===2?'#':'.'
}).join(''))}))].map((m,level)=>({...m,level}))
export const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
function rules(map){
const level=map.level
const cell=p=>Math.floor(p.z/4)*19+Math.floor(p.x/4)
const center=i=>({x:i%19*4+2,z:Math.floor(i/19)*4+2})
const free=i=>map.grid[Math.floor(i/19)]?.[i%19]==='.'
const points=Array.from({length:361},(_,i)=>i).filter(free)
const pick=a=>a[Math.floor(Math.random()*a.length)]
function clear(a,b,r=.319){
  const n=Math.ceil(dist(a,b)*8)||1
  for(let i=1;i<=n;i++){
    const x=a.x+(b.x-a.x)*i/n,z=a.z+(b.z-a.z)*i/n
    for(const dx of [-r,r])for(const dz of [-r,r])
      if(map.grid[Math.floor((z+dz)/4)]?.[Math.floor((x+dx)/4)]!=='.')return false
  }
  return true
}
function route(a,b){
  const start=cell(a), end=cell(b),queue=[start],prev=new Map([[start,null]])
  for(const i of queue){
    if(i===end){
      const result=[]
      for(let k=i;k!==start;k=prev.get(k))result.unshift(center(k))
      return result
    }
    for(const j of [i+1,i-1,i+19,i-19])if(free(j)&&!prev.has(j)){
      prev.set(j,i);queue.push(j)
    }
  }
  return null
}
function floor(){
  const faces=[]
  for(const i of points)for(const [d,side,x,z] of [[1,'E',2,0],[-1,'W',-2,0],[19,'S',0,2],[-19,'N',0,-2]]){
    if(!free(i+d))faces.push({x:center(i).x+x,z:center(i).z+z,side,on:false})
  }
  const breakers=[]
  for(const [x,z] of [[12,46],[20,12],[62,22],[62,58],[38,36]].slice(0,[3,4,4,5,0,3,3,4,3,4,3,4,3,5,4,3,4,4,5,5][level])){
    const candidates=faces.filter(f=>(level!==8||Math.abs(f.z-38)>5||Math.abs(f.x-38)<27)&&dist(f,{x:38,z:72})>5&&dist(f,{x:38,z:4})>5&&breakers.every(b=>dist(f,b)>12))
    const nearby=candidates.filter(f=>dist(f,{x,z})<12)
    breakers.push({...pick(nearby.length?nearby:candidates),level})
  }
  const decoys=level===8?[{x:4,z:38,side:'W'},{x:72,z:38,side:'E'}]:[]
  return {level,breakers,decoys,exit:level===4||level===8||level>=10?{x:38,z:4,side:'N'}:{x:38,z:72,side:'S'},entity:{...center(pick(points.filter(i=>dist(center(i),{x:38,z:70})>21))),yaw:Math.random()*Math.PI*2,mode:'patrol',active:false},pings:[],elapsed:0}
}
function spawn(p,i){
  Object.assign(p,{x:36.6+i%3*1.4,z:70-Math.floor(i/3)*1.5,yaw:level===2?Math.PI/2:0,pitch:0,light:true,running:false,down:false})
}
function interact(s,p){
  if(p.down)return
  const mate=s.players.find(q=>q.down&&q.lives!==0&&dist(q,p)<2.6&&clear(p,q,0))
  if(mate){mate.down=false;mate.safe=s.elapsed+3;mate.light=true;return ['revive',p.name+' revived '+mate.name]}
  const box=s.breakers.find(b=>!b.on&&dist(p,b)<3&&facing(p,b))
  if(s.decoys.some(q=>dist(p,q)<3)){
    s.alarm=s.elapsed+7;s.entity.frozen=false
    return ['danger',p.name+' woke the Archivist • False exit']
  }
  if(box){
    if([5,12,19].includes(level)&&s.breakers.find(b=>!b.on)!==box)return ['danger','Activate the numbered stations in order']
    if([11,15,18].includes(level)&&p.light)return ['danger','Switch off your flashlight first']
    if([13,16].includes(level)&&s.elapsed%10>=7)return ['danger','Wait for the surge to pass']
    box.on=true
    return s.breakers.every(b=>b.on)?['unlock','Lift online • Use it individually']:['breaker',p.name+[' restored a breaker',' collected a key',' restored a beacon',' popped a balloon',' verified a terminal',' isolated a pump',' restored the signal',...Array(9).fill(' activated a station')][Math.max(0,level-4)]]
  }
  if(dist(p,s.exit)<3&&s.breakers.every(b=>b.on)){
    return ['advance']
  }
}
function facing(p,b){
  return ({N:p.z>b.z,S:p.z<b.z,E:p.x<b.x,W:p.x>b.x})[b.side]
}
function advance(s,ai,dt){
  s.elapsed+=dt
  for(const [i,p] of s.players.entries())if(p.down&&p.lives!==0&&s.elapsed>=p.retry){
    spawn(p,i);p.safe=s.elapsed+4;p.resets=(p.resets||0)+1
  }
  const cycle=s.elapsed%10
  if(level===7)s.beat=cycle<6?'dance':cycle<7?'warning':'freeze'
  const e=s.entity, live=s.players.filter(p=>!p.down&&!(p.safe>s.elapsed))
  if(s.elapsed<[9,6,5,4,3,5,5,4,4,6,6,6,6,5,5,5,4,4,4,4][level]||s.elapsed<ai.rest)return
  e.active=true
  const watching=p=>{
    const d=dist(p,e)
    return d<19&&(-Math.sin(p.yaw)*(e.x-p.x)-Math.cos(p.yaw)*(e.z-p.z))*Math.cos(p.pitch)>d*(level===6?.935:.81)&&clear(p,e,.08)
  }
  e.frozen=([6,14,18].includes(level)&&live.some(p=>p.light&&watching(p)))||
    ([8,17].includes(level)&&!(s.alarm>s.elapsed)&&live.some(watching))
  if(e.frozen)return
  const power=s.breakers.filter(b=>b.on).length
  if(!ai.next||s.elapsed>=ai.next){
    ai.next=s.elapsed+.18
    const wet=[3,9,14,16].includes(level)
    const loudPhase=level===7&&s.beat==='freeze'||level===10&&s.elapsed%12>8
    const lightHunter=[2,9,11].includes(level)
    const visible=p=>{
      const d=dist(e,p)
      const range=[24,40,18,18,46,22,22,18,24,16,21,19,26,17,22,12,16,28,28,24][level]
      if(d>range+(p.light&&lightHunter?17:level===19&&!p.light?14:0))return false
      const facing=-Math.sin(e.yaw)*(p.x-e.x)-Math.cos(e.yaw)*(p.z-e.z)
      return (d<1.22||facing>d*(level===1?.36:.53))&&clear(e,p,.04)
    }
    const seen=live.filter(visible).sort((a,b)=>dist(a,e)-dist(b,e))
    const target=seen.find(p=>p===ai.focus)||seen[0]
    let noise
    if(!target){
      for(const p of live){
        const range=p.running?(wet?40:level===0?42:32):p.moving?(loudPhase?48:wet?12:level===15?17:0):0
        if(!range||dist(p,e)>range)continue
        const path=route(e,p)
        const travel=clear(e,p,0)?dist(e,p):path?path.length*4+5:Infinity
        if(travel<=range&&(!noise||travel<noise.travel))noise={p,travel}
      }
    }
    ai.focus=target
    if(target){
      e.mode='chase';ai.goal={x:target.x,z:target.z};ai.until=s.elapsed+5
    }else if(noise){
      e.mode='investigate'
      if(!ai.goal||!ai.listenAt||s.elapsed>=ai.listenAt){
        ai.goal=center(cell(noise.p));ai.until=s.elapsed+7;ai.listenAt=s.elapsed+.65
      }
    }else if(e.mode==='chase'||e.mode==='investigate')e.mode='search'
    if(!ai.goal||(!target&&(dist(e,ai.goal)<.8||s.elapsed>=ai.until))){
      if(e.mode==='search'&&!ai.scanUntil){
        ai.scanUntil=s.elapsed+2.2
      }
      if(e.mode==='search'&&s.elapsed<ai.scanUntil){
        ai.step={x:e.x,z:e.z};e.yaw+=.52;return
      }
      ai.scanUntil=0;e.mode='patrol'
      ai.goal=center(pick(points));ai.until=s.elapsed+26
    }
    if(target||noise)ai.scanUntil=0
    const path=route(e,ai.goal)||[]
    ai.step=[ai.goal,...path.reverse()].find(q=>clear(e,q,.24))||center(cell(e))
  }
  const q=ai.step,d=dist(q,e)
  if(d>.01){
    e.yaw=Math.atan2(e.x-q.x,e.z-q.z)
    const chase=[3.95,5.9,4.65,4.9,5.65,s.elapsed%14>9?6.6:4.5,4.45,7.2,s.alarm>s.elapsed?7:5.15,5.8,6.1,5.1,5.5,6.3,5.7,5.65,6.5,5.7,6,6.3][level]
    const scale=Math.min(1,dt*(s.speed??1)*(e.mode==='patrol'?2.35:e.mode==='chase'?chase+power*.14:3.95)/d)
    e.x+=(q.x-e.x)*scale;e.z+=(q.z-e.z)*scale
  }
  const victim=live.find(p=>dist(p,e)<1.22&&clear(e,p,0))
  if(victim){
    victim.hit=true
    victim.lives=Math.max(0,(victim.lives??5)-1)
    victim.retry=s.elapsed+(victim.lives?12:4);victim.down=true;victim.running=false;victim.light=false
    ai.rest=s.elapsed+4;ai.next=0;ai.goal=null
    e.mode='patrol';ai.focus=null;ai.listenAt=ai.scanUntil=0
    return ['down',victim.name+' is down']
  }
}
return {floor,spawn,advance,interact,route,clear}
}
export const worlds=maps.map(rules)
export function begin(players){
  const floors=worlds.map(w=>({...w.floor(),players:[]}))
  players.forEach((p,i)=>{
    Object.assign(p,{level:0,lives:5,hit:false,checked:[],safe:0,resets:0,moving:false})
    worlds[0].spawn(p,i);floors[0].players.push(p)
  })
  return floors
}
export function use(floors,p){
  if(p.level>=maps.length)return
  const s=floors[p.level],event=worlds[p.level].interact(s,p)
  if(event?.[0]!=='advance')return event
  s.players=s.players.filter(q=>q!==p)
  p.checked??=[]
  const bonus=!p.hit&&p.lives<5&&!p.checked.includes(p.level)
  if(bonus)p.lives++
  if(!p.checked.includes(p.level))p.checked.push(p.level)
  p.hit=false
  p.level=s.next??(p.level+1)
  if(p.level===maps.length)return ['win',p.name+' escaped']
  const dest=floors[p.level]
  worlds[p.level].spawn(p,dest.players.length)
  p.safe=dest.elapsed+3;dest.players.push(p)
  return ['start',p.name+' reached level '+p.level]
}
export function restart(floors,p){
  const f=floors[p.level]
  f.players=f.players.filter(q=>q!==p)
  Object.assign(p,{level:0,lives:5,hit:false,resets:(p.resets||0)+1,moving:false,safe:floors[0].elapsed+6})
  worlds[0].spawn(p,floors[0].players.length)
  floors[0].players.push(p)
}
