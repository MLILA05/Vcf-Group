export function validGroupPhotoVersion(value){return typeof value==='string'&&/^[a-f0-9]{24}$/.test(value)}
export function groupPhotoUrl(group){
 const id=String(group?._id??'');
 return /^[a-f0-9]{24}$/i.test(id)&&validGroupPhotoVersion(group?.photo?.version)?'/api/group-photo?group='+id+'&v='+group.photo.version:null;
}
