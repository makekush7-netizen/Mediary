const fields={display_name:60,headline:100,bio:500,skills:180,portfolio:400};
export function profileData(body){
 const data={};
 for(const [field,length] of Object.entries(fields)){
   const value=String(body[field]||'').trim();
   if(value.length>length)throw Error('Profile field too long.');
   data[field]=value;
 }
 if(!data.display_name)throw Error('Enter your display name.');
 if(data.portfolio&&new URL(data.portfolio).protocol!=='https:')throw Error('Portfolio must use HTTPS.');
 return data;
}

export function trackRecord(list,id){
 return ['buyer','seller'].map(role=>{
   const projects=list.filter(r=>r[role]===id);
   const finished=projects.filter(r=>r.state==='settled');
   return {role,total:projects.length,completed:finished.length,
     active:projects.length-finished.length,
     disputed:projects.filter(r=>r.disputed).length,
     withoutDispute:finished.filter(r=>!r.disputed).length,
     mutual:finished.filter(r=>r.approved).length};
 });
}
export async function profile(client,user,id,update){
 const table=()=>client.from('mediary_profiles');
 if(update){
   if(id!==user.id)throw Error('Only the owner can edit this profile.');
   const {error}=await table().upsert({user_id:id,...profileData(update)});
   if(error)throw Error('Could not save your profile.');
 }
 const {data,error}=await table().select('display_name,headline,bio,skills,portfolio').eq('user_id',id).maybeSingle();
 if(error)throw Error('Could not load profile.');
 const items=[];
 for(let start=0;;start+=200){
   const {data:rows,error}=await client.from('mediary_quests')
     .select('id,buyer,seller,state:document->>state,dispute:document->>dispute,settlements:document->settlements')
     .or('buyer.eq.'+id+',seller.eq.'+id).order('id').range(start,start+199);
   if(error)throw Error('Could not load project history.');
   for(const r of rows)items.push({buyer:r.buyer,seller:r.seller,state:r.state,disputed:!!r.dispute,
     approved:r.settlements?.some(s=>s.status==='settled'&&['buyer','seller'].every(k=>s.approvals.includes(k)))});
   if(rows.length<200)break;
 }
 return {profile:data||{},stats:trackRecord(items,id),self:user.id===id};
}
