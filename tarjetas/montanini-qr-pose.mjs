// Homography of the unchanged QR's 33 data modules (41 including 4 quiet each side).
// Physical front card 83x108mm, QR outer 25mm. Camera intrinsics approximate: no browser calibration API.
export const QR_URL='https://colombiabarrista.com.co/tarjetas/montanini-ar';
export const QR_SIDE=.025*33/41, MODEL_WIDTH=.075, CARD_CENTER_Z=-.0129;
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const mul=(a,s)=>a.map(v=>v*s),add=(...a)=>a[0].map((_,i)=>a.reduce((s,v)=>s+v[i],0)),len=a=>Math.hypot(...a);
function solve(A,b){let m=A.map((r,i)=>[...r,b[i]]);for(let i=0;i<b.length;i++){let j=i;for(let k=i+1;k<b.length;k++)if(Math.abs(m[k][i])>Math.abs(m[j][i]))j=k;[m[i],m[j]]=[m[j],m[i]];let d=m[i][i];if(Math.abs(d)<1e-12)return null;m[i]=m[i].map(v=>v/d);for(let k=0;k<b.length;k++){if(k===i)continue;d=m[k][i];m[k]=m[k].map((v,l)=>v-d*m[i][l]);}}return m.map(r=>r.at(-1))}
export function projectMatrix(corners,w,h){
 if(!Array.isArray(corners)||corners.length!==4||!corners.every(p=>p.length===2&&p.every(Number.isFinite))||!(w>0&&h>0))return null;
 let area=0;for(let i=0;i<4;i++){const p=corners[i],q=corners[(i+1)%4];area+=p[0]*q[1]-p[1]*q[0];if(len([q[0]-p[0],q[1]-p[1]])<40)return null;}if(area<1800)return null;
 // Reject degenerate, mirrored, or self-crossing quadrilaterals.
 for(let i=0;i<4;i++){let a=corners[i],b=corners[(i+1)%4],c=corners[(i+2)%4];if((b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0])<=0)return null;}
 const f=.5*Math.max(w,h)/Math.tan(Math.PI/6),cx=w/2,cy=h/2,s=QR_SIDE/2;
 const xy=[[-s,-s],[s,-s],[s,s],[-s,s]],A=[],b=[];
 for(let i=0;i<4;i++){const [x,z]=xy[i],u=(corners[i][0]-cx)/f,v=(corners[i][1]-cy)/f;A.push([x,z,1,0,0,0,-u*x,-u*z],[0,0,0,x,z,1,-v*x,-v*z]);b.push(u,v);}
 const H=solve(A,b);if(!H)return null;
 let X=[H[0],H[3],H[6]],Z=[H[1],H[4],H[7]],T=[H[2],H[5],1];
 const nx=len(X),nz=len(Z),n=(nx+nz)/2;if(!Number.isFinite(n)||n<.001||Math.abs(dot(X,Z)/(nx*nz))>.35||nx/nz<.65||nx/nz>1.55)return null;
 X=mul(X,1/n);Z=mul(Z,1/n);T=mul(T,1/n);let N=cross(X,Z);N=mul(N,-1/len(N));
 // Plane columns are retained from the exact H so corners reproject exactly; normal uses calibrated approximation.
 if(T[2]<=0||T[2]>.8||T[2]<.035||dot(N,T)>=0)return null;
 const k=MODEL_WIDTH/.89280004,origin=add(T,mul(Z,CARD_CENTER_Z));
 const near=.008,far=3;
 const clip=(v,point=false)=>[2*f/w*v[0],-2*f/h*v[1],(far+near)/(far-near)*v[2]-(point?2*near*far/(far-near):0),v[2]];
 const matrix=new Float32Array([...clip(mul(X,k)),...clip(mul(N,k)),...clip(mul(Z,k)),...clip(origin,true)]);
 return {matrix,qrCenter:T,plane:{X,Z,N,T},f,physical:true};
}
export function fromDetection(result,w,h){if(result?.data!==QR_URL)return null;const l=result.location;if(!l)return null;return projectMatrix([l.topLeftCorner,l.topRightCorner,l.bottomRightCorner,l.bottomLeftCorner].map(p=>[p.x,p.y]),w,h)}
export function project(m,x,y,z,w,h){const q=[x,y,z,1],v=[0,1,2,3].map(i=>q.reduce((n,a,j)=>n+a*m[j*4+i],0));return [(1+v[0]/v[3])*w/2,(1-v[1]/v[3])*h/2,v[2]/v[3]];}

// User transform is on the estimated plane only; base marker pose remains unchanged.
export const defaultManipulation=()=>({x:0,z:0,yaw:0,scale:1});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function boundedManipulation(v){return {x:clamp(Number.isFinite(v.x)?v.x:0,-.8,.8),z:clamp(Number.isFinite(v.z)?v.z:0,-.8,.8),yaw:Math.atan2(Math.sin(Number.isFinite(v.yaw)?v.yaw:0),Math.cos(Number.isFinite(v.yaw)?v.yaw:0)),scale:clamp(Number.isFinite(v.scale)?v.scale:1,.5,2.5)}}
export function manipulate(base,raw){const {x,z,yaw,scale}=boundedManipulation(raw),c=Math.cos(yaw)*scale,s=Math.sin(yaw)*scale;const transform=[c,0,-s,0,0,scale,0,0,s,0,c,0,x,0,z,1],out=new Float32Array(16);for(let col=0;col<4;col++)for(let row=0;row<4;row++)for(let k=0;k<4;k++)out[col*4+row]+=base[k*4+row]*transform[col*4+k];return out;}
export function dragPlane(base,raw,dx,dy,w,h){const v=boundedManipulation(raw),step=.04,p=project(base,v.x,0,v.z,w,h),px=project(base,v.x+step,0,v.z,w,h),pz=project(base,v.x,0,v.z+step,w,h),a=(px[0]-p[0])/step,b=(pz[0]-p[0])/step,c=(px[1]-p[1])/step,d=(pz[1]-p[1])/step,det=a*d-b*c;if(!Number.isFinite(det)||Math.abs(det)<5)return v;return boundedManipulation({...v,x:v.x+(d*dx-b*dy)/det,z:v.z+(-c*dx+a*dy)/det});}
