// Local coordinates are metres. The front of each island faces +Z.
// A replacement mount receives the same origin, indexed geometry builder,
// lantern list and animated-part factory as the procedural version.
const tau = 2*Math.PI;
const sides = [-1,1];
const gold = 0xe1ac54, cedar = 0x843e24, slate = 0x355866;
const point = (a,r,y) => [Math.cos(a)*r,y,Math.sin(a)*r];

function tree({b,rng}, x,y,z,h, leaves=0xcfe9ae) {
  const bend=(rng()-.5)*h*.45;
  const middle=[x+bend,y+h*.47,z+.24];
  b.limb([[x,y-.3,z],[x-bend*.32,y+h*.22,z],middle,[x+bend*.6,y+h*.82,z]],
    [h*.065,h*.046,h*.034,h*.009],0x61463a,10,6);
  for(let i=0;i<9;i++){
    const a=i*2.4, spread=h*(.55-.037*i), end=[x+bend*.64+Math.cos(a)*spread,y+h*(.59+i*.045),z+Math.sin(a)*spread*.67];
    const fork=[(end[0]+middle[0])*.5,end[1]-.18,(end[2]+z)*.5];
    b.tube(middle,fork,h*.026,h*.017,0x694231,5);
    b.tube(fork,end,h*.017,h*.005,0x694231,5);
    b.leafCrown(rng,...end,h*.33,h*.13,h*.26,13,leaves);
  }
}

function rocks({b,rng},x,z,r,h) {
  b.boulder(rng,x,.25,z,r,h,r*.77,0x7b8277);
  for(let j=0;j<18;j++){
    const a=j*tau/18, size=.56+rng()*.68;
    const px=x+r*.8*Math.cos(a), pz=z+r*.63*Math.sin(a);
    b.boulder(rng,px,.1,pz,r*.31*size,size*h*.65,r*.33*size,0x8e9180,5,9);
    b.leafCrown(rng,px,h*.45*size,pz,r*.28,.5,r*.16,8,0xe3e268);
    b.grassTuft(rng,px,h*.45*size,pz,.9,7);
  }
}

// Construct four tiled slopes with curved hips, raised corners, gilt
// fascia and separate ridge caps. Floors share this roof profile.
function roof(b,x,y,z,r,top=gold,tiles=slate) {
  for(let face=0;face<4;face++){
    const a=face*tau/4;
    const pos=(u,v,drop=0)=>{
      const d=r*(.045+.955*v);
      return [x+d*(Math.cos(a)+u*Math.sin(a)),
        y+r*(.54*Math.max(1-v,0)**1.85+.19*v*v*u**4)+drop,
        z+d*(Math.sin(a)-u*Math.cos(a))];
    };
    const uv=(u,v)=>[u*12,v*7,-1];
    for(let i=0;i<12;i++){
      const u=i/6-1, w=u+1/6;
      for(let j=0;j<5;j++){
        const v=j/5, p=v+.2;
        b.quad(pos(u,v),pos(w,v),pos(w,p),pos(u,p),tiles,false,0,[uv(u,v),uv(w,v),uv(w,p),uv(u,p)]);
        if(!i)b.tube(pos(u,v),pos(u,p),.07,.055,top,6);
      }
      b.quad(pos(u,1),pos(w,1),pos(w,1,-.15),pos(u,1,-.15),0x592f22);
      b.tube(pos(u,1),pos(w,1),.038,.038,top,5);
    }
    b.tube(pos(-1,1),pos(-1,1.08,.26),.085,.01,top,6);
  }
  b.tube([x,y+.49*r,z],[x,y+.74*r,z],.21,.012,top,9);
}

function pavilion({b,lamps},x,y,z,r,h,open=false) {
  b.box(x,y,z,r*1.72,.24,r*1.72,cedar);
  b.box(x,y+h-.26,z,r*1.61,.25,r*1.61,0x6f2d17);
  b.box(x,y+h-.12,z,r*1.72,.08,r*1.72,gold);
  if(!open)b.box(x,y+h/2,z,r*1.28,h-.3,r*1.28,0xb65425);
  for(const side of sides){
    for(const end of sides){
      const dx=x+side*r*.68,dz=z+end*r*.68;
      b.tube([dx,y,dz],[dx,y+h,dz],.11,.10,0xaa3d22,8);
      b.addLantern(lamps,x+side*r*.79,y+h,z+end*r*.8,1.42);
    }
    if(!open){
      const front=z+side*r*.65;
      b.box(x,y+h*.52,front,r*.96,h*.53,.045,0xffcb73,0,false,-1);
      for(let k=-4;k<=4;k++)b.box(x+k*r*.12,y+h*.52,front+side*.04,.045,h*.58,.07,0x552714);
      b.box(x,y+h*.6,front+side*.04,r,.05,.065,0x693322);
    }
  }
  roof(b,x,y+h,z,r,gold,y>8&&r>3.4?0xcf8c27:slate);
}

