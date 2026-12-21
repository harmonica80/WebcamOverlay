// Scalable vector art. Local units for props, elapsed seconds for choreography.
(() => {
  const FX = CameraEffects.EffectsLayer.prototype, AR = CameraAR.ARLayer.prototype;
  const { sin, cos, PI, min, max } = Math, tau=2*PI, ink='#182242';
  const clamp=x=>min(1,max(0,x)), ease=x=>1-(1-clamp(x))**3;
  function pose(c,x,y,s,a=0){
    c.save(); c.translate(x,y); c.rotate(a); c.scale(s,s); c.lineJoin=c.lineCap='round';
  }
  function paint(c,p,color,line,width=2){
    if(line){ c.lineWidth=width; c.strokeStyle=line; c.stroke(p); }
    if(color){ c.fillStyle=color; c.fill(p); }
  }
  function path(c,d,...style){paint(c,new Path2D(d),...style)}
  function oval(c,x,y,rx,ry,...style){
    const p=new Path2D(); p.ellipse(x,y,rx,ry,0,0,tau); paint(c,p,...style);
  }
  function gradient(c,y,r,...colors){
    const g=c.createLinearGradient(0,y,0,y+r);
    colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v)); return g;
  }
  function glow(c,x,y,r,color){
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color); g.addColorStop(1,color.slice(0,7)+'00');
    c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
  }
  function star(c,x,y,r,color='#fff9ac',n=4,inner=.24){
    const p=new Path2D();
    for(let j=0;j<n*2;j++){
      const a=j*PI/n, d=j%2?r*inner:r; p.lineTo(x+sin(a)*d,y-cos(a)*d);
    }
    p.closePath();paint(c,p,color);return p;
  }
  function eye(c,x,y,r,t){
    const open=(t%3.2<.12)?.16:1;
    oval(c,x,y,r,r*open,ink);
    if(open===1)oval(c,x-r*.29,y-r*.38,r*.32,r*.32,'white');
  }
  function rays(c,n,r,len,t,color,stroke){
    for(let i=0;i<n;i++){
      pose(c,0,0,1,t+i*tau/n);
      path(c,'M0 '+r+'v'+len,null,color,stroke); c.restore();
    }
  }
  function sun(c,x,y,s,t){
    pose(c,x,y,s,.08*sin(t*2));glow(c,0,0,114,'#ffcb47c0');
    rays(c,12,49,15+3*sin(t*3),t*.24,'#fffde3',11);
    rays(c,12,49,15+3*sin(t*3),t*.24,'#ffb71a',7);
    oval(c,0,0,40,40,gradient(c,-40,80,'#fff77b','#ffc218','#ff8617'),'#fffce0',5);
    for(const k of [-1,1]){
      oval(c,22*k,6,7,4,'#ff8055');
      pose(c,15*k,-4,1);path(c,'M-6 0Q0 -11 6 0',null,ink,4);c.restore();
    }
    path(c,'M-10 8Q0 11 10 8Q8 28 0 26Q-9 25 -10 8','#762b26',ink,2);
    oval(c,0,21,6,4,'#ff795b');c.restore();
  }
  function cloud(c,x,y,s){
    pose(c,x,y,s);
    path(c,'M-43 12C-72 12 -66 -19 -42 -17C-36 -51 7 -48 15 -24C32 -33 42 -15 42 -12C70 -14 65 14 47 14Z',gradient(c,-22,37,'white','#f1fdff','#a9d8ff'),'#ffffffcc',3);
    c.restore();
  }
  FX.draw_sun=function(c,w,h,now,st,k,age){
    const s=min(w,h), t=age/1000,x=.18*w,y=.23*h;
    glow(c,x,y,s*1.1,'#ffba3e85');
    pose(c,x,y,s,t*.06);
    const light=gradient(c,0,1.35,'#fff9a455','#fff9a400');
    for(let i=0;i<15;i++){c.rotate(tau/15);path(c,'M0 0 L-.11 1.4H.11Z',light)}
    c.restore();sun(c,x,y,s*.00245*ease(t*2),t);
  };
  FX.draw_breeze=function(c,w,h,now,st,k,age){
    const t=age/1000,s=min(w,h);
    c.fillStyle=gradient(c,0,h*.58,'#49d9ff99','#b2f7ff00');c.fillRect(0,0,w,h*.58);
    sun(c,w*.83,h*.15,s*.00155,t);
    cloud(c,w*(.82+.055*sin(t*.6)),h*.235,s*.002);
    cloud(c,w*(.13+.06*cos(t*.5)),h*.17,s*.00145);
    for(let i=0;i<5;i++){
      const f=(t/8+i*.203)%1,x=(f*1.5-.22)*w, y=h*(.44+.27*sin(f*tau+i*.3)+.13*cos(i*4));
      pose(c,x,y,s*.00087,cos(f*tau+i*.3)*.61);
      if(i%2===0)path(c,'M-230 12Q-130 -22 -40 0M-154 19Q-98 2 -65 10',null,'#ffffffbc',4);
      c.rotate(sin(t*2+i));c.scale(1,.72+.28*cos(4*t+i));
      path(c,'M-32 0Q-11 -32 35 -6Q10 28 -32 0',gradient(c,-16,30,'#cef25a','#53b828','#217853'),'white',4);
      path(c,'M-40 3Q-13 -5 14 -3',null,'#32763b',2);c.restore();
    }
  };
  FX.draw_rainbow=function(c,w,h,now,st,k,age){
    const s=min(w,h), y=.68*h, t=age/1000;
    pose(c,w/2,y,1); c.scale(w*.413,h*.57);
    ['#ff7387','#ffa747','#ffeb65','#75e79e','#59cdfb','#b398ff'].forEach((col,i)=>{
      c.beginPath();c.arc(0,0,1-i*.042,PI,PI+PI*ease(t/2));c.strokeStyle=col;c.lineWidth=.045;c.stroke();
    });c.restore();
    for(const side of [-1,1])cloud(c,w*(.5+side*.37),y+sin(t*2)*s*.012,s*.0023);
    for(let i=0;i<9;i++)star(c,w*(.5+.39*cos(PI*i/8)),y-h*.54*sin(PI*i/8),s*.022*(1+sin(t*4+i)),'white');
  };
  FX.draw_like=function(c,w,h,now,st,k,age){
    const t=age/1000,s=min(w,h)*.00245*(ease(t*4)+.22*sin(t*10)*Math.exp(-t*3));
    pose(c,w*.785,h*(.57-.09*ease(t*3)),s,-.2+.14*sin(t*4));
    star(c,0,0,85,'white',11,.66);star(c,0,0,79,ink,11,.66);star(c,0,0,74,'#ff5737',11,.66);
    star(c,0,0,65,'#ffe13a',11,.6);
    const shape='M-28 -6Q-4 -22 -6 -45C-6 -68 19 -54 14 -24L12 -15H41Q57 -13 48 3Q53 16 43 20Q48 32 37 35Q38 48 25 48L-28 42Z';
    path(c,shape,null,'white',11);path(c,shape,gradient(c,-48,96,'#fff4b1','#ffcf39','#ff941f'),ink,5);
    path(c,'M-53 -9H-25V46H-53Z',gradient(c,-9,55,'#49c8ff','#2452e4'),ink,5);
    oval(c,-38,32,4,4,'white');path(c,'M42 3H27M40 19H26M34 34H23',null,'#a9601f',3);
    for(let i=0;i<6;i++)star(c,93*cos(i*1.05),92*sin(i*1.05),9+6*sin(i+6*t));
    c.restore();
  };
  FX.draw_clap=function(c,w,h,now,st,k,age){
    const t=age/1000,s=min(w,h), pulse=(1-cos((t-.35)*tau/.31))*.5;
    for(const side of [-1,1]){
      pose(c,w*(.5+.34*side),h*(1.28-.46*ease(t*3)+.35*clamp((t-3.2)*1.9)),s*.00245);
      c.scale(-side,1);
      glow(c,0,0,95,'#ffbe2599'); if(pulse<.55)rays(c,8,60,20*(1-pulse),0,'#fff58c',6);
      for(const back of [true,false]){
        pose(c,back?7:-8,41,1,(back?1:-1)*(.16+.39*pulse)+.62);
        const d='M-22 20L-25 -26L-48 -58Q-47 -72 -35 -65L-23 -53L-24 -90Q-22 -101 -13 -95L-10 -74L-10 -103Q-4 -114 2 -104L4 -78L6 -97Q11 -107 18 -96L18 -72L21 -83Q28 -92 32 -80L33 -42Q33 -24 22 -14L22 19Z';
        path(c,d,null,'white',9);path(c,d,gradient(c,-105,124,back?'#ffb12a':'#fff2a4','#ffc52d','#ee7819'),ink,4);
        path(c,'M-24 8H23V28H-24Z',back?'#ead8bb':'#fffaf1',ink,4);c.restore();
      }c.restore();
    }
    for(let i=0;i<44;i++){
      const f=(t*.59+i*.618)%1;
      pose(c,w*(.5+.49*sin(i*13.45+f*.46)),h*f,s*.012,i+t*5);
      c.fillStyle=['#ff5580','#ffd54c','#26d6d0','#5993ff'][i%4];c.fillRect(-1,-.5,2,cos(t*7+i));c.restore();
    }
  };
  // A bird shares a feather rig between the shoulder perch and the fly-by.
  function bird(c,t,dark,flap){
    const edge=dark?'#141a30':'#163567', fill=dark?'#34394a':'#328dea';
    path(c,'M17 10L65 -2L53 17L66 20L26 29Z',fill,edge,4);
    for(const x of [-12,10]){
      pose(c,x,32,1);path(c,'M0 -2V13L-8 17M0 13L6 17',null,'#ec9219',5); c.restore();
    }
    oval(c,0,3,39,39,gradient(c,-34,76,dark?'#606579':'#71ddff',fill,dark?'#242537':'#2155a9'),edge,4);
    oval(c,-10,19,26,21,gradient(c,0,40,dark?'#505569':'#f6fcff',dark?'#34394a':'#ffd998'));
    oval(c,-18,-20,30,28,gradient(c,-48,54,dark?'#565970':'#7adfff',fill),edge,3);
    path(c,'M-45 -18L-65 -8L-42 -5Z','#ffc039',edge,3);
    if(dark){
      oval(c,-26,-19,10,10,'white');oval(c,-30,-18,5,6,ink);
      path(c,'M-38 -20H-15Q-17 -35 -30 -32Z',fill);path(c,'M-38 -20H-15',null,ink,4);
    }else{
      eye(c,-28,-21,7,t);oval(c,-28,-8,6,3,'#ffad95');
      path(c,'M-18 -46Q-12 -60 1 -57L-7 -47L6 -50L-1 -41',fill,edge,2);
    }
    pose(c,9,5,1,flap);
    path(c,'M0 -7Q18 -27 55 0Q53 5 44 6Q41 14 33 12Q13 27 0 11Z',gradient(c,-17,33,fill,edge),edge,3);
    path(c,'M9 3Q20 10 36 3',null,'#ffffff66',3);c.restore();
  }
  FX.draw_crow=function(c,w,h,now,st,k,age,item){
    if(!item.called){item.called=true;this.onEvent('crow','start')}
    const t=age/1000,s=min(w,h),x=w*(1.17-1.34*t/2.68),y=h*.195;
    for(let i=0;i<3;i++)if(t>.6+i*.14)oval(c,max(.18*w,x+.16*s)+i*.055*s,y,s*.014,s*.014,ink,'white',s*.008);
    pose(c,x,y,s*.00189,.085*sin(t*8));bird(c,t,true,-.67+.95*sin(t*11));c.restore();
  };
  FX.draw_guest=function(c,w,h,now,st,k,age){
    const t=age/1000, a=ease(t/1.1)-clamp((t-3.45)/1.05)**2;
    pose(c,w+min(w,h)*(.36-.63*a),h*(.32+.035*sin(4*t)),min(w,h)*.0031,-.65+.14*sin(t*3));
    const fur=gradient(c,-60,135,'#ffe29d','#ffb644','#ec8529');
    path(c,'M-24 30L-12 460H78L26 30Z',fur,ink,4);
    for(let i=0;i<12;i++)oval(c,2+i*2+14*cos(i*3),76+i*29,11,14,'#994721');
    for(const d of [-1,1]){
      pose(c,24*d,-37,1);c.scale(d,1);
      path(c,'M0 9Q19 -26 54 -18Q48 9 9 14Z',fur,ink,4);
      path(c,'M14 5Q29 -14 45 -13Q38 2 14 5','#e78a76');
      path(c,'M-9 0L-5 -30',null,'#995629',9);oval(c,-5,-30,9,9,'#6e3829');c.restore();
    }
    oval(c,0,-1,42,55,fur,ink,4);oval(c,0,-35,9,12,'#b55b29');
    for(const d of [-1,1]){oval(c,d*24,-6,14,17,'white');eye(c,d*24-3,-5,10,t)}
    oval(c,0,40,45,27,'#ffe2b3',ink,4);
    for(const d of [-1,1])oval(c,17*d,31,5,4,'#9c5538');
    path(c,'M-14 47Q-2 59 15 45',null,ink,3);c.restore();
  };
  // Static transparent artwork is revealed by the moving brush and torn edges.
  const art = {};
  for (const id of ['tear','koi']) {
    const image = art[id] = new Image();
    image.src = new URL('assets/'+id+'.png',document.baseURI).href;
  }
  FX.draw_koi=function(c,w,h,now,st,k,age){
    if(!art.koi.naturalWidth)return;
    const t=age/1000, s=min(w,h);
    // Preserve the fish's proportions even on portrait cameras.
    const width=min(w,h*1.88), height=min(h,w*.78);
    const left=w-width, top=h-height;
    const wave=clamp(t/1.12), rise=clamp((t-.68)/.94);
    c.save();
    c.translate(left,top);
    if(rise<1){
      c.beginPath();
      c.rect(0,height*.77,width*ease(wave),height*.24);
      if(rise>0){
        const front=height*(.85-1.04*rise);
        c.moveTo(width*.55,height);
        for(let j=0;j<=60;j++){
          c.lineTo(width*(.55+.45*j/60),front+height*(.16*(1-j/60)+.019*sin(4.73*j)));
        }
        c.lineTo(width,height);c.closePath();
      }
      c.clip();
    }
    c.drawImage(art.koi,0,0,width,height);
    c.restore();
    // Gold motes follow the stroke, then rise and fall under gravity.
    const curve=[[0,.96],[.21,.88],[.51,.966],[.72,.9],[.88,.74],[.954,.49],[.86,.235],[.735,.14]];
    for(let i=0;i<92;i++){
      const u=(i*.618034)%1, a=t-.045-1.42*u;
      if(a<0)continue;
      const f=(a*.94)%1, j=Math.floor(u*7), b=u*7-j;
      const x=left+width*(curve[j][0]*(1-b)+curve[j+1][0]*b)+s*.132*f*cos(i*13);
      const y=top+height*(curve[j][1]*(1-b)+curve[j+1][1]*b)+s*f*(.22*f-.18-.15*sin(i*12));
      const r=(1-f)*s*(.005+.012*(.5+.5*sin(i*5+now*.009)));
      if(i%4===0){glow(c,x,y,r*3,'#ffc12aab');star(c,x,y,r,'#fff7c7')}
      else oval(c,x,y,r*.29,r*.29,i%2?'#ffffff':'#ffd662');
    }
  };
  FX.draw_ghost=function(c,w,h,now,st,k,age){
    const {source}=this.getSource(),sw=source?.videoWidth||source?.width,sh=source?.videoHeight||source?.height;
    if(!sw||!sh)return;
    const f=clamp(age/3500);
    if(!st.spirit){
      const a=st.spirit=document.createElement('canvas');a.width=360;a.height=360;
      const b=a.getContext('2d'),scale=max(360/sw,360/sh);
      b.drawImage(source,(360-sw*scale)/2,(360-sh*scale)/2,sw*scale,sh*scale);
      b.globalCompositeOperation='source-atop';b.fillStyle='#62faff62';b.fillRect(0,0,360,360);
      b.globalCompositeOperation='destination-in';
      const g=b.createRadialGradient(180,180,62,180,180,175);g.addColorStop(0,'white');g.addColorStop(1,'#ffffff00');
      b.fillStyle=g;b.fillRect(0,0,360,360);
    }
    const s=min(w,h)*(.87-.35*f),x=w*(.5+.24*ease(f)),y=h*(.55-.55*f);
    glow(c,x,y,s*.55,'#83fffca6');c.globalAlpha*=.75*(1-f*f);c.drawImage(st.spirit,x-s/2,y-s/2,s,s);
    for(let i=0;i<8;i++)star(c,x+s*.28*sin(i+f*6),y+s*i/12,s*.022,'#beffff');
  };
  FX.draw_tear=function(c,w,h,now,st,k,age){
    if(!art.tear.naturalWidth)return;
    const f=ease((age-160)/690),s=min(w,h);
    // The front sheet splits along irregular radial tears. The final paper rim
    // stays open until the normal fade, with the live video visible beneath.
    c.drawImage(art.tear,0,0,w,h);
    if(f<1){
      const hole=new Path2D();
      hole.rect(0,0,w,h);
      hole.moveTo(w*(.5+f*.751),h*.5);
      for(let i=0;i<96;i++){
        const a=tau*i/96,r=f*(.72+.068*sin(9*a)+.031*cos(23*a));
        hole.lineTo(w*(.5+r*cos(a)),h*(.5+r*sin(a)));
      }
      hole.closePath();
      c.save();c.clip(hole,'evenodd');
      c.fillStyle=gradient(c,0,h,'#ffbb11','#ffdc42','#f6ac0d');c.fillRect(0,0,w,h);
      c.strokeStyle='#fff3d6';c.lineWidth=s*.025;c.stroke(hole);c.restore();
    }
    for(let i=0;i<26;i++){
      const a=i*2.4, u=clamp((age-182-(i%4)*39)/950);
      if(u===0||u===1)continue;
      const r=.095+u*(.8+.3*sin(i));
      pose(c,w*(.5+r*cos(a)),h*(.5+r*sin(a)+.44*u*u),s*.043*(1-u),a+u*11);
      c.scale(1,cos(u*15+i));path(c,'M-1 0L-.34 -.66L.33 -.34L1 .52L-.25 .8Z',i%3?'#fff9e8':'#ffd132');
      path(c,'M-.34 -.66L.33 -.34L1 .52Z','#b7782480');c.restore();
    }
  };
  AR.body_bird=function(c,g){
    const t=g.age/1000, flight=1-ease(t/.72)+clamp(1-g.remaining/600)**2;
    // Estimate the shoulder from face width, compensating for much of the head roll.
    c.rotate(-g.angle*.78);
    const room=c.canvas.width-g.cx;
    if(this.petLeft==null || room<1.23*g.w || room>1.6*g.w) this.petLeft=room<1.23*g.w && g.cx>room;
    const left=this.petLeft;
    const side=left?-1:1, x=side*(g.w*.94+flight*c.canvas.width);
    const hop=max(0,sin(t*4))**14*.08;
    pose(c,x,g.h*.71+g.off-g.u*(.24+hop+flight*.95),g.u*.0052,.07*sin(t*3));
    c.scale(side,1);oval(c,0,49,35,6,'#14233a40');
    bird(c,t,false,flight>.01?sin(21*t):.35+.18*sin(4*t));
    if(t%4>3){c.font='bold 38px Segoe UI';c.fillStyle='#ffd64b';c.fillText('♪',-75,-54-29*(t%4-3))}
    c.restore();
  };
  AR.body_dragon=function(c,g){
    const t=g.age/1000, y=min(g.h*.94,c.canvas.height-g.cy-g.u*.28)+g.off;
    pose(c,g.w*.79,y,g.u*.0043);
    c.save();c.beginPath();c.rect(-175,-190,300,190);c.clip();
    c.translate(0,80*(1-ease(t*1.6))+7*sin(t*3));
    for(const d of [-1,1]){
      pose(c,d*31,-32,1,d*.26*sin(t*6));c.scale(d,1);
      path(c,'M0 0Q12 -49 50 -34L39 -20L36 -4L20 -9L8 9Z','#a6efbe','#27716f',4);
      path(c,'M-14 -38L3 -68L3 -32','#ffe489',ink,3);c.restore();
    }
    oval(c,0,0,31,44,'#5cd69d',ink,4);oval(c,0,-44,42,37,gradient(c,-81,76,'#caff96','#39c699'),ink,4);
    for(const d of [-1,1])eye(c,18*d,-51,6,t);
    oval(c,-11,-25,29,15,'#f3efba',ink,3);
    if(t%4>2.9)for(let i=0;i<9;i++)star(c,-36-i*(t%4-2.9)*14,-23+i*3*sin(i+t*7),7,'#ffdc57');
    c.restore();path(c,'M-56 0H56V47L0 66L-56 47Z','#356692','#153758',4);
    path(c,'M-50 10H50',null,'#97c0df',3);
    for(const d of [-1,1])oval(c,d*27,1,12,8,'#8ae0a2',ink,3);c.restore();
  };
  AR.face_starframes=function(c,{e0,e1,off,eyeGap,size,now}){
    const r=eyeGap*.62*size;
    c.beginPath();c.moveTo(e0[0]+r*.38,e0[1]+off);c.lineTo(e1[0]-r*.38,e1[1]+off);
    c.strokeStyle='#eaa721';c.lineWidth=r*.11;c.stroke();
    for(const [x,y] of [e0,e1]){
      const p=star(c,x,y+off,r,'#ffdf6722',5,.57);
      paint(c,p,null,'#663015',r*.145);paint(c,p,null,gradient(c,y+off-r,2*r,'#fff7a0','#ffae17','#ffed93'),r*.098);
      star(c,x+r*.87,y+off-r*.33,r*(.19+.13*sin(now/190+x)),'white');
    }
  };
  function above(c,g,dy){
    const y=max(-g.cy+g.u*.31,-g.h*.56+g.off-g.lift-g.u*dy);
    pose(c,0,y,g.u*.005);
  }
  AR.fun_loading=function(c,g){
    above(c,g,.35);
    const f=min(.99,.99*ease(g.age/2100));
    for(let i=0;i<24;i++){
      pose(c,0,0,1,i*tau/24);c.fillStyle=i<24*f?'#61fff0':'#254871';
      c.fillRect(-4,-57,8,i===Math.floor(g.now/70)%24?19:13);c.restore();
    }
    oval(c,0,0,41,41,'#072342bb');c.font='bold 31px Arial';c.textAlign='center';c.fillStyle='white';
    this.label(c,Math.round(100*f)+'%',0,11);c.restore();
  };
  AR.fun_power=function(c,g){
    above(c,g,.28);c.rotate(.04*sin(g.now/72));
    path(c,'M-59 -28H59V28H-59ZM60 -10H68V10H60','#182237','white',5);
    c.fillStyle=sin(g.now/180)>0?'#ff3751':'#af233b';c.fillRect(-52,-21,11,42);
    c.font='bold 35px Arial';c.fillStyle='white';c.textAlign='center';this.label(c,'1%',4,12);c.restore();
  };
  AR.fun_galaxy=function(c,g){
    above(c,g,.34);c.rotate(-.19);
    glow(c,0,0,80,'#bb94ffee');star(c,0,0,24);
    for(let i=0;i<4;i++){
      const a=g.now/(620+i*441)+i*2,r=49+30*i,x=r*cos(a),y=r*.32*sin(a);
      oval(c,0,0,r,r*.32,null,'#dbd4ff9c',1.6);
      oval(c,x,y,8+i*2,8+i*2,gradient(c,y-12,24,'#fff7d1',['#ff9065','#57cbff','#e8b44e','#9070f0'][i],'#42386a'));
      if(i===2)oval(c,x,y,21,4,null,'#ffe6ab',3);
      star(c,-x*.89,-y*1.3,4+3*sin(g.now/160+i),'white');
    }c.restore();
  };
  AR.head_sprout=function(c,g){
    pose(c,0,-g.h*.51+g.off,g.u*.005*ease(g.age/530),.18*sin(g.now/510));
    path(c,'M0 0Q-8 -28 0 -51',null,'#26793d',7);
    for(const d of [-1,1]){
      pose(c,0,-45,1,d*.17);c.scale(d,1);
      path(c,'M0 0Q4 -49 64 -35Q49 9 0 0',gradient(c,-38,37,'#cdfa51','#42bd51'),'#136639',4);
      path(c,'M0 0Q23 -23 49 -27',null,'#398834',3);c.restore();
    }c.restore();
  };
})();
