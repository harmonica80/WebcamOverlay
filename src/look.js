// WebcamOverlay 0.3.8. Local coordinates follow the eye line. Widths are
// fractions of the detected face, so portrait and landscape cameras share art.
(() => {
  const {min,max,sin,cos,PI}=Math, tau=PI*2, clamp=x=>min(1,max(0,x));
  const sheets={},stage=new Image();
  stage.src='assets/look-stage.png';
  const ready=Promise.all(['body','fun','face'].map(async key=>{
    const img=new Image(); img.src='assets/look-'+key+'.png'; await img.decode();
    const a=document.createElement('canvas'); a.width=a.height=1254;
    const c=a.getContext('2d'); c.drawImage(img,0,0);
    const pixels=c.getImageData(0,0,1254,1254), d=pixels.data;
    for(let i=3;i<d.length;i+=4){
      // The reaction sheet has a translucent studio backdrop. Lenses need
      // more transmission than frames to keep the eyes visible.
      if(key==='fun') d[i]=(d[i]-188)*4.3;
      else if(key==='face' && i>520*5016 && i<725*5016 && (i/4%1254)>420){
        d[i]=d[i]>225?d[i]:d[i]*.44;
      } else d[i]=(d[i]-18)*1.09;
    }
    c.putImageData(pixels,0,0);sheets[key]=a;
  }).concat(stage.decode()));
  ready.catch(err=>console.warn('AR artwork unavailable; using local vector fallback',err));
  const frames={
    bowtie:['body',9,84,401,257],scarf:['body',437,8,392,405],medal:['body',896,0,293,415],
    tie:['body',150,418,124,414],lei:['body',419,418,412,407],sash:['body',973,418,145,409],
    wing:['body',0,833,416,419],bird:['body',426,838,392,408],dragon:['body',824,837,430,411],
    doll:['fun',90,4,238,409],fire:['fun',421,16,407,347],cloud:['fun',836,39,416,324],
    dizzy:['fun',22,431,374,368],heartring:['fun',421,450,410,355],bulb:['fun',916,420,261,406],
    steam:['fun',2,868,413,319],drop:['fun',472,838,303,410],quiet:['fun',836,849,417,370],
    mask:['face',22,80,375,296],shades:['face',420,133,414,162],mustache:['face',843,133,404,153],
    clown:['face',49,469,322,327],heartglasses:['face',418,522,418,208],round:['face',842,523,406,184],
    pirate:['face',12,895,389,323],pig:['face',425,882,406,335],groucho:['face',841,865,410,364]
  };
  function put(c,id,x,y,w,h,rotation=0){
    const [key,sx,sy,sw,sh]=frames[id];
    if(!sheets[key])return;
    c.save();c.translate(x,y);c.rotate(rotation);
    c.drawImage(sheets[key],sx,sy,sw,sh,-w/2,-h/2,w,h);c.restore();
  }
  function line(c,color,width,...pts){
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();
    for(let i=0;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);
    c.stroke();
  }
  function glow(c,x,y,r,color){
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');c.fillStyle=g;
    c.fillRect(x-r,y-r,r*2,r*2);
  }
  function shine(c,x,y,r){
    glow(c,x,y,r,'#ffde71c0');
    c.fillStyle='white';c.beginPath();
    for(let i=0;i<8;i++){
      const a=i*PI/4,s=i%2?r*.09:r;c.lineTo(x+s*cos(a),y+s*sin(a));
    }
    c.fill();
  }
  function face(c,g,id){
    const {e0,e1,nose,m0,m1,eyeGap,size,off,w,h}=g;
    const x=(e0[0]+e1[0])/2,y=(e0[1]+e1[1])/2+off,s=eyeGap*size;
    const nx=nose[0],ny=nose[1]+off;
    const mouth=(m0[1]+m1[1])/2+off;
    if(id==='mask'){
      for(const side of [-1,1])line(c,'#cceafa',s*.035,nx+side*s*.88,ny+s*.16,side*w*.56,y+s*.13);
      put(c,id,nx,ny+s*.56,s*1.92,s*1.39);
    }else if(id==='shades'||id==='heartglasses'||id==='round'){
      const width=s*(id==='shades'?2.24:id==='round'?1.94:2.05);
      const height=s*(id==='shades'?.83:id==='round'?.89:.96);
      for(const side of [-1,1])line(c,id==='round'?'#886747':id==='shades'?'#14151a':'#c91e40',s*(id==='round'?.022:.053),x+side*width*.47,y-height*.11,side*w*.56,y-height*.2);
      put(c,id,x,y+height*.05,width,height);
    }else if(id==='mustache'){
      put(c,id,nx,ny+(mouth-ny)*.64,s*1.65,s*.55);
    }else if(id==='clown')put(c,id,nx,ny,s*.57,s*.57);
    else if(id==='pig')put(c,id,nx,ny,s*.88,s*.68);
    else if(id==='groucho'){
      put(c,id,x,y+.22*s,2.09*s,1.92*s);
      c.save();c.translate(x,y);c.scale(s,s);
      const rubber=c.createRadialGradient(-.09,.32,.02,0,.28,.49);
      rubber.addColorStop(0,'#fff0ca');rubber.addColorStop(.52,'#ffbd93');rubber.addColorStop(1,'#963c27');
      c.fillStyle=rubber;c.shadowColor='#290907aa';
      c.beginPath();c.moveTo(0,-.11);c.bezierCurveTo(-.14,-.11,-.19,.27,-.31,.43);
      c.bezierCurveTo(-.48,.75,-.2,.72,0,.67);c.bezierCurveTo(.32,.75,.44,.61,.29,.39);
      c.quadraticCurveTo(.12,-.11,0,-.11);c.fill();c.restore();
    }
    else if(id==='pirate'){
      line(c,'#231d1a',s*.091,-w*.58,y-.18*s,e0[0],y,e1[0]+.39*s,y-.64*s);
      put(c,id,e0[0],y+.08*s,s*1.04,s*.87,-.17);
    }else if(id==='blush'){
      for(const side of [-1,1]){
        c.save();c.translate(x+side*eyeGap*.72,y+eyeGap*.48);c.scale(1,.67);
        glow(c,0,0,s*.48,'#ff5879ba');c.restore();
        for(let j=-1;j<=1;j++){
          const bx=x+side*eyeGap*.72+j*s*.109,by=y+eyeGap*.48;
          line(c,'#fff6e5cb',s*.025,bx-.046*s,by+.069*s,bx+.046*s,by-.069*s);
        }
      }
    }else if(id==='whiskers'){
      c.save();c.translate(nx,ny);c.scale(s,s);c.fillStyle='#ed96a8';c.beginPath();
      c.moveTo(-.14,-.025);c.bezierCurveTo(-.16,-.12,.16,-.12,.14,-.025);
      c.quadraticCurveTo(0,.22,-.14,-.025);c.fill();
      for(const side of [-1,1]){
        for(let i=-1;i<=1;i++){
          c.strokeStyle='#201b1c';c.lineWidth=.022;c.beginPath();c.moveTo(side*.39,.065+i*.089);
          c.quadraticCurveTo(side*.78,i*.21,side*1.35,.097+i*.31);c.stroke();
        }
      }c.restore();
    }else if(id==='starframes'){
      line(c,'#b87a12',s*.056,e0[0]+s*.32,y,e1[0]-s*.32,y);
      for(const [ex] of [e0,e1]){
        const star=new Path2D();
        for(let j=0;j<10;j++){
          const a=j*PI/5,r=s*(j%2?.305:.538);
          star.lineTo(ex+r*sin(a),y-r*cos(a));
        }
        star.closePath();
        for(const [color,width] of [['#643317',.082],['#ffcb45',.057],['#fff1a5',.017]]){
          c.lineWidth=width*s;c.strokeStyle=color;c.stroke(star);
        }
      }
      for(const side of [-1,1])shine(c,x+side*1.21*s,y+side*.34*s,s*(.12+.09*sin(g.now/210+side)));
    }else return false;
    return true;
  }
  function body(c,g,id,mirror){
    const {u,h,w,off,now}=g,t=now/1000;
    c.rotate(-g.angle*.78);
    const room=c.canvas.height-g.cy,neck=.72*h+off;
    if(id==='bowtie')put(c,id,0,neck+.063*h,u*.8,u*.484);
    else if(id==='scarf')put(c,id,0,neck+.43*u,u*1.83,u*1.66);
    else if(id==='tie'){
      for(const side of [-1,1]){
        c.save();c.translate(0,neck);c.scale(side*u,u);
        const fold=c.createLinearGradient(.03,0,.42,-.22);
        fold.addColorStop(0,'#acaebb');fold.addColorStop(.44,'#fff');fold.addColorStop(1,'#d6d7db');
        c.fillStyle=fold;c.shadowColor='#20181a91';
        c.beginPath();c.moveTo(0,-.076);c.quadraticCurveTo(.29,-.13,.375,-.3);
        c.lineTo(.41,-.035);c.lineTo(.233,.198);c.closePath();c.fill();c.restore();
      }
      put(c,id,0,neck+.67*u,u*.433,u*1.5);
    }
    else if(id==='lei')put(c,id,0,neck+.325*u,u*1.78,u*1.56);
    else if(id==='medal'){
      const height=min(1.31*u,max(.7*u,room-h*.515));
      for(const side of [-1,1]){
        c.save();c.translate(0,h*.52+off);c.scale(side*u,u);
        c.fillStyle='#132f91';c.beginPath();c.moveTo(.186,.025);c.lineTo(.318,-.13);
        c.lineTo(.361,-.062);c.lineTo(.36,.025);c.closePath();c.fill();c.restore();
      }
      put(c,id,0,h*.52+off+height*.5,u*.91,height);
      shine(c,.255*u,h*.52+off+height*.637,.16*u*(.68+.29*sin(5*t)));
    }else if(id==='sash'){
      // Correct the orientation of the whole ribbon before typesetting.
      if(mirror)c.scale(-1,1);
      const x=-w*.96,y=h*.56+off,len=min(2.75*u,max(1.54*u,(room-y)*1.72));
      const a=-.844;
      c.translate(x,y);c.rotate(a);put(c,id,0,len*.5,u*.59,len);
      c.font='900 '+min(.33*u,len*.168)+'px '+(self.I18n?.fontFamily||'"Microsoft JhengHei"');c.textAlign='center';c.textBaseline='middle';
      c.shadowColor='#6b2102';c.shadowOffsetY=1.5;c.fillStyle='#fff198';
      [...(self.I18n?I18n.t('今日主角'):'今日主角')].forEach((ch,i)=>{c.save();c.translate(0,len*(.246+i*.165));c.rotate(-a*.78);c.fillText(ch,0,0);c.restore()});
    }else if(id==='bird'||id==='dragon'){
      const side=g.cx+1.36*w>c.canvas.width&&g.cx>c.canvas.width*.5?-1:1;
      c.scale(side,1);
      if(id==='bird'){
        const fly=(1-clamp(g.age/750))**3+clamp(1-g.remaining/580)**2;
        const hop=max(0,sin(t*3.7))**16;
        const x=1.03*w+fly*c.canvas.width,y=.712*h+off-u*(.081*hop+fly*.85);
        const chirp=(g.age%3500)>1040&&(g.age%3500)<1920;
        c.save();c.translate(x,y);c.scale(u,u);
        c.fillStyle='#2d160948';c.beginPath();c.ellipse(0,0,.227,.033,0,0,tau);c.fill();c.restore();
        put(c,chirp?'bird':'quiet',x,y-u*.306,.66*u,.64*u,.04*sin(4*t));
        if(chirp)for(let i=0;i<3;i++){
          const a=-1.15+i*.43;
          line(c,'#ffce43',.028*u,x+.22*u+.16*u*cos(a),y-.48*u+.16*u*sin(a),x+.22*u+.25*u*cos(a),y-.48*u+.25*u*sin(a));
        }
      }else{
        const x=.79*w,y=min(h*1.168,room-u*.13)+off;
        const puff=clamp((g.age%3200-850)/1120);
        c.translate(x,y);c.scale(u,u);
        const cotton=c.createLinearGradient(-.34,0,.34,.14);
        cotton.addColorStop(0,'#414537');cotton.addColorStop(.43,'#747965');cotton.addColorStop(1,'#484e3b');
        c.fillStyle=cotton;c.shadowColor='#10180899';
        c.beginPath();c.moveTo(-.335,-.02);c.lineTo(.335,-.02);c.lineTo(.313,.33);
        c.lineTo(0,.42);c.lineTo(-.313,.33);c.closePath();c.fill();
        c.setLineDash([.018,.019]);c.lineWidth=.022;c.strokeStyle='#d5ce9b99';c.stroke();
        c.shadowColor='transparent';
        c.setLineDash([.02,.02]);line(c,'#c4b79e',.008,-.314,.023,.314,.023);c.setLineDash([]);
        put(c,id,.046,-.28+.018*sin(4*t),.825,.663);
        if(puff>0&&puff<1){
          c.globalAlpha*=sin(PI*puff);
          glow(c,-.43,-.30,.26,'#ffe062bd');
          for(let i=0;i<25;i++){
            const f=(i*.618+puff*1.5)%1;
            shine(c,-.24-f*.54,-.3+f*.18*sin(i*14+t*4),.015+.054*(1-f)*(i%4===0?1:.4));
          }
        }
      }
    }else return false;
    return true;
  }
  function fun(c,g,id,owner){
    const {u,h,w,off,now,lift,cy}=g,t=now/1000;
    const top=-h*.60+off-lift, space=max(u*.32,cy+top);
    if(id==='fire'){
      const height=min(u*.91,space+.215*h),base=top+.22*h;
      glow(c,0,top,height*.87,'#ff6a0077');
      put(c,id,0,base-height*.5,1.27*u,height);
      c.globalCompositeOperation='lighter';
      for(let i=0;i<33;i++){
        const p=(i*.658+t*(.45+i%6*.096))%1,x=u*(.68*sin(i*6.78)+.06*sin(i+6*t)), y=base-p*height*1.3;
        glow(c,x,y,u*.037*(1-p)+.01,'#ff6913da');
        line(c,'#ff9b41bd',u*.008,x,y,x+.008*u,y-.031*u);
      }
    }else if(id==='cloud'){
      const height=min(.68*u,space+.12*u),y=top+.11*u-height*.5+.026*u*sin(t*3);
      for(let i=0;i<6;i++){
        const p=(t*1.14+i*.35)%1;
        const x=(i%2?1:-1)*(.4+.09*(i%3))*u;
        c.save();c.globalAlpha*=sin(p*PI);
        put(c,'drop',x,y+.25*height+p*.61*u,.101*u,.149*u);c.restore();
      }
      put(c,id,0,y,1.17*u,height);
    }else if(id==='dizzy'||id==='heartring'){
      const heart=id==='heartring', color=heart?'#ff7299':'#ffcf4e', r=heart?.143:.135;
      c.translate(0,max(-cy+u*.275,top+u*.018));c.rotate(-.165);
      c.shadowColor=color;c.shadowBlur=u*.046;
      for(const back of [true,false]){
        c.save();c.globalAlpha*=back?.51:1;
        c.beginPath();c.ellipse(0,0,u*.87,u*.194,0,back?PI:0,back?tau:PI);
        c.strokeStyle=color;c.lineWidth=u*.016;c.stroke();c.strokeStyle='#fffce6';c.lineWidth=u*.006;c.stroke();
        for(let i=0;i<7;i++){
          const a=t*1.49+i*tau/7;if((sin(a)<0)!==back)continue;
          const x=cos(a)*u*.87,y=sin(a)*u*.194,s=u*r*(1.35+.6*sin(a))*(1+.16*sin(i*34));
          put(c,id,x,y,s,s*(heart?.86:.98),.18*sin(i+3*t));
          shine(c,x+s*.26,y-s*.22,.064*u*(1+.54*sin(t*6+i)));
        }
        c.restore();
      }
    }else if(id==='bulb'){
      const x=u*.56,y=max(-cy+u*.36,top-u*.13);
      const p=.76+.2*sin(t*6);
      glow(c,x,y,u*.62,'#ffcd42b8');put(c,id,x,y,.378*u,.59*u,.42);
      for(let j=0;j<8;j++){
        const a=-3+j*.52,l=u*.34;
        line(c,'#ffe568',u*.03,x+l*cos(a),y+l*sin(a),x+l*(1+.46*p)*cos(a),y+l*(1+.46*p)*sin(a));
      }
    }else if(id==='steam'){
      for(const side of [-1,1]){
        c.save();c.scale(-side,1);
        for(let i=0;i<3;i++){
          const p=(i/3+t*.72)%1;
          c.save();c.globalAlpha*=sin(PI*p);
          put(c,id,-.505*w-u*(.23+.36*p),off-u*(p*p*.24+.14),(.38+.61*p)*u,(.19+.62*p)*u,-.06+.24*p);c.restore();
        }
        c.restore();
      }
    }else if(id==='loading'){
      const r=min(.394*u,max(.215*u,space*.57)),y=max(-cy+r*1.14,top-r*.83);
      const pct=min(99,Math.floor(100*(1-(1-clamp(g.age/1650))**3)));
      c.translate(0,y);if(owner.isMirrored())c.scale(-1,1);
      glow(c,0,0,r*1.32,'#073d4cff');
      c.shadowColor='#12fff5';c.shadowBlur=r*.133;
      for(let j=0;j<30;j++){
        c.save();c.rotate(j*tau/30);c.fillStyle=j<Math.floor(30*pct/100)?'#80ffff':'#144357aa';
        c.fillRect(-r*.076,-r,r*.152,r*.218);c.restore();
      }
      c.font='900 '+r*.63+'px Arial';c.fillStyle='#e8ffff';c.textAlign='center';c.textBaseline='middle';c.fillText(pct+'%',0,r*.038);
    }else return false;
    return true;
  }
  function draw(owner,c,g,id,area){
    if(!sheets.body||!sheets.face||!sheets.fun||area==='head')return false;
    c.save();c.shadowBlur=min(4,g.u*.016);c.shadowOffsetY=g.u*.009;
    const applied=area==='face'?face(c,g,id):area==='body'?body(c,g,id,owner.isMirrored()):fun(c,g,id,owner);
    c.restore();return applied;
  }
  function wings(owner,c,g,now,cutout){
    if(!sheets.body)return false;
    const {cx,cy,w,h,angle}=g,u=w*owner.params.size;
    c.save();c.translate(cx,cy+owner.params.offset*h);c.rotate(angle*.23);
    if(cutout){
      c.beginPath();c.rect(-5*u,-5*u,10*u,10*u);
      c.moveTo(-1.72*w,1.72*h);
      c.bezierCurveTo(-1.4*w,.64*h,-.55*w,.74*h,-.48*w,.37*h);
      c.lineTo(-.51*w,-.45*h);c.lineTo(.51*w,-.45*h);c.lineTo(.48*w,.37*h);
      c.bezierCurveTo(.55*w,.74*h,1.4*w,.64*h,1.72*w,1.72*h);c.closePath();
      c.clip('evenodd');
    }
    for(const d of [-1,1]){
      c.save();c.scale(d,1);c.translate(.44*w,.83*h);
      c.rotate(.09*sin(now/520));c.shadowColor='#ffebbf';c.shadowBlur=.085*u;
      put(c,'wing',u*.96,-.27*u,2.38*u,2.09*u,-.055);c.restore();
    }
    c.restore();return true;
  }
  function bobble(owner,c,g,{vw,scale,ox,oy},now){
    const {source}=owner.getMatte();
    if(!source||!sheets.fun||!stage.naturalWidth)return null;
    const W=c.canvas.width,H=c.canvas.height,sw=source.videoWidth||source.width,sh=source.videoHeight||source.height;
    const size=min(H,W*1.05), headH=size*(.349+.128*(owner.params.bigScale-1.2));
    const k=headH/g.h, bodyH=size*.926-headH*1.25;
    const cx=min(W*.75,max(W*.25,g.cx)),chin=H*.965-bodyH*.94;
    const a=.06*sin(now/183)+.022*sin(now/83),cy=chin-headH*.485;
    c.drawImage(stage,0,0,W,H);
    c.save();c.shadowColor='#35190b80';c.shadowBlur=.026*size;c.shadowOffsetY=.017*size;
    put(c,'doll',cx,H*.965-bodyH/2,bodyH*.83,bodyH);c.restore();
    const dx=cx+.028*size*sin(now/183);
    c.save();c.translate(dx,cy);c.rotate(a);c.scale(g.w*k,headH);
    c.beginPath();c.moveTo(0,-.796);
    c.bezierCurveTo(-.46,-.796,-.66,-.55,-.58,-.104);
    c.bezierCurveTo(-.624,.21,-.44,.46,-.09,.502);
    c.bezierCurveTo(.204,.575,.565,.29,.58,-.08);
    c.bezierCurveTo(.703,-.586,.37,-.803,0,-.796);c.closePath();c.clip();
    const map=scale*vw/sw;
    c.drawImage(source,(ox-g.cx)/g.w,(oy-g.cy)/g.h,sw*map/g.w,sh*map/g.h);c.restore();
    for(const side of [-1,1]){
      c.save();c.translate(dx,cy);c.scale(side,1);c.strokeStyle='#fff6dc';c.lineWidth=size*.008;c.lineCap='round';
      for(const r of [.058,.09]){c.beginPath();c.arc(.225*size,.14*size,r*size,.33,1.27);c.stroke()}c.restore();
    }
    const move=([x,y])=>[dx+k*((x-g.cx)*cos(a)-(y-g.cy)*sin(a)),cy+k*((x-g.cx)*sin(a)+(y-g.cy)*cos(a))];
    return {...g,cx:dx,cy,w:g.w*k,h:headH,angle:g.angle+a,points:g.points.map(move)};
  }
  window.CameraLook={ready,draw,wings,bobble};
})();