function ferry(ctx) {
  const {b,lamps}=ctx;
  for(let j=0;j<36;j++){
    const a=j*Math.PI/36,beta=(j+1)*Math.PI/36;
    const arch=(t,z,offset=0)=>[(7.4+offset)*Math.cos(t),(5.15+offset)*Math.sin(t)-.26,z];
    const deck=(t,z,dy=0)=>[7.4*Math.cos(t),6-2.6*Math.cos(t)**2+dy,z];
    b.quad(arch(a,-1.25),arch(a,1.25),arch(beta,1.25),arch(beta,-1.25),0x635e53,true,.25);
    b.quad(deck(a,-1.25),deck(a,1.25),deck(beta,1.25),deck(beta,-1.25),0xb0aa93,true);
    for(const side of sides){
      const z=side*1.25;
      b.quad(arch(a,z),arch(beta,z),deck(beta,z),deck(a,z),0xabae9e,true,.25);
      b.quad(arch(a,z*1.02),arch(beta,z*1.02),arch(beta,z*1.02,.53),arch(a,z*1.02,.53),j%2?0xe1d0ac:0xcac6b4,true);
      b.tube(deck(a,z,.68),deck(beta,z,.68),.09,.09,0xc9c6b4,6,true);
      if(!(j%2)){
        const p=deck(a,z,.44);
        b.box(...p,.18,.93,.18,0xc5c2ae,0,true);
        b.box(p[0],p[1]+.51,z,.27,.18,.27,0xe6d9b9,0,true);
      }
    }
  }
  for(const side of sides){
    const x=side*9.6;
    rocks(ctx,x,0,4.3,3.6);
    b.box(x,1.46,0,4.8,3.7,3.2,0x8d9387,0,true,.25);
    b.addLantern(lamps,side*4.5,5.65,1.52,1.95);
    tree(ctx,x+side*2.1,1,-1,6.6,0xff5926);
  }
  pavilion(ctx,-9.5,3.46,0,3,2.95,true);
  tree(ctx,8.5,2,2,5);
}

function mill(ctx) {
  const {b,lamps,hall,moving}=ctx;
  rocks(ctx,0,-1,7,2.35);
  hall(b,lamps,-1.6,.73,1.4,6.2,4.2,2,0);
  hall(b,lamps,-5.4,.44,2.1,3,3.5,1,.16);
  tree(ctx,-5.5,1,-2,5.9,0xe66a27);
  tree(ctx,4.7,1,-2,6);
  const wheel=moving([3.45,2.85,3.6],(mesh,t)=>{mesh.rotation.z=-t*.63;});
  const p=(a,r,z)=>[Math.sin(a)*r,Math.cos(a)*r,z];
  for(let i=0;i<24;i++){
    const a=tau*i/24, next=a+tau/24;
    for(const z of [-.57,.57]){
      for(const r of [2.52,3.04])wheel.tube(p(a,r,z),p(next,r,z),.11,.11,0xb47236,6);
      if(i%2===0)wheel.tube(p(a,.25,z),p(a,3,z),.105,.068,0xd0995d,6);
    }
    wheel.quad(p(a,2.51,-.64),p(a,3.17,-.64),p(a,3.17,.64),p(a,2.51,.64),0xcd8a44);
  }
  wheel.tube([0,0,-1.2],[0,0,.88],.36,.36,0xae6839,12);
  b.tube([3.45,2.85,2],[3.45,2.85,4.94],.17,.17,gold,8);
  for(const dx of sides)b.tube([3.45+dx*1.1,-.3,4.7],[3.45,3,4.7],.17,.14,cedar);
}

