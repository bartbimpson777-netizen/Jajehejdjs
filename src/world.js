import * as T from 'three'
import {Batch} from './models.js'
export function texture(draw,size=256){
 let c=document.createElement('canvas');c.width=c.height=size;draw(c.getContext('2d'),size)
 let t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t
}
function sky(scene,city){
 let sky=new T.Mesh(new T.SphereGeometry(340,48,24),new T.ShaderMaterial({
 side:T.BackSide,depthWrite:false,fog:false,
 vertexShader:`varying vec3 dir; void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`varying vec3 dir;
 float hash(vec2 p){return fract(sin(dot(mod(p,1000.),vec2(12.345,89.32)))*4375.13);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
 void main(){
 vec3 d=normalize(dir);float h=max(.001,d.y);
 vec3 c=mix(${city?'vec3(1.,.76,.54)':'vec3(.86,.95,1.)'},vec3(.08,.33,.62),sqrt(h));
 float sun=max(0.,dot(d,normalize(vec3(-.6,.38,-1.))));
 vec2 p=d.xz/(h+.08)*2.;float a=.52;float f=0.;
 for(int i=0;i<5;i++){f+=a*noise(p);p=p*2.15+.1;a*=.5;}
 c=mix(c,vec3(.95,.97,1.),smoothstep(.41,.78,f)*.8);
 c+=vec3(1.,.72,.46)*(.58*pow(sun,12.)+.65*pow(sun,220.)+1.5*pow(sun,2000.));
 gl_FragColor=vec4(c,1.);}`
 }))
 scene.add(sky)
}
export function terrain(scene,game){
 let id=game.opts.map,metro=id===1,city=id===2,snow=!id
 let seed=32
 const rng=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296
 let N=game.size,b=new Batch(),lit=new Batch(),far=new Batch()
 let dark=0x293740,red=0xe34c1b,white=0xe4eeed,steel=0x637581,orange=0xff952d
 scene.background=new T.Color(metro?0x283645:0xc2deee)
 scene.fog=new T.FogExp2(metro?0x363f50:city?0xeac9b1:0xc6e3f5,metro?.023:city?.0105:.008)
 if(!metro)sky(scene,city)
 const grain=texture((c,s)=>{
 c.fillStyle='#dedede';c.fillRect(0,0,s,s)
 for(let scale of [28,11,4,1])for(let i=0;i<2*s*s/scale**2;i++){
 c.fillStyle='rgba('+(rng()>.52?'255,255,255,':'0,0,0,')+rng()*(scale===1?.27:.077)+')'
 c.fillRect(rng()*s,rng()*s,scale,scale)
 }
 })
 grain.wrapS=grain.wrapT=T.RepeatWrapping;grain.anisotropy=4
 const mat=new T.MeshLambertMaterial({vertexColors:true,map:grain})
 let lampMat=new T.MeshBasicMaterial({vertexColors:true})
 function sign(str,x,y,z,w,h,ry,bg='#132534',fg='#ffffff'){
 let t=texture((c,s)=>{c.fillStyle=bg;c.fillRect(0,0,s,s);c.fillStyle=fg;c.font='bold 144px sans-serif';c.textAlign='center';c.fillText(str,128,175,218)})
 let mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:t}));mesh.position.set(x,y,z);mesh.rotation.y=ry;scene.add(mesh)
 }
 b.box(metro?0x606974:snow?0xe9f3ff:0x505963,0,-.24,0,N*2+9,.48,N*2+9)
 if(snow){
 // Irregular snow line and angular ridges
 let pos=[],colors=[]
 function ridge(i,j){
 let a=i/144*Math.PI*2,r=64+j*3+Math.sin(a*7+j*.2)*4
 let peak=24+14*Math.sin(a*9)+11*Math.cos(a*17)+8*Math.sin(a*5)
 return [Math.sin(a)*r,j===0?-8:Math.max(-2,(peak+Math.sin(j*.7+i)*4+Math.sin(i*42.1+j*9.1)*5)*j/13),Math.cos(a)*r]
 }
 for(let i=0;i<144;i++)for(let j=0;j<20;j++){
 let a=ridge(i,j),q=ridge(i+1,j),c=ridge(i+1,j+1),d=ridge(i,j+1)
 for(let arr of [[a,q,d],[q,c,d]]){
 let col=new T.Color(a[1]>15+rng()*11||rng()<.22?0xd4e6f4:0x516374)
 for(let u of arr){pos.push(...u);colors.push(col.r,col.g,col.b)}
 }}
 let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals()
 let peaks=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));scene.add(peaks)
 for(let i=0;i<195;i++){
 let x=rng()*140-70,z=rng()*140-70
 if(Math.max(Math.abs(x),Math.abs(z))<56)continue
 let h=3+rng()*10
 far.box(0x483e35,x,h*.23,z,.32,h*.5,.34)
 for(let j=0;j<4;j++)far.cone(j%2?0x365353:0x24414a,x,h*(.41+j*.15),z,h*(.43-j*.065),h*.46,h*(.43-j*.065)).cone(0xd3e4ed,x,h*(.48+j*.15),z,h*(.33-j*.055),h*.38,h*(.33-j*.055))
 }
 for(let x of [-16,0,16])for(let s of [-1,1])b.box(0xadbfcb,x+s*1.03,.004,0,.62,.007,107)
 for(let k of [-1,1]){
 far.cyl(steel,k*32,10,k*58,.44,20,.44)
 for(let j=0;j<6;j++)far.box(j%2?white:red,k*32,18+j*.8,k*58,.48,.8,.48)
 far.box(dark,k*32,18,k*58,6,.45,.48)
 }
 }
 function building(batch,x,z,w,h,d){
 let tint=[0x697b87,0x524e4b,0x997e69,0x424e5b][Math.floor(rng()*4)]
 batch.box(tint,x,h/2,z,w,h,d)
 for(let s of [-1,1]){
 for(let j=3;j<h-1;j+=3.1){
 batch.box(0x253d4c,x,j,z+s*d/2,w-.67,1.94,.09).box(0x2c4556,x+s*w/2,j,z,.09,1.94,d-.67)
 if(rng()<.5)batch.box(0xffc274,x+(rng()-.5)*(w-3),j,z+s*(d/2+.061),1.25,1.79,.1)
 }
 for(let j=-w/2+1;j<w/2;j+=2.38)batch.box(tint,x+j,h/2,z+s*d/2,.27,h,.3)
 for(let j=-d/2+1;j<d/2;j+=2.38)batch.box(tint,x+s*w/2,h/2,z+j,.3,h,.27)
 }
 batch.box(steel,x,h,z,w+.64,.66,d+.64).box(dark,x,h+.91,z,w*.5,2,d*.5)
 }
 if(city){
 for(let i=-5;i<=5;i++)for(let s of [-1,1]){
 building(far,i*18,s*(i===0?94:68),15,17+rng()*54,17)
 building(far,s*68,i*18,16,19+rng()*51,14)
 }
 for(let s of [-1,1]){
 for(let i=-52;i<=52;i+=6)b.box(white,s*4,.014,i,.132,.025,3).box(white,i,.014,s*4,3,.025,.132)
 b.box(orange,s*.15,.012,0,.11,.022,108)
 for(let i=0;i<10;i++)b.box(white,i*1.3-5.8,.028,s*11,.72,.027,3)
 for(let x of [-10,10])for(let z of [22,44]){
 b.cyl(dark,x,3.8,z*s,.155,7.6,.155).box(dark,x*.75,7.56,z*s,5,.16,.17)
 b.box(0xeda626,x*.6,6.83,z*s,.56,1.55,.55)
 for(let y of [6.4,6.85,7.3])lit.ball(y===7.3?0xff3d16:dark,x*.6,y,z*s+.28,.34,.34,.1)
 }
 }
 }
 if(metro){
 b.box(0x28313b,0,7.23,0,58,.46,58)
 for(let s of [-1,1]){
 b.box(0x8e9699,28.5*s,3.5,0,1,7,58).box(0x747c82,0,3.5,28.5*s,58,7,1)
 for(let z=-26;z<28;z+=4)b.box(0x202c38,0,6.8,z,57,.41,.62)
 for(let x of [3,14,21,26]){
 b.box(dark,x*s,6.35,0,.82,.39,56)
 for(let i=-24;i<=24;i+=6)lit.box(x===14?orange:0xc5ebff,x*s,6.14,i,.51,.096,5.51)
 }
 b.box(orange,15*s,.008,0,.31,.015,56)
 for(let j=-28;j<=28;j+=2)b.box(0x363e48,j,.003,0,.026,.006,56).box(0x363e48,0,.003,j,56,.006,.026)
 sign('09   •   CENTRAL',0,3.7,s*27.9,10,1.5,s<0?0:Math.PI)
 for(let i of [-15,0,15])sign(i?'EXIT    ↑':'CENTRAL    09',s*27.93,3,i,8,1.4,-s*Math.PI/2)
 }
 for(let z of [-17,0,17]){
 b.box(dark,0,4.77,z,6,1.22,.3)
 for(let s of [-1,1])sign('09     ↑    EXPRESS',0,4.77,z+s*.16,5.87,1.2,s<0?Math.PI:0,'#131d29','#ffc040')
 }
 }else for(let s of [-1,1])b.box(steel,s*(N+.32),.73,0,.64,1.46,109).box(steel,0,.73,s*(N+.32),109,1.46,.64)
 for(let {kind,x,z,w,h,d} of game.walls){
 let top=h+.05
 if(kind==='tower'){building(b,x,z,w,h,d);sign('RIFT   PLAZA',x,3,z+d*.5+.18,8,1.36,0);continue}
 if(kind==='rock'){
 b.ball(0x536573,x,h*.34,z,w*1.19,h*1.28,d*1.16,.19).ball(white,x,h*.79,z,w,.45*h,d*.95);continue}
 let tint={box:0x786447,fence:0x9ca3a6,hangar:0x476170,cargo:rng()<.5?0xbb4829:0x356681,train:0x939fa9,bus:0xda922c,pillar:0x57616a,kiosk:0x384556,bench:0x735048}[kind]
 b.box(tint,x,h/2,z,w,h,d)
 if(kind==='train'||kind==='bus'){
 const flip=w>d
 for(let s of [-1,1]){
 for(let i=-(Math.max(w,d)/2)+1;i<Math.max(w,d)/2;i+=1.88){
 b.box(0x132937,x+(flip?i:s*w*.5),2.16,z+(flip?s*d*.5:i),flip?1.54:.08,1.24,flip?.08:1.54)
 }
 b.box(0x192638,x,2.1,z+s*d/2,w*.82,1.29,.063)
 lit.box(orange,x,1.26,z+s*d/2,w,.15,.11)
 }
 b.box(steel,x,top,z,w,.13,d).box(0x1e2931,x,.28,z,w+.15,.56,d+.15);continue
 }
 if(kind==='pillar'||kind==='kiosk'){
 b.box(dark,x,.61,z,w+.12,1.22,d+.12).box(dark,x,3.1,z,w+.12,.84,d+.12)
 lit.box(orange,x,2.68,z,w+.15,.076,d+.15)
 if(kind==='kiosk'){b.box(0x183143,x,1.96,z,w+.05,1.36,d+.05);sign('NORTH    /    09',x,3.15,z+d*.5+.08,w*.94,.62,0)}
 continue}
 if(kind==='hangar'){
 b.box(white,x,h,z,w+.59,.28,d+.51)
 for(let s of [-1,1]){
 b.box(steel,x,2.5,z+s*d*.5,6,5,.14)
 for(let i=0;i<10;i++)b.box(dark,x,.25+i*.49,z+s*d*.5,6,.04,.17)
 lit.box(0xff9933,x,5.4,z+s*d*.5,5,.16,.38)
 sign('07',x+w*.37,3,z+s*(d*.5+.1),2,2,s<0?Math.PI:0)
 }
 }
 if(kind==='cargo'||kind==='hangar'){
 for(let s of [-1,1]){
 for(let j=-w/2+.25;j<w/2;j+=.52)b.box(tint,x+j,h/2,z+s*d/2,.18,h,.14)
 for(let j=-d/2+.25;j<d/2;j+=.52)b.box(tint,x+s*w/2,h/2,z+j,.14,h,.18)
 }
 b.box(snow?white:steel,x,top,z,w+.14,.12,d+.14).box(dark,x,.11,z,w+.12,.22,d+.12)
 }else if(kind==='box'){
 for(let s of [-1,1])b.box(dark,x+s*w*.32,h/2,z,.135,h+.046,d+.09).box(dark,x,h/2,z+s*d*.32,w+.08,h+.088,.145)
 b.box(steel,x,h*.8,z,w+.12,.106,d+.12).box(0xffaf3d,x,h*.65,z+d/2,.6,.21,.03)
 }else b.box(kind==='fence'?orange:steel,x,h*.79,z,w+.04,.167,d+.05)
 }
 let world=b.mesh(mat);world.castShadow=true;world.receiveShadow=true;scene.add(world)
 if(far.pos.length)scene.add(far.mesh(mat))
 if(lit.pos.length)scene.add(lit.mesh(lampMat))
 const pole=new Batch()
 for(let p of game.points){
 pole.cyl(dark,p.x,2.45,p.z,.072,4.9,.072)
 p.flag=new T.Mesh(new T.BoxGeometry(1.41,.84,.042),new T.MeshBasicMaterial());p.flag.position.set(p.x+.7,4.33,p.z);scene.add(p.flag)
 p.ring=new T.Mesh(new T.RingGeometry(5.41,5.51,64),p.flag.material);p.ring.rotation.x=-Math.PI/2;p.ring.position.set(p.x,.047,p.z);scene.add(p.ring)
 }
 scene.add(pole.mesh())
 scene.add(new T.HemisphereLight(metro?0xc0e4ff:0xd9edff,metro?0x73768d:0x9e9aa1,metro?1.69:1.64))
 let sun=new T.DirectionalLight(city?0xffc390:0xffefe0,metro?.8:2.03)
 sun.position.set(-46,71,-37);sun.castShadow=!metro
 Object.assign(sun.shadow.camera,{left:-76,right:76,top:76,bottom:-76,near:1,far:215})
 sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.049;sun.shadow.bias=-.00021
 scene.add(sun)
 if(metro)for(let s of [-1,1]){let l=new T.PointLight(0xff832e,125,18);l.position.set(13*s,4.5,7*s);scene.add(l)}
}
