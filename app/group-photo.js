'use client';
import {useState} from 'react';
import {Users,CheckCircle2,Check} from 'lucide-react';
import {GROUP_PHOTO_SIDE,MAX_GROUP_PHOTO_BYTES,MAX_GROUP_PHOTO_SOURCE_BYTES} from '../lib/group-photo-limits.mjs';

export function GroupAvatar({src,large=false,small=false}){
 const [failed,setFailed]=useState('');
 const show=src&&failed!==src;
 return <span className={'group-avatar'+(large?' large':'')+(small?' small':'')}>{show?<img src={src} alt="" onError={()=>setFailed(src)}/>:<Users size={large?30:small?18:25} aria-hidden="true"/>}</span>
}

// Display the exact verified group's photo in the success popup.
export function VerifiedGroupMark({src,name}){
 const [failed,setFailed]=useState('');
 if(!src||failed===src)return <div className="verified-popup-icon"><CheckCircle2 size={44} strokeWidth={2}/></div>;
 return <div className="verified-popup-photo"><img src={src} alt={name||''} onError={()=>setFailed(src)}/><span className="verified-photo-badge" aria-hidden="true"><Check size={17} strokeWidth={3}/></span></div>
}

// Validate the selected file and downsize it before uploading. This keeps
// mobile uploads and the stored group photo small even for large phone photos.
export async function prepareGroupPhoto(file){
 if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('INVALID_GROUP_PHOTO');
 if(file.size>MAX_GROUP_PHOTO_SOURCE_BYTES)throw new Error('GROUP_PHOTO_TOO_LARGE');
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();
  image.src=url;
  await image.decode();
  const {naturalWidth:w,naturalHeight:h}=image;
  if(!w||!h||w*h>60_000_000)throw new Error('INVALID_GROUP_PHOTO');
  const canvas=document.createElement('canvas');canvas.width=canvas.height=GROUP_PHOTO_SIDE;
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('INVALID_GROUP_PHOTO');
  const side=Math.min(w,h);
  ctx.drawImage(image,(w-side)/2,(h-side)/2,side,side,0,0,GROUP_PHOTO_SIDE,GROUP_PHOTO_SIDE);
  // WebP retains transparency. JPEG fallback covers browsers without WebP encoding.
  for(const quality of [0.88,0.72,0.55]){
   let encoded=canvas.toDataURL('image/webp',quality);
   if(!encoded.startsWith('data:image/webp;base64,')){
    ctx.globalCompositeOperation='destination-over';ctx.fillStyle='#fff';ctx.fillRect(0,0,GROUP_PHOTO_SIDE,GROUP_PHOTO_SIDE);
    encoded=canvas.toDataURL('image/jpeg',quality);
   }
   if(encoded.length<=Math.floor(MAX_GROUP_PHOTO_BYTES/3)*4)return encoded;
  }
  throw new Error('GROUP_PHOTO_TOO_LARGE');
 }catch(e){throw new Error(e.message==='GROUP_PHOTO_TOO_LARGE'?'GROUP_PHOTO_TOO_LARGE':'INVALID_GROUP_PHOTO')}
 finally{URL.revokeObjectURL(url)}
}
