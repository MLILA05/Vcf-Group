import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {GROUP_PHOTO_SIDE,MAX_GROUP_PHOTO_BYTES} from './group-photo-limits.mjs';

// Decode the actual image, then re-encode it to a bounded, metadata-free WebP.
// Only allow raster content: arbitrary URLs, SVGs, and other file types are rejected.
export async function normalizeGroupPhoto(value){
 if(value===undefined||value===null)return value;
 if(typeof value!=='string')throw new Error('INVALID_GROUP_PHOTO');
 if(value.length>Math.ceil(MAX_GROUP_PHOTO_BYTES/3)*4+64)throw new Error('GROUP_PHOTO_TOO_LARGE');
 const match=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
 if(!match)throw new Error('INVALID_GROUP_PHOTO');
 const bytes=Buffer.from(match[2],'base64');
 if(bytes.length>MAX_GROUP_PHOTO_BYTES)throw new Error('GROUP_PHOTO_TOO_LARGE');
 if(!bytes.length||bytes.toString('base64')!==match[2])throw new Error('INVALID_GROUP_PHOTO');
 let image;
 try{
  const input=sharp(bytes,{limitInputPixels:16_000_000,failOn:'warning'});
  const info=await input.metadata();
  if(info.format!==match[1]||!info.width||!info.height||(info.pages??1)>1)throw new Error('Invalid image');
  image=await input.rotate().resize(GROUP_PHOTO_SIDE,GROUP_PHOTO_SIDE,{fit:'cover'}).webp({quality:82,effort:3}).toBuffer();
 }catch{throw new Error('INVALID_GROUP_PHOTO')}
 if(image.length>MAX_GROUP_PHOTO_BYTES)throw new Error('GROUP_PHOTO_TOO_LARGE');
 return {data:image.toString('base64'),version:createHash('sha256').update(image).digest('hex').slice(0,24)};
}
