import {BufferAttribute,BufferGeometry} from 'three';

// River meshes are baked in metres from the project's Blender GLBs. Each
// independently compressed leg retains the oar pivots and wheel as separate
// meshes. One material per hull or island, with vertex flags for each shader.
export function decodeModels(buffer) {
  const table=Object.create(null);
  const meta=new DataView(buffer);
  let start=0;
  while(start<buffer.byteLength){
    const key=new TextDecoder().decode(new Uint8Array(buffer,start,12)).replace(/\0+$/,'');
    const n=meta.getUint32(start+12,true), count=meta.getUint32(start+16,true);
    start+=20;
    // Planar millimetres, signed normals, sRGB pigment, material, index deltas.
    const coords=new Int16Array(buffer,start,3*n);
    const data=new Uint8Array(buffer,start+6*n,7*n);
    const index=new Uint16Array(count);
    const pos=new Float32Array(3*n), normals=new Int8Array(3*n), rgb=new Uint8Array(3*n);
    const boat=key==='boat'||key.startsWith('oar_');
    const pigment=new Uint8Array(3*n), glow=new Int8Array(n);
    const uv=boat?new Float32Array(2*n):null;
    for(let i=0;i<n;i++){
      const flag=(data[6*n+i]<<24)>>24;
      for(let j=0;j<3;j++){
        const k=j*n+i;
        pos[3*i+j]=coords[k]*.001;
        normals[3*i+j]=data[k];
        rgb[3*i+j]=data[k+3*n];
      }
      if(boat){
        uv[i*2]=pos[3*i+2]*.46;
        uv[i*2+1]=(pos[3*i]+pos[3*i+1])*1.14;
        pigment[3*i]=flag===2?143:0;
        pigment[3*i+1]=64;
        pigment[3*i+2]=flag===-1?255:0;
      }else{
        if(flag===1)pigment[3*i+1]=255;
        glow[i]=Math.min(flag,0);
      }
    }
    start+=13*n;
    let last=0;
    for(let i=0;i<count;i++,start+=2){
      last=(last+meta.getUint16(start,true))&65535;
      if(last>=n)throw Error('Invalid river model');
      index[i]=last;
    }
    start+=n%2;
    const g=table[key]=new BufferGeometry();
    g.setIndex(new BufferAttribute(index,1));
    g.setAttribute('position',new BufferAttribute(pos,3));
    g.setAttribute('normal',new BufferAttribute(normals,3,true));
    g.setAttribute('pigment',new BufferAttribute(rgb,3,true));
    g.setAttribute(boat?'meta':'stoneTint',new BufferAttribute(pigment,3,true));
    if(boat)g.setAttribute('uv',new BufferAttribute(uv,2));
    else g.setAttribute('windowGlow',new BufferAttribute(glow,1));
  }
  return table;
}

export async function fetchModels(base,leg,signal) {
  if(!base || typeof DecompressionStream==='undefined')return {};
  try{
    const response=await fetch(base+leg+'.bin',{signal});
    if(response.ok){
      const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
      return decodeModels(await new Response(stream).arrayBuffer());
    }
  }catch{/* An interrupted or unavailable leg keeps its procedural scenery. */}
  return {};
}
