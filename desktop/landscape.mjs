// Rebuild the shared Dayline login artwork with node desktop/landscape.mjs.
import {writeFileSync,mkdirSync} from 'node:fs'
const out=new URL('../iPhone/Dayline/Assets.xcassets/Horizon.imageset/',import.meta.url)
mkdirSync(out,{recursive:true})
writeFileSync(new URL('Contents.json',out),JSON.stringify({images:[{filename:'Horizon.svg',idiom:'universal'}],info:{version:1,author:'xcode'},properties:{'preserves-vector-representation':true}},null,2))
let seed=943
const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
const round=Math.round
let s='<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="0 0 900 900"><defs>'
function gradient(id,colors){
  s+='<linearGradient id="'+id+'" x1="0%" y1="0%" x2="0%" y2="100%">'+colors.map((c,i)=>'<stop offset="'+round(i*100/(colors.length-1))+'%" stop-color="#'+c+'"/>').join('')+'</linearGradient>'
}
gradient('sky',['101327','313369','8268a5','ea888e','ffc484','ffe3a7'])
gradient('water',['fca984','a56d8a','5e5684','343765','181e36'])
s+='</defs><rect width="900" height="590" fill="url(#sky)"/>'
const dot=(x,y,r,c,o)=>s+='<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="#'+c+'" opacity="'+o+'"/>'
const path=(d,c,o=1)=>s+='<path d="'+d+'" fill="#'+c+'" opacity="'+o+'"/>'
for(let i=0;i<125;i++)dot(round(rand()*900),round(rand()*295),rand()>.93?2:1,'fff6df',rand()>.7?.85:.4)
for(let i=0;i<32;i++){
 const x=round(rand()*900),y=round(280+rand()*144)
 path('M'+x+' '+y+'l'+round(50+rand()*235)+' -5 -80 7z','ffcfac',.32)
}
for(const r of [164,121,91,77])dot(530,469,r,'fff7af',.095)
dot(530,469,64,'fff9ce',1)
function ridge(points,color,texture=3){
 let d='M0 590'
 for(let i=1;i<points.length;i++){
  const [a,b]=points[i-1],[x,y]=points[i]
  for(let j=a;j<x;j+=4)d+='L'+j+' '+round(b+(j-a)*(y-b)/(x-a)+texture*(rand()-.5+Math.sin(j/14)*.6))
 }
 path(d+'L900 '+points.at(-1)[1]+'V590Z',color)
}
ridge([[0,332],[110,368],[189,446],[273,408],[307,424],[348,401],[420,467],[465,478],[531,518],[582,506],[665,439],[710,463],[812,356],[900,374]],'bf707b',7)
ridge([[0,267],[95,345],[138,337],[204,393],[260,464],[305,456],[355,477],[394,476],[468,515],[516,527],[608,506],[692,475],[766,424],[824,433],[900,392]],'825778',8)
ridge([[0,318],[118,412],[176,433],[241,494],[340,511],[414,538],[534,551],[600,530],[670,519],[725,480],[780,467],[900,370]],'594773',6)
ridge([[0,390],[124,473],[206,500],[303,550],[482,569],[622,558],[716,513],[834,486],[900,445]],'38335a',5)
s+='<rect y="578" width="900" height="322" fill="url(#water)"/>'
for(let i=0;i<560;i++){
 const dy=rand()**1.7*310,y=round(578+dy),x=round(i%3?rand()*900:530+(rand()-.5)*(92+dy*.5))
 const bright=Math.abs(x-530)<70+dy*.24
 path('M'+x+' '+y+'h'+round(4+rand()*(42+dy/5))+'l-10 '+(dy>150?3:1)+'z',bright?'fff3b0':'ffd9bc',bright?(dy<112?.69:.2):.17)
}
function bank(reverse,width,base,rise,color){
 let d='M'+(reverse?900:0)+' '+base
 for(let x=0;x<width;x+=3){
 const u=1-x/width,h=round(base-rise*u**1.35-5*Math.sin(x/19)*u)
 const a=reverse?900-x:x
 const size=round((3+rand()*rise*.48)*u)
 d+='L'+a+' '+h
 if(size>4)d+='l-'+round(size*.14)+' 0 '+round(size*.14)+' -'+size+' '+round(size*.14)+' '+size
 }
 path(d+'Z',color)
}
bank(false,407,605,107,'292847');bank(true,294,634,125,'232343')
bank(false,330,683,106,'191b35');bank(true,237,746,142,'141930')
bank(false,244,782,121,'111628')
path('M0 700L188 809L315 872L542 900L694 819L900 740V900H0Z','0f1323')
for(const x of [65,98,147,751,803,846]){
 const y=x<500?824:865,h=round(113+rand()*160)
 for(let i=1;i<=12;i++){
 const w=round((1+rand()*.3)*i*3)
 path('M'+x+' '+round(y-h+i*h/13-45)+'l-'+w+' 68 '+w+' -9 '+w+' 9z','0f1323')
 }
}
writeFileSync(new URL('Horizon.svg',out),s+'</svg>')
