import React,{useEffect,useState} from 'react';

export function DraftAssistant({api}){
 const [brief,setBrief]=useState('');
 const [busy,setBusy]=useState(false);
 const [status,setStatus]=useState('');
 const [pairing,setPairing]=useState(null);
 function populate(form,draft){
   const {scope,deadline,...fields}=draft;
   fields.description=[draft.description,scope?.join('\n'),deadline&&'Deadline: '+deadline].filter(Boolean).join('\n').slice(0,2000);
   for(const [name,value] of Object.entries(fields)){
     const input=form.elements.namedItem(name);
     if(input&&value)input.value=value;
   }
   setStatus('Draft filled. Check the role, invitation, amount and requirements before sending.');
   setPairing(null);
 }
 async function prepare(e,connect){
   const form=e.currentTarget.form;
   setBusy(true);setStatus('');setPairing(null);
   try{
     if(connect){
       const {key}=await api('/drafts/pair','POST',{});
       setPairing({key,form});
     }else{
       const {draft}=await api('/drafts/brief','POST',{brief});
       populate(form,draft);
     }
   }catch(err){setStatus(err.message)}finally{setBusy(false)}
 }
 useEffect(()=>{
   if(!pairing)return;
   let live=true,timer;
   async function receive(){
     try{
       const {draft}=await api('/drafts/collect','POST',{key:pairing.key});
       if(!live)return;
       if(draft)populate(pairing.form,draft);
       else timer=setTimeout(receive,2500);
     }catch(e){if(live){setStatus(e.message);setPairing(null)}}
   }
   receive();
   return ()=>{live=false;clearTimeout(timer)};
 },[pairing]);
 async function copy(){
    const config={type:'http',url:location.origin+'/api/mcp',headers:{Authorization:'Bearer '+pairing.key}};
    try{
      await navigator.clipboard.writeText(JSON.stringify(config,null,2));
      setStatus('Copied. Use fill_quest in your trusted MCP client. Keep the configuration private.');
    }catch{setStatus('Allow clipboard access to copy the temporary configuration.')}
 }
 return <section className="insight">
    <strong>Draft with Mediary</strong>
    <textarea aria-label="Quest brief" rows="3" maxLength={3000} placeholder="I’m hiring Jo to build a two-page website for ₹10,000 by 20 January…" value={brief} onChange={e=>setBrief(e.target.value)}/>
    <div className="actions">
     <button type="button" className="primary small" disabled={busy||brief.trim().length<6} onClick={e=>prepare(e,false)}>{busy?'Preparing…':'Fill form'}</button>
     <button type="button" className="small outline" disabled={busy} onClick={e=>prepare(e,true)}>Connect MCP agent</button>
    </div>
    {pairing&&<><p>Waiting for your agent. This private connection can fill one draft in the next ten minutes. Keep this window open.</p><button type="button" className="outline small" onClick={copy}>Copy MCP configuration</button></>}
    <small role="status">{status}</small>
 </section>
}

export function TrackRecord({api,path}){
 const [data,setData]=useState(),[status,setStatus]=useState('');
 const [editing,setEditing]=useState(false);
 useEffect(()=>{let active=true;api(path).then(r=>{if(active)setData(r)}).catch(e=>{if(active)setStatus(e.message)});return ()=>{active=false}},[path]);
 async function save(e){
  e.preventDefault();
  const update=Object.fromEntries(new FormData(e.currentTarget));
  try{setData(await api(path,'POST',update));setStatus('Profile updated');setEditing(false)}
  catch(err){setStatus(err.message)}
 }
 if(!data)return <p role="status">{status||'Loading work history…'}</p>;
 const {profile:p,self,stats}=data;
 return <section className="record">
   {editing?<form onSubmit={save}>
    {[['display_name','Display name',60],['headline','Professional headline',100],['skills','Skills',180],['portfolio','Portfolio URL (https)',400],['bio','About you',500]].map(([key,label,length])=>
      <label key={key}>{label}<input type={key==='portfolio'?'url':'text'} name={key} defaultValue={p[key]||''} required={key==='display_name'} maxLength={length}/></label>)}
    <small>Quest partners can view these details and your work history.</small>
    <div className="actions"><button className="primary">Save profile</button><button type="button" className="outline" onClick={()=>setEditing(false)}>Cancel</button></div>
   </form>:<>
    {p.display_name&&<h3>{p.display_name}</h3>}<b>{p.headline}</b>
    <p>{p.bio}</p>{p.skills&&<p>{p.skills}</p>}
    {p.portfolio&&/^https:\/\//.test(p.portfolio)&&<a href={p.portfolio} target="_blank" rel="noreferrer">Open portfolio ↗</a>}
    <div className="diff">{stats.map(r=><article key={r.role}><b>{r.role==='buyer'?'As task giver':'As task taker'}</b><p>{r.total} projects · {r.active} active</p><strong>{r.completed} settled</strong><small>{r.withoutDispute} settled without a dispute · {r.mutual} mutually approved · {r.disputed} disputed overall</small></article>)}</div>
    {self&&<button type="button" className="outline small" onClick={()=>setEditing(true)}>Edit profile</button>}
   </>}
   <small role="status">{status}</small>
 </section>
}

export function SplitAdvice({api,deal,fmt,speak}){
 const [result,setResult]=useState(deal.insight),[loading,setLoading]=useState(false);
 async function check(){
   setLoading(true);
   try{setResult(await api('/deals/'+deal.id+'/insight','POST',{revision:deal.revision}))}
   catch{setResult({...deal.insight,check:'Using the latest evidence checklist. Check the agreement before proposing a split.'})}
   finally{setLoading(false)}
 }
 if(!result)return null;
 function useSplit(e){
  const fields=e.currentTarget.form.elements;
  fields.namedItem('release').value=(result.release/100).toFixed(2);
  fields.namedItem('reason').value=result.reason;
 }
 return <section className="insight">
   <b>Mediary suggests</b><h3>{result.title}</h3>
   {result.check&&<p>{result.check}</p>}<p>{result.reason}</p>
   <strong>Release {fmt(result.release)} · Refund {fmt(result.refund)}</strong>
   <small>Illustrative split of the remaining balance. Both participants decide.</small>
   <div className="actions">
   <button type="button" className="small primary" onClick={useSplit} disabled={loading}>Use this split</button>
   <button type="button" className="small outline" disabled={loading} onClick={check}>{loading?'Reviewing…':'Ask Mediary to review'}</button>
   <button type="button" className="small outline" onClick={()=>speak(result.speech)}>Listen</button>
   </div>
 </section>
}
