(() => {
  'use strict';
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)), wrap=(n,m)=>(n%m+m)%m;
  const tau=2*Math.PI;
  const pieces=[
    {name:'Cuero cosido', epoch:'Taller · cuero y cordón',palette:[[142,76,37],[165,94,51],[112,55,32],[191,115,61]], line:[54,28,19],
     detail:'Gajos de cuero, puntadas y cordón. Una interpretación artesanal de los balones de cuero, no una réplica histórica.'},
    {name:'Bicolor clásico', epoch:'Tribuna · blanco y carbón',palette:[[219,210,182],[26,33,42]],line:[63,61,55],
     detail:'Doce centros pentagonales oscuros y veinte claros. Recreación geométrica del patrón de blanco y negro, sin marca.'},
    {name:'Curvas de la cancha', epoch:'Cancha · verde menta y azul',palette:[[26,54,78],[63,195,156],[222,243,210]],line:[25,45,59],
     detail:'Bandas asimétricas de color sobre una esfera. Geometría contemporánea original, sin diseño ni emblemas comerciales.'}
  ];
  function normalize(v){const m=Math.hypot(...v);return v.map(n=>n/m);}
  const vertices=[], g=(1+Math.sqrt(5))/2;
  for(const a of [-1,1])for(const b of [-g,g])vertices.push([0,a,b],[a,b,0],[b,0,a]);
  const centers=vertices.map(v=>[...normalize(v),1]);
  for(let i=0;i<vertices.length;i++)for(let j=i+1;j<vertices.length;j++)for(let k=j+1;k<vertices.length;k++){
    const pp=[vertices[i],vertices[j],vertices[k]];
    const near=(a,b)=>Math.abs(Math.hypot(...a.map((x,n)=>x-b[n]))-2)<0.001;
    if(near(pp[0],pp[1])&&near(pp[1],pp[2])&&near(pp[2],pp[0])){
      centers.push([...normalize(pp[0].map((_,n)=>pp[0][n]+pp[1][n]+pp[2][n])),0]);
    }
  }
  function surface(i,x,y,z){
    const theta=Math.atan2(z,x);
    if(i===0){
      const stripe=wrap(theta/tau*8,8), phase=wrap(stripe,1), seam=Math.min(phase,1-phase);
      const lace=(Math.abs(theta-1.59)<.20&&Math.abs(y-.11)<.23);
      if(lace){
        if(Math.abs(theta-1.59)<.024)return [3,.9,false];
        if(Math.abs(theta-1.59)<.15&&Math.abs(wrap((y-.073)*19,1)-.5)<.14)return [3,.08,true];
      }
      return [Math.floor(stripe)%4,clamp(.9-seam*40,0,.95),false];
    }
    if(i===1){
      let best=-2, next=-2, tone=0;
      for(const [a,b,c,t] of centers){
        const score=a*x+b*y+c*z;
        if(score>best){next=best;best=score;tone=t;}
        else if(score>next){next=score;}
      }
      return [tone,clamp(.86-(best-next)*90,0,.85),false];
    }
    const f=Math.sin(3*theta+3*y)+.38*Math.sin(6*y-2*theta);
    const t=f>.57?2:f>-.36?1:0;
    const seam=Math.min(Math.abs(f-.57),Math.abs(f+.36));
    return [t,clamp(.76-seam*31,0,.76),false];
  }
  for(const root of document.querySelectorAll('[data-cbi]')){
    const canvas=root.querySelector('canvas');
    const figure=root.querySelector('[data-cbi-figure]');
    const caption=root.querySelector('[data-cbi-caption]');
    const desc=root.querySelector('[data-cbi-description]');
    const options=[...root.querySelectorAll('[data-cbi-pick]')];
    const controls=root.querySelector('[data-cbi-tools]');
    const hint=root.querySelector('[data-cbi-hint]');
    let ctx; 
    try{ctx=canvas?.getContext('2d');}catch{continue;}
    if(!ctx||!figure||!caption||!desc||!controls||!hint||options.length!==pieces.length)continue;
    let index=0, yaw=.35,pitch=-.10,frame=0, start=null;
    const size=canvas.width,radius=size*.41, center=size*.5;
    const image=ctx.createImageData(size,size), normals=[];
    for(let py=0;py<size;py++)for(let px=0;px<size;px++){
      const x=(px+.5-center)/radius,y=(center-py-.5)/radius,d=x*x+y*y;
      if(d>=1)continue;
      normals.push([(py*size+px)*4,x,y,Math.sqrt(1-d),clamp((1-Math.sqrt(d))*radius,0,1)*255]);
    }
    function draw(){
      frame=0;
      const cy=Math.cos(yaw),sy=Math.sin(yaw),cx=Math.cos(pitch),sx=Math.sin(pitch);
      const data=image.data,m=pieces[index];
      for(const [p,nx,ny,nz,a] of normals){
        const yp=cx*ny-sx*nz,zp=sx*ny+cx*nz, x=cy*nx+sy*zp,z=cy*zp-sy*nx;
        const [t,seam,lace]=surface(index,x,yp,z), rgb=lace?[229,191,131]:m.palette[t];
        const diffuse=.68+.39*Math.max(0,-.50*nx+.40*ny+.70*nz);
        const shine=Math.pow(Math.max(0,-.36*nx+.32*ny+.88*nz),26)*(index===0?17:34);
        const grain=(Math.sin(x*185+yp*219+z*221)*Math.sin(yp*437))*2.2;
        for(let c=0;c<3;c++)data[p+c]=(rgb[c]*(1-seam)+m.line[c]*seam)*diffuse+shine+grain;
        data[p+3]=a;
      }
      ctx.putImageData(image,0,0);
    }
    function schedule(){if(!frame)frame=requestAnimationFrame(draw);}
    function select(i){
      index=i;
      options.forEach((b,k)=>b.setAttribute('aria-pressed',String(k===index)));
      caption.textContent=pieces[i].epoch+' / '+pieces[i].name;
      desc.textContent=pieces[i].detail;
      figure.setAttribute('aria-label','Modelo 3D interactivo: '+pieces[i].name);
      yaw=.35;pitch=-.10;schedule();
    }
    try{draw();}catch{continue;}
    canvas.hidden=false;
    figure.classList.add('cbi-live');
    figure.tabIndex=0;
    controls.hidden=false;
    hint.hidden=false;
    options.forEach((b,i)=>b.addEventListener('click',()=>select(i)));
    controls.querySelectorAll('[data-cbi-turn]').forEach(b=>b.addEventListener('click',()=>{
      const d=b.dataset.cbiTurn;
      if(d==='left')yaw-=.28;
      if(d==='right')yaw+=.28;
      if(d==='up')pitch=clamp(pitch-.23,-1.25,1.25);
      if(d==='down')pitch=clamp(pitch+.23,-1.25,1.25);
      if(d==='reset'){yaw=.35;pitch=-.10;}
      schedule();
    }));
    figure.addEventListener('keydown',e=>{
      const dir={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down',Home:'reset'}[e.key];
      if(dir&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&e.target===figure){
        e.preventDefault();controls.querySelector('[data-cbi-turn="'+dir+'"]')?.click();
      }
    });
    figure.addEventListener('pointerdown',e=>{
      if(e.button!==0||start||e.pointerType==='touch')return;
      start={id:e.pointerId,x:e.clientX,y:e.clientY};
      figure.setPointerCapture?.(e.pointerId);
    });
    figure.addEventListener('pointermove',e=>{
      if(start?.id!==e.pointerId)return;
      yaw+=(e.clientX-start.x)*.012;
      pitch=clamp(pitch+(e.clientY-start.y)*.008,-1.25,1.25);
      start.x=e.clientX;start.y=e.clientY;schedule();
    });
    function clear(e){if(start?.id===e.pointerId)start=null;}
    figure.addEventListener('pointerup',clear);
    figure.addEventListener('pointercancel',clear);
    figure.addEventListener('lostpointercapture',clear);
    select(0);
  }
})();