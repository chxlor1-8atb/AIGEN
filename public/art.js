export const tones=[
 ['สนธยา','#544191','#ef90ad','#ffcf88','#241c49'],
 ['รุ่งเช้า','#417db3','#ffbe99','#fff1c9','#112d45'],
 ['แสงจันทร์','#10143f','#526cbb','#a9e3ff','#070d29'],
 ['หมอกเขียว','#265765','#89cabb','#fff4bf','#082e32']
]

export function draw(canvas,text,tone){
 const ctx=canvas.getContext('2d'), w=canvas.width,h=canvas.height
 let seed=27
 for(const c of text) seed=Math.imul(seed^c.charCodeAt(0),16777619)
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const [,sky,cloud,light,ink]=tones[tone]
 const gradient=ctx.createLinearGradient(0,0,0,h*.64)
 gradient.addColorStop(0,sky)
 gradient.addColorStop(.66,cloud)
 gradient.addColorStop(1,light)
 ctx.fillStyle=gradient
 ctx.fillRect(0,0,w,h)
 function circle(x,y,r,color){
  ctx.fillStyle=color
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()
 }
 const x=w*.61,y=h*.34,r=Math.min(w,h)*.12
 const glow=ctx.createRadialGradient(x,y,r,x,y,r*3)
 glow.addColorStop(0,light+'aa');glow.addColorStop(1,light+'00')
 ctx.fillStyle=glow;ctx.fillRect(0,0,w,h)
 circle(x,y,r,'#fff7da')
 if(tone===2||/ดาว|star/i.test(text))
  for(let i=0;i<400;i++)circle(rand()*w,rand()**2*h*.46,rand()*1.4,'#ffffffad')
 for(let i=0;i<70;i++){
  ctx.fillStyle=light+'19'
  ctx.beginPath();ctx.ellipse(rand()*w,(.22+rand()*.25)*h,rand()*w*.13,rand()*3,0,0,7);ctx.fill()
 }
 const sea=/ทะเล(?!หมอก)|lake|sea/i.test(text)
 for(let layer=0;layer<8;layer++){
  const phase=rand()*7
  let noise=0
  const ridge=[]
  for(let i=0;i<w;i++){
   noise=noise*.975+(rand()-.5)*4
   const t=i/w
   ridge.push(h*(.53+layer*.065-.23*Math.abs(t-.54)+.061*Math.sin(t*9+phase)+.021*Math.sin(t*27+phase)+.008*Math.cos(t*70))+noise)
  }
  ctx.fillStyle=ink;ctx.globalAlpha=.16+layer*.116
  ctx.beginPath();ctx.moveTo(0,h)
  ridge.forEach((v,i)=>ctx.lineTo(i,v))
  ctx.lineTo(w,h);ctx.fill()
  ctx.globalAlpha=1
  if(layer===3&&sea){
   ctx.fillStyle=cloud;ctx.fillRect(0,h*.72,w,h*.28)
   for(let j=0;j<1900;j++){
    const a=rand()*w
    ctx.fillStyle=Math.abs(a-x)<rand()*r?light:sky+'55'
    ctx.fillRect(a, (.72+rand()*.28)*h,rand()*22,1)
   }
  }
  if(layer>=6){
   ctx.fillStyle=ink
   for(let i=0;i<w;i+=3){
    const base=ridge[i]+8,size=(.015+rand()**3*.13)*h*(layer-5)/2
    for(let k=0;k<6;k++){
     const top=base-size+k*size*.12,d=size*(.04+k*.018)
     ctx.beginPath();ctx.moveTo(i,top);ctx.lineTo(i-d,top+.41*size);ctx.lineTo(i+d,top+.41*size);ctx.fill()
    }
   }
  }
 }
 if(/หิมะ|snow/i.test(text))
  for(let i=0;i<650;i++)circle(rand()*w,rand()*h,rand()*2.2,'#ffffffab')
 const pixels=ctx.getImageData(0,0,w,h)
 for(let i=0;i<pixels.data.length;i+=4){
  const grain=(rand()-.5)*12
  for(let j=0;j<3;j++)pixels.data[i+j]+=grain
 }
 ctx.putImageData(pixels,0,0)
}