function kiln(ctx) {
  const {b,lamps,rng}=ctx;
  rocks(ctx,0,0,7,4);
  tree(ctx,-4.7,1,-1,6,0xff471e);
  tree(ctx,5.2,1,0,4.8,0xff7926);
  b.box(0,1.55,1,6.5,3.6,5,0x988673,0,true,.25);
  for(let i=0;i<13;i++)b.box(1.2,3.12-i*.245,3.5+i*.31,2.15,.34,.42,0xbcb59e,0,true);
  for(let i=0;i<3;i++){
    const a=(i+.25)*tau/3;
    b.tube(point(a,1.54,3.3),point(a,1.2,4.76),.27,.33,0xae7530);
    b.tube(point(a,1.54,3.3),point(a,1.54,3.54),.36,.36,gold);
  }
  for(const [bottom,top,r1,r2,c] of [
    [4.4,5,1.26,2.31,0x935424],[5,5.18,2.31,2.43,gold],[5.18,6.18,2.43,2.31,0xc28338],
    [6.18,6.34,2.31,2.42,gold],[6.34,6.7,2.42,2.05,0x76411c],[6.7,6.97,2.05,2.36,gold],
  ])b.tube([0,bottom,0],[0,top,0],r1,r2,c,36);
  for(let i=0;i<24;i++){
    const a=i*tau/24;
    b.tube(point(a,2.41,5.27),point(a+.1,2.35,6.05),.12,.12,gold,5);
    const r=rng()*1.83;
    b.tube(point(a,r,6.42),point(a+.25,r*.85,7.4+rng()*1.56),.54,.01,0xff8226,7,false,-2);
  }
  for(const s of sides)b.limb([[s*1.86,6.6,0],[s*2.68,7.8,0],[s*2.92,6.8,0],[s*2.3,5.7,0]],
    [.19,.18,.22,.23],gold);
  lamps.push([0,7.5,0,6.8]);
}

function lake(ctx) {
  const {b,rng}=ctx;
  for(const s of sides){
    rocks(ctx,s*5.8,0,3.6,1.94);
    tree(ctx,s*5.6,1.24,-.4,4.7,s>0?0xffadac:0xf28580);
    b.box(s*4.5,2.5,0,3.1,5.3,.86,0xefe6ce,0,true);
    b.box(s*4.5,5.18,0,3.4,.32,1.26,slate);
  }
  for(let i=0;i<56;i++){
    const a=i*tau/56,next=a+tau/56;
    const p=(t,r,z)=>[r*Math.cos(t),2.74+r*Math.sin(t),z];
    for(const z of [-.56,.56]){
      b.quad(p(a,2.71,z),p(next,2.71,z),p(next,3.53,z),p(a,3.53,z),0xfff6dc,true);
      b.tube(p(a,2.77,z),p(next,2.77,z),.064,.064,gold,5);
    }
    for(const r of [2.71,3.53])b.quad(p(a,r,-.56),p(next,r,-.56),p(next,r,.56),p(a,r,.56),r>3?slate:0xded6ba);
  }
  for(let i=0;i<84;i++){
    const x=(rng()-.5)*13,z=2+rng()*4,r=.19+rng()*.32;
    if(Math.abs(x)<1.8) continue;
    b.tube([x,.036,z],[x,.063,z],r,.01,0x80a35d,10);
    if(i%3===1)for(let j=0;j<6;j++)b.tube([x,.07,z],[x+.16*Math.sin(j),.35,z+.16*Math.cos(j)],.09,.018,0xff9ca0,5);
  }
}

function gate(ctx) {
  const {b,lamps}=ctx;
  for(const s of sides){
    const x=s*6;
    rocks(ctx,s*10,-.5,4.5,3.5);
    tree(ctx,s*9.3,1.7,-.6,5.4,s===1?0xb2d66b:0xed6428);
    b.box(x,1.1,0,4.65,3.1,5,0xa39882,0,true,.25);
    b.box(x,2.66,0,4.9,.32,5.18,0xc9b49a,0,true);
    b.box(x,5,0,4.02,4.8,4.14,0xaf311d);
    for(let k=-3;k<=3;k++)b.box(x+k*.6,5,2.1,.13,4.54,.12,0xe35124);
    pavilion(ctx,x,7.26,0,3.24,2.17);
    for(const dx of sides)b.addLantern(lamps,x+dx*1.62,7.65,2.25,2.42);
  }
  b.box(0,6.7,0,10,1.58,2.46,0x922914);
  for(const y of [6,7.28])b.box(0,y,0,11,.19,2.64,gold);
  b.box(0,7.6,0,10,.45,3,slate);
  b.box(0,6.68,1.26,2.68,.86,.12,0x422311);
  for(let i=-1;i<=1;i++)b.box(i*.61,6.68,1.36,.33,.44,.09,gold);
}

