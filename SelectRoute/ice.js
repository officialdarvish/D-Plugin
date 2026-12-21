// Local sky renderer. The fjord is stationary. Two independent curtains of light
// are synthesised column by column, with drifting folds and fine filaments.
const ice=(()=>{
 const sky=get('aurora'),ctx=sky.getContext('2d')
 const reflection=get('reflection').getContext('2d')
 const chip=document.createElement('span')
 chip.id='measured';chip.dir='ltr';get('probe').append(chip)
 const motion=matchMedia('(prefers-reduced-motion: reduce)')
 const {sin,cos,PI}=Math
 const inIce=()=>document.documentElement.dataset.theme==='onyx'
 let frame=0,last=-100,clock=0,latency=null,start=0
 function sheet(t,layer){
  const w=sky.width,h=sky.height,phase=layer*3.1
  const glow=ctx.createLinearGradient(0,-1,0,.2)
  glow.addColorStop(0,'rgba(4,77,236,0)')
  glow.addColorStop(.33,'rgba(20,146,255,.13)')
  glow.addColorStop(.63,'rgba(12,203,255,.40)')
  glow.addColorStop(.77,layer?'rgba(75,215,255,.63)':'rgba(80,255,212,.98)')
  glow.addColorStop(.84,'rgba(14,206,255,.55)')
  glow.addColorStop(1,'rgba(29,96,255,0)')
  ctx.fillStyle=glow
  for(let i=-20;i<w+16;i++){
   const x=i/w
   const warp=x+.037*sin(x*11+t+phase)+.019*sin(23*x-.68*t)+.008*cos(36*x+t)
   const flow=warp*12+.82*t+phase
   const fold=sin(flow)+.26*sin(flow*2.1-t)+.10*sin(flow*3.1+.6*t)
   const y=.28+.23*sin(x*PI)+.061*fold-.105*layer+.032*sin(9*x-t)
   const reach=.34+.10*cos(flow*.78)+.06*sin(warp*42-t)+.03*sin(warp*171+t)
   const strands=.78+.12*sin(302*warp+3*t)+.065*sin(831*warp+2*t)+.035*sin(1400*warp)
   const bright=.69+.22*cos(23*warp-.68*t)+.13*sin(41*warp+t)
   ctx.globalAlpha=Math.min(1,strands*bright*(layer ? .48 : 1.1))
   const length=h*reach
   ctx.setTransform(1,0,-length*.18,length,i,h*y)
   ctx.fillRect(0,-1,1.35,1.2)
  }
  ctx.resetTransform()
  ctx.globalAlpha=1
 }
 function draw(ms){
  if(!ctx)return
  ctx.clearRect(0,0,sky.width,sky.height)
  ctx.globalCompositeOperation='lighter'
  sheet(ms*.00069,1);sheet(ms*.00069,0)
  if(reflection){
   reflection.clearRect(0,0,sky.width,sky.height)
   reflection.drawImage(sky,0,0)
  }
 }
 function tick(ms){
  if(ms-last>=32){draw(ms);last=ms}
  frame=requestAnimationFrame(tick)
 }
 function elapsed(){
  const n=Math.max(0,Math.floor((Date.now()-start)/1000))
  get('elapsed').textContent=start?[Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(i=>String(i).padStart(2,'0')).join(':'):'--:--:--'
 }
 function sync(){
  cancelAnimationFrame(frame);clearInterval(clock)
  if(!inIce()||document.hidden||get('home').hidden)return
  elapsed()
  if(start)clock=setInterval(elapsed,1000)
  if(motion.matches)draw(2400)
  else {last=-100;frame=requestAnimationFrame(tick)}
 }
 function setProbe(value){latency=Number.isFinite(value)&&value>=0?Math.round(value):null}
 function update(ok){
  start=ok&&Number.isFinite(s.startedAt)?s.startedAt:0
  if(!ok)setProbe(null)
  const probe=get('probe')
  const hint=tr('پینگ از طریق پراکسی • دو درخواست HEAD به example.com روی یک اتصال','Via proxy • Two HEAD requests to example.com over one connection')
  get('probeLabel').textContent=tr('سنجش پینگ','Test ping')
  probe.setAttribute('aria-label',latency===null?hint:hint+' · '+latency+' ms')
  probe.title=hint
  get('measured').textContent=latency===null?'— ms':latency+' ms'
  get('measured').classList.toggle('tested',latency!==null)
  get('elapsed').title=tr('مدت اتصال','Connection duration')
  get('state').title=ok?health:''
  if(ok&&!health.includes(tr('ناموفق','failed')))get('state').textContent=tr('متصل','Connected')
  if(inIce()){
   get('state').title=ok?health:''

   get('mainAction').textContent=get('off').hidden?(s.list.length?tr('اتصال','Connect'):tr('شروع','Start')):tr('قطع اتصال','Disconnect')
   get('serverCard').classList.toggle('withProbe',!probe.hidden)
   get('connect').setAttribute('aria-label',get('connect').textContent)
   get('off').setAttribute('aria-label',tr('قطع اتصال','Disconnect'))
  }
  sync()
 }
 motion.addEventListener('change',sync)
 document.addEventListener('visibilitychange',sync)
 const observer=new MutationObserver(sync)
 observer.observe(get('home'),{attributes:true,attributeFilter:['hidden']})
 observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']})
 sync()
 return {update,setProbe}
})()

