import * as T from 'three'
import {skins} from './game.js'
const unit=new T.BoxGeometry(),round=new T.SphereGeometry(.5,10,7),tube=new T.CylinderGeometry(.5,.5,1,12),cone=new T.CylinderGeometry(.05,.5,1,8)
const black=0x141c22,steel=0x65727b,carbon=0x262f36,pale=0xd4e2eb,amber=0xff7224
const defaultMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:.65,metalness:.18})
const temp=new T.Object3D(),v=new T.Vector3(),n=new T.Vector3(),col=new T.Color(),normal=new T.Matrix3()
// Bake rigid parts into a single draw call per articulated group.
export class Batch{
 constructor(){this.pos=[];this.norm=[];this.tint=[];this.uv=[];this.indices=[]}
 part(shape,color,x,y,z,w,h,d,rx=0,ry=0,rz=0){
 temp.position.set(x,y,z);temp.rotation.set(rx,ry,rz);temp.scale.set(w,h,d);temp.updateMatrix()
 normal.getNormalMatrix(temp.matrix);col.set(color)
 const {position,normal:ns}=shape.attributes,start=this.pos.length/3
 for(let i=0;i<position.count;i++){
 v.fromBufferAttribute(position,i).applyMatrix4(temp.matrix);n.fromBufferAttribute(ns,i).applyMatrix3(normal).normalize()
 this.pos.push(v.x,v.y,v.z);this.norm.push(n.x,n.y,n.z);this.tint.push(col.r,col.g,col.b)
 this.uv.push((Math.abs(n.x)>.7?v.z:v.x)*.24,(Math.abs(n.y)>.7?v.z:v.y)*.24)
 }
 for(let i of shape.index.array)this.indices.push(start+i)
 return this
 }
 box(...args){return this.part(unit,...args)}
 ball(...args){return this.part(round,...args)}
 cyl(...args){return this.part(tube,...args)}
 cone(...args){return this.part(cone,...args)}
 mesh(material=defaultMaterial){
 let g=new T.BufferGeometry()
 for(let [key,data,size] of [['position',this.pos,3],['normal',this.norm,3],['color',this.tint,3],['uv',this.uv,2]])g.setAttribute(key,new T.Float32BufferAttribute(data,size))
 g.setIndex(this.indices);return new T.Mesh(g,material)
 }
}
export function soldier(id,color,team=0){
 let obj=new T.Group(),b=new Batch(),cloth=id===3?color:[0x506365,0x444854,0x879597][id],vest=id===3?carbon:0x303d42,light=team?0xff471e:0x36cdff
 let w=id===1?.59:.49
 b.ball(cloth,0,1.14,0,w,.78,.34).box(vest,0,1.23,0,w,.51,.36)
 b.box(black,0,.92,0,.46,.085,.37).box(cloth,0,.82,0,.43,.18,.31)
 b.box(black,0,1.2,.22,.38,.55,.18).box(cloth,0,1.21,.32,.34,.44,.09)
 b.cyl(black,0,1.56,0,.22,.32,.22).ball(black,0,1.665,-.018,.33,.41,.35)
 b.ball(cloth,0,1.775,.005,.402,.285,.44).box(vest,0,1.784,-.2,.295,.052,.09)
 b.ball(id===3?color:amber,0,1.69,-.15,.324,.115,.138)
 b.box(black,0,1.59,-.163,.165,.11,.08,.23)
 if(id===1)b.box(steel,0,1.565,-.195,.17,.08,.055)
 if(id===2)b.ball(cloth,0,1.53,.1,.45,.34,.38)
 if(id===3)b.box(light,0,1.8,-.25,.12,.02,.02)
 for(let i=-1;i<=1;i++)b.box(cloth,i*.137,1.14,-.207,.116,.19,.09).box(black,i*.137,1.18,-.251,.11,.022,.018)
 for(let s of [-1,1]){
 b.box(black,s*.154,1.31,-.2,.064,.305,.05,0,0,-s*.21)
 b.ball(vest,s*.185,1.67,0,.069,.17,.16)
 b.ball(cloth,s*(w/2+.033),1.32,-.05,.212,.31,.248)
 b.box(light,s*(w/2+.112),1.34,-.063,.045,.055,.15)
 b.ball(cloth,s*.206,1.205,-.29,.17,.19,.48,-.35,s*.25)
 b.ball(black,s*.115,1.29,-.47,.16,.17,.18)
 }
 b.box(black,.1,1.365,-.36,.137,.134,.67).box(steel,.1,1.4,-.61,.12,.09,.26).cyl(black,.1,1.38,-.84,.069,.35,.069,Math.PI/2)
 b.box(black,.1,1.47,-.37,.09,.088,.14)
 obj.add(b.mesh());obj.legs=[]
 for(let s of [-1,1]){
 let l=new Batch().ball(cloth,0,-.226,0,.227,.54,.25).box(cloth,s*.068,-.21,0,.14,.21,.23).ball(cloth,0,-.59,.01,.192,.44,.199).box(vest,0,-.46,-.076,.177,.17,.11).box(black,0,-.757,-.03,.185,.21,.283).mesh()
 l.position.set(s*.134,.855,s*.063);obj.add(l);obj.legs.push(l)
 }
 return obj
}
export function weapon(id,skin,blade,glove,arms=true,knifeType=0){
 let b=new Batch(),paint=skins[id===3?blade:skin][1],accent=skin===0?amber:paint
 if(id===3){
 b.cyl(black,0,0,.03,.046,.2,.046,Math.PI/2)
 for(let i=0;i<8;i++)b.cyl(steel,0,0,-.048+i*.022,.048,.006,.048,Math.PI/2)
 b.box(carbon,0,0,-.077,.036,.105,.023)
 let len=knifeType?.18:.28
 for(let i=0;i<26;i++){
 const t=i/26,y=knifeType?.096*t*t:.015*t*t
 b.box(paint,0,y,-.09-len*t,.013,.067*(1-t*t),len/24)
 b.box(pale,0,y-.031*(1-t*t),-.09-len*t,.015,.006,len/24)
 if(i<11&&i%2===0)b.box(black,0,y+.031,-.09-len*t,.016,.009,.006)
 }
 }else{
 let len=[.36,.24,.49][id]
 b.box(carbon,0,-.01,.162,.09,.122,.31).box(paint,0,.012,.09,.103,.096,.27)
 b.box(black,0,-.073,-.02,.067,.21,.104,.18).box(paint,0,-.15,-.026,.071,.072,.107,.18)
 b.box(black,0,.012,-len/2,.081,.099,len).box(paint,0,.01,-len/2,.092,.081,len-.022)
 b.cyl(steel,0,.009,-len-.065,.042,.16,.042,Math.PI/2)
 b.cyl(black,0,.009,-len-.151,.058,.143,.058,Math.PI/2)
 for(let i=0;i<5;i++)b.cyl(carbon,0,.009,-len-.093-i*.022,.061,.008,.061,Math.PI/2)
 b.box(black,0,.066,.123-len/2,.072,.016,len+.24)
 for(let i=0;i<(len+.225)/.017;i++)b.box(steel,0,.076,.222-i*.017,.069,.009,.011)
 for(let s of [-1,1]){
 b.box(black,s*.052,.01,.107,.009,.034,.152)
 b.box(steel,s*.054,.012,.1,.013,.012,.129)
 for(let i=0;i<len/.032-1;i++)b.box(black,s*.046,.016,-.025-i*.032,.008,.034,.015,.28)
 for(let i=0;i<4;i++)b.box(accent,s*.053,.02,.16+i*.014,.005,.061,.006,-.34)
 for(let i=0;i<3;i++)b.cyl(steel,s*.054,-.02,.03+i*.072,.012,.01,.012,0,0,Math.PI/2)
 }
 b.box(carbon,0,.09,.1,.098,.03,.121)
 b.box(black,0,.015,.239,.102,.107,.03).box(steel,0,.036,.256,.077,.022,.008)
 // Open optic around the camera's aim line
 const count=id===2?20:8,rad=id===2?.049:.044
 for(let i=0;i<count;i++){
 let a=i*2*Math.PI/count
 b.box(carbon,Math.cos(a)*rad,.144+Math.sin(a)*rad,.118,.012,rad*6.6/count,id===2?.145:.058,0,0,a)
 b.box(steel,Math.cos(a)*rad,.144+Math.sin(a)*rad,id===2?.19:.146,.009,rad*6.6/count,.004,0,0,a)
 }
 b.cyl(black,.058,.138,.119,.036,.025,.036,0,0,Math.PI/2)
 b.box(amber,0,.096,.163,.024,.004,.003)
 }
 if(arms){
 for(let side of id===3?[1]:[-1,1]){
 let x=side<0?-.064:.035,z=side<0?-.128:.112,y=id===3?-.026:-.072
 b.ball(black,x,y,z,.139,.141,.184).ball(glove,x+side*.033,y-.018,z+.024,.106,.12,.16)
 for(let i=0;i<4;i++)b.ball(carbon,x-side*.045,y+.036,z-.059+i*.03,.082,.077,.033)
 b.cyl(black,x+side*.047,y-.051,z+.093,.151,.058,.153,1.12,side*.54)
 b.cyl(glove,x+side*.171,y-.123,z+.26,.168,.423,.172,1.18,side*.59)
 for(let i=0;i<4;i++)b.cyl(carbon,x+side*(.067+i*.016),y-.058-i*.009,z+.117+i*.024,.171,.012,.169,1.18,side*.59)
 }
 }
 return b.mesh()
}
export function vehicle(id,team){
 const b=new Batch(),body=team?0x796351:0x566967,trim=team?0xff5221:0x59d7fd,glass=0x173445
 if(id===2){
 b.ball(steel,0,0,0,1.57,1.24,8).ball(glass,0,.42,-1.7,.98,.79,2.38)
 for(let s of [-1,1]){
 b.box(body,s*.79,-.08,.61,.77,.73,4.52).cyl(black,s*.79,-.066,2.91,.73,.6,.73,Math.PI/2).cyl(amber,s*.79,-.066,3.21,.54,.044,.54,Math.PI/2)
 for(let i=0;i<22;i++)b.box(i===19?trim:steel,s*(.63+i*.15),.01,-.65+i*.109,.165,.152,3.97-i*.155)
 b.box(carbon,s*1.04,.78,2.28,.116,1.85,1.26,.55,0,-s*.36)
 b.box(steel,s*1.27,0,2.86,2.12,.126,1.09,0,-s*.46)
 }
 }else if(id===5){
 b.ball(body,0,0,0,2,2.25,4.6).ball(glass,0,.33,-1.09,1.89,1.52,2.58)
 b.cyl(black,0,1.29,0,.21,.74,.21).box(body,0,.18,3.13,.37,.45,4,.13)
 b.box(body,0,.8,4.94,.18,1.63,.67,.42)
 for(let s of [-1,1])b.box(black,s*.83,-1.19,0,.114,.117,3.5).box(steel,s*.72,-.99,0,.11,.66,.11,0,0,s*.35).box(body,s*1.28,-.38,0,1.16,.19,.81).cyl(carbon,s*1.63,-.44,-.1,.45,1.67,.45,Math.PI/2)
 }else{
 let small=id===6,light=small||id===3,w=small?1:light?1.82:2.55,len=small?2:light?3.2:4.15
 b.box(body,0,.75,0,w,.67,len).box(black,0,.49,0,w+.08,.28,len+.09)
 if(light){
 b.box(carbon,0,1.09,0,w*.85,.35,len*.46)
 b.ball(black,0,1.37,.034,.52,.65,.36).ball(body,0,1.78,-.056,.385,.39,.39)
 if(!small)b.box(body,0,1.96,0,w,.13,1.74).box(glass,0,1.49,-.77,w-.08,.77,.098,.29)
 }else{
 b.box(body,0,1.21,0,w-.25,.36,len-.23).box(carbon,0,1.52,0,1.82,.33,1.89)
 b.box(body,0,1.77,0,2.08,.49,2.03).box(black,-.31,2,.22,.65,.17,.48)
 b.cyl(steel,0,1.82,-1.91,id===1?.235:.129,2.77,id===1?.235:.129,Math.PI/2)
 b.cyl(black,0,1.82,-3.22,.25,.58,.25,Math.PI/2)
 b.cyl(black,.82,2.24,.72,.027,1.12,.027)
 }
 for(let s of [-1,1]){
 b.box(pale,s*w*.352,.87,-len/2,.24,.135,.066).box(trim,s*w*.35,.87,len/2,.28,.16,.07)
 if(id===1)b.box(black,s*1.31,.53,0,.55,.97,4.27)
 let wheels=id===1?6:id===4?4:2
 for(let i=0;i<wheels;i++){
 let z=(len-.85)*(i/(wheels-1)-.5)
 b.cyl(black,s*w*.526,.447,z,.912,.49,.912,0,0,Math.PI/2).cyl(body,s*(w*.526+.25),.447,z,.574,.062,.574,0,0,Math.PI/2).cyl(carbon,s*(w*.526+.29),.447,z,.28,.041,.28,0,0,Math.PI/2)
 }
 if(!light)for(let i=0;i<6;i++)b.box(body,s*1.314,1.083,-1.671+i*.667,.41,.4,.62)
 }
 b.cyl(black,0,light?1.38:2,-1,.1,1.71,.1,Math.PI/2)
 }
 let obj=b.mesh()
 if(id===5){obj.rotor=new Batch().box(black,0,0,0,9,.044,.25).box(carbon,0,0,0,.25,.044,9).mesh();obj.rotor.position.y=1.67;obj.add(obj.rotor)}
 return obj
}