function bamboo(ctx) {
  const {b,lamps,rng,compact}=ctx;
  rocks(ctx,0,0,7,2.14);
  for(let j=0;j<(compact?46:76);j++){
    const x=(rng()-.5)*14,z=Math.abs(x)>3?rng()*6-3:-2-rng()*2;
    const h=5+rng()*5.8,dx=(rng()-.5)*1.5;
    const p=u=>[x+dx*u*u,h*u+.45,z];
    for(let i=0;i<8;i++){
      b.tube(p(i/8),p((i+1)/8),.094,.067,i%2?0x809941:0x728945,5);
      b.tube(p(i/8),p((i+.11)/8),.1,.096,0xc1b65b,5);
    }
    b.leafCrown(rng,...p(1),1.25,.76,.91,10,0xd9ed68);
  }
  b.box(0,.81,1.8,5.1,2.1,4,0x9e8b6c,0,true);
  b.box(0,3,1.8,4.6,2.42,3.67,cedar);
  b.box(0,3,3.67,3.8,1.53,.1,0xffbc57,0,false,-1);
  for(let i=-6;i<=6;i++)b.box(i*.3,3,3.8,.06,1.67,.07,0x68311c);
  for(let j=0;j<12;j++)b.box(0,4.2+j*.132,1.8,6.5-j*.22,.24,5.2-j*.394,j%2?0xb48e50:0x926637);
  for(const s of sides)b.addLantern(lamps,s*2.2,4.16,4,1.6);
  for(let j=0;j<7;j++)b.box(0,1.75-j*.25,3.9+j*.35,2,.27,.42,0x9e8b6c,0,true);
}

function tower(ctx) {
  const {b}=ctx;
  rocks(ctx,0,0,6.7,3.1);
  tree(ctx,-4.5,1.04,1.4,4,0xfe7040);
  b.box(0,1,0,5.5,2.66,5.5,0x948d72,0,true,.25);
  for(let i=0;i<5;i++)pavilion(ctx,0,2.3+2.45*i,0,3.65-i*.34,2.07);
  b.tube([0,15,0],[0,17.52,0],.29,.018,gold);
  for(let j=0;j<5;j++)b.tube([0,15.7+j*.31,0],[0,15.82+j*.31,0],.48-j*.08,.35-j*.07,gold);
}

function peak(ctx) {
  const {b,rng}=ctx;
  b.boulder(rng,0,0,-2,9,11.55,6.5,0x77827a);
  for(const side of sides)for(let j=0;j<5;j++){
    b.boulder(rng,side*(3.4+j),0,2+rng()*1.5,1.75,6+rng()*4.1,2,0x97a18b);
  }
  for(const s of sides){
    rocks(ctx,7.6*s,1,4.2,7.6);
    tree(ctx,s*5,6.2,0,5.3);
    tree(ctx,s*8,2,2,4.7,0xff682a);
  }
  b.box(0,3.92,-.65,7.95,8.14,7.6,0x747d79,0,true);
  b.box(0,7.9,-.65,8.3,1.2,7.8,0x98876c,0,true,.25);
  pavilion(ctx,0,8.54,-1,4.96,2.61);
  pavilion(ctx,0,11.38,-1,3.5,2);
  // Individual ribbons follow a parabolic lip before free fall.
  for(let i=0;i<43;i++){
    const x=(rng()-.5)*4.7, w=.08+rng()*.3, reach=3.2+rng();
    const p=(u,dx)=>[x+dx+u*.29*Math.sin(12*u+i),8.43-8.5*u*u,3.31+reach*u];
    for(let j=0;j<10;j++)b.quad(p(j/10,0),p(j/10,w),p((j+1)/10,w),p((j+1)/10,0),0xe4fcff,false,-3);
    b.tube([x,.035,reach+3.3],[x,rng()*.68,reach+3.35],.68,.05,0xedffff,7,false,-3);
  }
}

export const landmarkRegistry = {
  ferry:  {x:-29,z:35,yaw:-Math.PI/2,mount:ferry},
  mill:   {x:-4,z:21,yaw:-.12,mount:mill},
  kiln:   {x:35,z:32,yaw:-1.14,mount:kiln,scale:[1.26,1.26,1.26]},
  gate:   {x:26,z:12.5,yaw:0,mount:gate,scale:[1.22,1.2,1]},
  lake:   {x:1,z:-15,yaw:.24,mount:lake},
  bamboo: {x:-33,z:-6,yaw:1.18,mount:bamboo},
  tower:  {x:-26,z:-48,yaw:.38,mount:tower},
  peak:   {x:9,z:-65,yaw:-.16,mount:peak,scale:[1.08,1.08,1.08]},
};

// Preserve the carved silhouettes. Add foliage and lights to the bare GLB
// sockets, not another building. Distances are in the model's local space.
export function dressLandmark(id,ctx) {
  const {b,lamps,rng}=ctx;
  if(id==='ferry'){
    for(const side of sides){
      rocks(ctx,side*10,0,4.6,3.9);
      tree(ctx,side*12,1,-1,7.2,0xff6329);
      b.addLantern(lamps,side*4.9,5.88,1.95,2.15);
    }
    pavilion(ctx,-10.3,3.34,0,3,3.42,true);
    tree(ctx,9.7,2.2,2,6);
  }
  if(id==='mill'){
    for(const side of sides){
      rocks(ctx,side*8.5,3.4,2.6,2);
      tree(ctx,side*8.3,1.8,3,7.6,side===1?0xff6321:0xff942d);
    }
    for(const x of [-6.6,-3.6,2.4,5.4])lamps.push([x,3.6,.6,2.3]);
  }
  if(id==='kiln'){
    tree(ctx,-4.12,1.3,-1,6.9,0xfe3e16);
    lamps.push([0,5.7,0,4.6]);
  }
  if(id==='gate'){
    for(const s of sides)b.addLantern(lamps,3.1*s,4.7,2.1,1.68);
  }
  if(id==='lake'){
    tree(ctx,-5.1,1.1,-.6,5.5,0xff9695);
    tree(ctx,5.25,.95,-.8,4.3,0xffc6b3);
    for(let i=0;i<56;i++){
      const x=(rng()-.5)*14,z=3+rng()*3.2;
      if(Math.abs(x)<2)continue;
      b.tube([x,.03,z],[x,.08,z],.4,.01,0x74954c,10);
      if(i%3===1)for(let j=0;j<7;j++)b.tube([x,.065,z],[x+.16*Math.sin(j),.32,z+.16*Math.cos(j)],.09,.02,0xffabc8,5);
    }
  }
  if(id==='bamboo'){
    lamps.push([-1.1,2.7,1.7,3.3]);
    for(let k=0;k<28;k++){
      const x=(rng()-.5)*14,z=-3.5-rng()*1.2,h=5+rng()*6;
      b.tube([x,0,z],[x+.36,h,z],.102,.065,0x729241,6);
      b.leafCrown(rng,x+.36,h,z,1.43,.73,1,11,0xd4e05a);
    }
  }
  if(id==='tower'){
    for(let k=0;k<5;k++)lamps.push([0,4.3+1.75*k,1.9-.13*k,3.25]);
    tree(ctx,-5.2,1,1.8,5.15,0xff7037);
  }
  if(id==='peak'){
    lamps.push([.2,9.7,2.1,4.8]);
    b.boulder(rng,-.47,-.15,6.01,.97,3.47,1.04,0x827e6a,8,13);
    b.boulder(rng,1.87,.1,5.36,.86,1.5,.8,0x797c71,7,10);
    b.boulder(rng,-2.3,.1,4.92,1.07,2.52,1.13,0x626259,7,10);
    for(let i=0;i<22;i++){
      const x=(rng()-.5)*5.1;
      b.boulder(rng,x,.03,6.4+Math.sin(x)*.45,.36+rng()*.4,.04+rng()*.12,.74,0xc1e6de,4,8);
    }
    // A high, irregular western shoulder frames the lower roofline.
    for(let i=0;i<8;i++){
      const x=-8.5+rng()*5.2, z=-6.3-rng()*4;
      const h=10.4+rng()*6.7;
      b.boulder(rng,x,-1,z,3.4,h,3.6,0x637f75,12,13);
      if(i%2===0)tree(ctx,x,h*.72,z+2,3.36);
    }
    tree(ctx,-4.9,6.6,3.6,4.05,0xf95c22);
    for(const [x,z,r,h] of [[-8,-4,5.5,11],[-11,-1,4,6],[6,-3,5,9.6],[10,1,4.8,4.4],[12,3,3.3,2.4]]){
      b.boulder(rng,x,-.8,z,r,h,r*.86,0x7c877b,8,11);
      tree(ctx,x,h*.74,z,3.6,x>8?0xfc632e:0xcdde92);
    }
    // Thin veils spill over the face of the centre rock between the two
    // baked cascades. Leave patches of wet stone between the rivulets.
    for(let i=0;i<19;i++){
      const x=-1.29+1.76*rng(), width=.035+.13*rng(), reach=1.85+rng()*.56;
      const p=(t,edge)=>[x+(x+.36)*t*.38+.047*Math.sin(10*t+i)+edge*width*(1+.5*t),
        4.72-4.8*t*t,5.35+reach*t+.19*Math.sin(t*Math.PI)];
      for(let j=0;j<8;j++)b.quad(p(j/8,0),p(j/8,1),p((j+1)/8,1),p((j+1)/8,0),0x99cfda,false,-4);
    }
  }
}
