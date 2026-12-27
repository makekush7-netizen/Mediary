import {DraftAssistant,TrackRecord,SplitAdvice} from './QuestTools.jsx';import Account from './Account.jsx';
import {supabase,authHeaders,subscribeToQuest} from './supabase.js';
import React,{useState,useEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import Avatar from './avatar/Avatar.jsx';
import {useNarration} from './useNarration.js';
import './style.css';
const fmt=n=>'₹'+(n/100).toLocaleString('en-IN',{maximumFractionDigits:2});
const stageNames=['Clarify','Agree','Fund','Deliver','Settle'];
const step={clarifying:0,awaiting_approval:1,agreed:2,funded:3,review:4,disputed:4,settled:5};
const roles=['buyer','seller'];
const baseScope=['Five-page website','Mobile responsiveness','Two revisions','Deployment'];
function Icon({name,size=20}){const paths={mute:<><path d="M3 9v6h4l5 4V5L7 9H3"/><path d="m16 9 6 6m0-6-6 6"/></>,volume:<><path d="M3 9v6h4l5 4V5L7 9H3"/><path d="M16 9c2 2 2 4 0 6m3-9c4 4 4 8 0 12"/></>,replay:<><path d="M3 11a9 9 0 1 1 3 7M3 4v7h7"/></>,check:<path d="m5 12 4 4 10-10"/>,arrow:<path d="m9 5 7 7-7 7"/>,link:<><path d="M10 13l4-4m-6 7-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m2 1 2-2a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0" transform="translate(2 0) scale(.9)"/></>,close:<path d="m6 6 12 12M18 6 6 18"/>};return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>}
async function api(path,method='GET',body,token){const res=await fetch('/api'+path,{method,headers:{...await authHeaders(),...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});const data=await res.json();if(!res.ok){const e=Error(data.error||'Request failed');e.status=res.status;throw e}return data}
function Modal({title,close,children}){const ref=useRef();useEffect(()=>{ref.current?.showModal()},[]);return <dialog ref={ref} onCancel={e=>{e.preventDefault();close()}}><div className="modal-head"><h2>{title}</h2><button className="iconbtn" aria-label="Close dialog" onClick={close}><Icon name="close"/></button></div>{children}</dialog>}
function App({user,config}){
 const [online,setOnline]=useState(false);
 const [lastRead,setLastRead]=useState('');


 const [loaded,setLoaded]=useState(false);
 const [search,setSearch]=useState('');
 const [filter,setFilter]=useState('All');
 function filteredRooms(){return rooms.filter(r=>{
   if(!r.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))return false;
   if(filter==='Invites')return r.invited;
   if(filter==='Completed')return r.state==='settled';
   if(filter==='In progress')return !r.invited&&r.state!=='settled';
   return true;
 })}
 const [deal,setDeal]=useState(null),[rooms,setRooms]=useState([]),[tokens,setTokens]=useState({}),[role,setRole]=useState('buyer'),[tab,setTab]=useState('Agreement'),[page,setPage]=useState('room'),[modal,setModal]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[health,setHealth]=useState({}),[message,setMessage]=useState(''),[copied,setCopied]=useState(false),[guest,setGuest]=useState(false),[suggestion,setSuggestion]=useState(null);
 const scopeRef=useRef(null);
 const mic=useRef(null);
 const [listening,setListening]=useState(false);
 const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
 useEffect(()=>()=>{mic.current?.abort();mic.current=null;setListening(false)},[deal?.id,role,tab]);
 function dictate(){
   if(mic.current){mic.current.stop();return}
   const input=new Recognition();
   input.lang='en-IN';
   input.onresult=e=>{
     if(mic.current===input)setMessage(previous=>[previous,e.results[0][0].transcript].filter(Boolean).join(' '));
   };
   input.onerror=e=>{if(e.error!=='aborted')setError('Voice input unavailable. Enter the message by keyboard.')};
   input.onend=()=>{if(mic.current===input)mic.current=null;setListening(false)};
   voice.stop();
   mic.current=input;
   try{input.start();setListening(true)}catch{mic.current=null;setError('Could not start voice input.')}
 }
 const voice=useNarration(health.cartesia),lastSpoken=useRef(null),init=useRef(false);
 const query=new URLSearchParams(location.search);
 const inviteToken=new URLSearchParams(location.hash.slice(1)).get('invite')||query.get('invite');
 async function loadRoom(id,t,r='buyer'){const next=await api('/deals/'+id,'GET',null,t?.[r]);setTokens(t);setRole(r);setMessage('');setDeal(next);setPage('room');setTab('Agreement');setError('')}
 async function load(){try{setHealth(config);if(user){
    const list=await api('/deals');
    setRooms(list);setPage('deals');setLoaded(true);
    if(location.hash==='#invites')setFilter('Invites');
    if(location.hash==='#create')setModal({type:'create'});
    const linked=list.find(r=>r.id===query.get('deal'));
    if(query.get('deal')&&!linked)setError('This quest is private. Sign in with the email that received the invitation.');
    if(linked?.invited)setFilter('Invites');
    if(linked&&!linked.invited){
      const current=await api('/deals/'+linked.id);
      setRole(linked.role);setDeal(current);setPage('room');
      const session=query.get('checkout');
      if(session&&!current.paymentPending)history.replaceState(null,'','/?deal='+linked.id);if(session&&linked.role==='buyer'&&current.paymentPending?.id===session){
        const extra=current.amendments.find(a=>a.status==='awaiting_topup');
        const ref=extra||current.versions.at(-1);
        if(ref&&!current.ledger.some(entry=>entry.paymentId===session)){
          try{
            const confirmed=await api('/deals/'+linked.id+'/action','POST',{
              revision:current.revision,action:extra?'topup':'fund',payload:{id:ref.id,checkout:session}
            });
            setDeal(confirmed);
            history.replaceState(null,'','/?deal='+linked.id);
          }catch(e){setError('Payment confirmation pending. '+e.message)}
        }
      }
    }
    return
  }if(inviteToken&&query.get('deal')){let r=query.get('role')||'seller';setGuest(true);await loadRoom(query.get('deal'),{[r]:inviteToken},r);return}const list=await api('/deals');setRooms(list);const chosen=list.find(x=>x.id===sessionStorage.getItem('mediary-room'))||list.find(x=>x.demo)||list[0];if(chosen)await loadRoom(chosen.id,chosen.tokens);else{setLoaded(true);setPage('deals')}if(location.hash==='#new'){setPage('deals');setModal({type:'create'})}}catch(e){setError(e.message)}}
 useEffect(()=>{if(!init.current){init.current=true;load()}},[]);
 useEffect(()=>{if(!deal)return;if(!guest)sessionStorage.setItem('mediary-room',deal.id);const id=deal.mediator?.id;if(lastSpoken.current&&lastSpoken.current!==id&&!voice.muted)voice.play(deal.insight?.speech||deal.mediator.text);lastSpoken.current=id},[deal?.mediator?.id]);
 useEffect(()=>{if(!deal||busy||user)return;let live=true;const timer=setInterval(()=>api('/deals/'+deal.id,'GET',null,tokens?.[role]).then(d=>{if(live&&(d.revision>deal.revision||d.createdAt!==deal.createdAt))setDeal(d)}).catch(()=>{}),1200);return()=>{live=false;clearInterval(timer)}},[deal?.id,deal?.revision,role,busy,tokens]);
 useEffect(()=>{
   if(!user||!deal)return;
   let active=true;
   async function refresh(){
     try{
       const d=await api('/deals/'+deal.id);
       if(active)setDeal(old=>old?.id===d.id&&d.revision>old.revision?d:old);
     }catch{if(active)setOnline(false)}
   }
   const stop=config.supabase?subscribeToQuest(deal.id,refresh,setOnline):()=>{};
   const timer=setInterval(refresh,config.supabase?15000:2200);
   return ()=>{active=false;stop();clearInterval(timer)};
 },[user?.id,deal?.id]);
 useEffect(()=>{
   if(!user||page!=='deals')return;
   const timer=setInterval(()=>api('/deals').then(setRooms).catch(()=>{}),8000);
   return ()=>clearInterval(timer);
 },[user?.id,page]);
 async function enter(room){
   try{
     if(!room.invited){
       await loadRoom(room.id,room.tokens,room.role);
       if(user)history.pushState(null,'','/?deal='+room.id);
       return;
     }
     const result=await api('/deals/'+room.id+'/accept','POST',{});
     setDeal(result.deal);setRole(result.role);setPage('room');setTab('Messages');setMessage('');setError('');if(user)history.pushState(null,'','/?deal='+result.deal.id);
   }catch(e){setError(e.message)}
 }
 const v=deal?.versions.at(-1),amend=deal?.amendments.find(a=>['pending','awaiting_topup'].includes(a.status)),proposal=deal?.settlements.find(s=>s.status==='pending'),active=step[deal?.state]??0;
 const name=r=>deal?.participants[r].name;
 useEffect(()=>{
   if(!user)return;
   const navigate=async()=>{
     if(location.hash==='#home')return;
     setModal(null);setError('');setSearch('');
     try{
       const list=await api('/deals');
       setRooms(list);
       const id=new URLSearchParams(location.search).get('deal');
       const target=list.find(q=>q.id===id&&!q.invited);
       if(target)await loadRoom(id,null,target.role);
       else{setPage('deals');setFilter(location.hash==='#invites'?'Invites':'All')}
     }catch(e){setError(e.message)}
   };
   window.addEventListener('popstate',navigate);
   return ()=>window.removeEventListener('popstate',navigate);
 },[user?.id]);
 const incoming=deal?.messages.findLast(m=>m.actor!==role&&m.actor!=='mediator')?.id;
 useEffect(()=>{if(tab==='Messages')setLastRead(incoming)},[tab,incoming]);
 async function act(action,payload={}){if(busy)return false;setBusy(true);setError('');try{let d=await api('/deals/'+deal.id+'/action','POST',{action,payload,revision:deal.revision},tokens?.[role]);if(d.redirect){location.assign(d.redirect);return false}if(!d.paymentPending&&query.has('checkout'))history.replaceState(null,'','/?deal='+d.id);setDeal(current=>current.id===d.id&&current.revision>d.revision?current:d);return true}catch(e){setError(e.message);if(e.status===409){try{setDeal(await api('/deals/'+deal.id,'GET',null,tokens?.[role]));}catch{}}return false}finally{setBusy(false)}}
 async function reset(snapshot){setBusy(true);setError('');try{const x=await api('/demo/reset','POST',{snapshot});setTokens(x.tokens);setRole('buyer');setDeal(x.deal);setPage('room');setTab('Agreement');setModal(null);setRooms(await api('/deals'))}catch(e){setError(e.message)}finally{setBusy(false)}}
 async function create(e){e.preventDefault();const f=new FormData(e.currentTarget);setBusy(true);setError('');try{const result=await api('/deals','POST',{creator:f.get('creator'),invite:f.get('invite'),title:f.get('title'),buyer:f.get('buyer'),seller:f.get('seller'),amount:Math.round(Number(f.get('amount'))*100),description:f.get('description')});setDeal(result.deal);setTokens(result.tokens||{});setRole(result.role||f.get('creator')||'buyer');if(user)history.pushState(null,'','/?deal='+result.deal.id);setMessage('');setPage('room');setTab('Agreement');setRooms(await api('/deals'));setModal(null);setFilter('All');setSearch('')}catch(e){setError(e.message)}finally{setBusy(false)}}
 async function invite(){
   if(user){
     const link=new URL('/',location.origin);
     link.searchParams.set('deal',deal.id);
     try{await navigator.clipboard.writeText(link.href);setCopied(true);setTimeout(()=>setCopied(false),2000)}
     catch{setModal({type:'invite',url:link.href})}
     return;
   }
   const r=role==='buyer'?'seller':'buyer';const url=new URL(location.href);url.search='';url.searchParams.set('deal',deal.id);url.searchParams.set('role',r);url.hash=new URLSearchParams({invite:tokens[r]}).toString();try{await navigator.clipboard.writeText(url.href);setCopied(true);setTimeout(()=>setCopied(false),2000)}catch{setModal({type:'invite',url:url.href})}}
 async function send(e){e.preventDefault();if(listening)return;const funding=deal.state==='agreed'&&role==='buyer'&&/\b(fund|hold|deposit|lock)\b/i.test(message);
 if(funding&&/\d/.test(message)&&!message.replace(/[₹,]/g,'').match(/\b\d+(?:\.\d+)?\b/g)?.every(n=>Number(n)===v.amount/100)){setError('Enter the exact agreement amount of '+fmt(v.amount));return}
 const requestAgent=e.nativeEvent.submitter?.value==='mediate'||['review','disputed'].includes(deal.state)&&/\b(release|pay|refund|settle|split)\b/i.test(message);
 if(await act(funding?'holdRequest':user&&!requestAgent?'chat':'message',funding?{id:v.id}:{text:message})){setMessage('');if(deal.state==='funded'&&!amend&&/scope change|extra|add|integrat/i.test(message))setTab('Agreement')}}
 const btn=(label,fn,cls='primary',disabled=false)=><button className={cls} onClick={fn} disabled={busy||disabled}>{label}</button>;
 async function suggest(){setBusy(true);setError('');try{const x=await api('/deals/'+deal.id+'/suggest','POST',{answers:scopeRef.current?.value||''},tokens?.[role]);setSuggestion(x);if(x.scope.length&&scopeRef.current)scopeRef.current.value=x.scope.join('\n')}catch(e){setError(e.message)}finally{setBusy(false)}}
 function Approval({list}){return <div className="approvals">{roles.map(r=><span key={r}><i className={list.includes(r)?'approved':'pending-mark'}>{list.includes(r)&&<Icon name="check" size={15}/>}</i>{name(r)} {list.includes(r)?'approved':'pending'}</span>)}</div>}
 function Activity(){return <section className="activity-list">{[...deal.audit].reverse().map(a=><article key={a.id}><i/><div><strong>{a.event}</strong><p>{a.actor==='mediator'?'Mediary':name(a.actor)}{a.detail?' · '+a.detail:''}</p></div><time>{new Date(a.at).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})}</time></article>)}</section>}
 function Evidence(){return <section className="details"><h2>Delivery evidence</h2>{(deal.assessment||[]).map(a=><article className="evidence-row" key={a.obligationId}><div><b>{a.title}</b><small>{a.reason}</small>{deal.evidence.filter(e=>e.obligationId===a.obligationId).map(e=><div className="evidence-item" key={e.id}><p>{e.text}</p>{e.link&&<a href={e.link} target="_blank" rel="noreferrer">Open submitted link ↗</a>}{e.file&&<a download={e.file.name} href={'data:application/octet-stream;base64,'+e.file.data}>{e.file.name} ↓</a>}</div>)}</div><div><span className="pill">{a.status}</span>{role==='buyer'&&a.evidenceIds.length>0&&!deal.milestoneReviews?.some(r=>r.status==='released'&&r.evidenceIds.includes(a.evidenceIds.at(-1)))&&!proposal&&['funded','review','disputed'].includes(deal.state)&&<div className="actions">{['accepted','changes'].map(decision=><button key={decision} className="outline small" disabled={busy||a.decision===decision||!!deal.milestoneReviews?.some(r=>r.status==='pending')} onClick={()=>act('evaluateEvidence',{obligationId:a.obligationId,id:a.evidenceIds.at(-1),decision})}>{decision==='accepted'?'Accept proof':'Request changes'}</button>)}</div>}</div>{role==='seller'&&!proposal&&!deal.milestoneReviews?.some(r=>r.status==='pending')&&['funded','review','disputed'].includes(deal.state)&&btn('Add evidence',()=>setModal({type:'evidence',id:a.obligationId,title:a.title}),'small outline')}</article>)}{!v&&<p>Compile an agreement first.</p>}{role==='seller'&&deal.state==='funded'&&btn('Submit delivery',()=>act('submit'), 'primary',!deal.evidence.length||!!amend||!!deal.milestoneReviews?.some(r=>r.status==='pending'))}</section>}
 useEffect(()=>{
   if(tab==='Messages'){
     const box=document.querySelector('.messages');
     if(box)box.scrollTop=box.scrollHeight;
   }
 },[deal?.messages.length,tab]);
 function Hold(){
   const ready=['review','disputed'].includes(deal.state);
   if(!['agreed','funded','review','disputed','settled'].includes(deal.state))return null;
   return <aside className="money-chat">
     <div><b>{deal.state==='settled'?'Final receipt':deal.state==='agreed'?'Ready to fund':'Held by Mediary'}</b>
       <small>{health.payment==='stripe-test'?'Stripe sandbox · simulated releases':'Simulated INR · no real money'}</small></div>
     <strong>{fmt(deal.state==='agreed'?v.amount:deal.balances.held)}</strong>
     {deal.state==='agreed'&&role==='buyer'&&!deal.paymentPending&&btn((health.payment==='stripe-test'?'Open test checkout · ':'Confirm hold · ')+fmt(v.amount),()=>act('fund',{id:v.id}),'white')}
     {deal.state==='funded'&&<p>Waiting for delivery. {role==='seller'?'Add evidence and submit your work.':'Review the evidence before requesting release.'}</p>}
     {ready&&!proposal&&<p>Try “Release 80% and refund the rest” or “Refund ₹500”. Both people must approve.</p>}
     {proposal&&<><p>To task taker <b>{fmt(proposal.release)}</b> · Refund <b>{fmt(proposal.refund)}</b></p>
       <Approval list={proposal.approvals}/>
       {btn('Review split',()=>setModal({type:'settlement'}),'white')}</>}
     {deal.state==='settled'&&<p>Released {fmt(deal.balances.release)} · Refunded {fmt(deal.balances.refund)}</p>}
   </aside>
 }
 function Messages(){return <section className="details"><h2>{user?'Quest chat':'Deal conversation'}</h2><Hold/><div className="messages">{deal.messages.map(m=><article className={'msg '+m.actor} key={m.id}><strong>{m.actor==='mediator'?'Mediary':name(m.actor)}</strong><p>{m.text}</p><small>{new Date(m.at).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})}</small></article>)}</div>{deal.state!=='settled'&&<form className="message-form" onSubmit={send}><input value={message} onChange={e=>setMessage(e.target.value)} placeholder={proposal?"Discuss the proposed split…":deal.state==="agreed"?"Ask Mediary to hold the agreed amount…":["review","disputed"].includes(deal.state)?"How should I split the funds?":"Message your partner…"} aria-label="Message" required/>{Recognition&&<button type="button" className="outline small" onClick={dictate} disabled={busy}>{listening?'Stop':'Dictate'}</button>}<button className="primary" disabled={busy||listening||!message.trim()}>Send</button>{user&&<button type="submit" value="mediate" className="outline" disabled={busy||listening||!message.trim()}>Ask Mediary</button>}</form>}{!user&&deal.state==='funded'&&!amend&&btn('Try demo scope change',()=>act('message',{text:'Please add payment gateway integration.'}),'outline small')}</section>}
 function Agreement(){return <div className="card-grid"><section className="agreement card"><div className="corner"/><h2>{v?'Agreement v'+v.number:'Draft agreement'}</h2>{v?<><Approval list={v.approvals}/><hr/><h3>Obligations</h3><ul className="obligations">{v.obligations.map(o=><li key={o.id}><span className={'boxmark '+(deal.evidence.some(e=>e.obligationId===o.id)?'has-evidence':'')}>{deal.evidence.some(e=>e.obligationId===o.id)&&<Icon name="check" size={14}/>}</span>{o.title}</li>)}</ul><Milestones {...{v,deal,role,amend,btn,act,setTab}}/><div className="agreement-foot"><span>Deadline · {v.deadline}</span>{deal.versions.length>1&&btn('Versions',()=>setModal({type:'versions'}),'textbtn')}</div>{deal.state==='awaiting_approval'&&<div className="actions">{btn(v.approvals.includes(role)?'Your approval recorded':'Approve as '+name(role),()=>act('approveAgreement',{id:v.id}),'primary',v.approvals.includes(role))}{btn('Edit draft',()=>(setSuggestion(null),setModal({type:'compile'})),'outline')}</div>}</>:<><p className="description">{deal.description}</p><hr/><h3>Clarify requirements</h3><ul className="questions"><li>What exactly must be delivered?</li><li>Which revisions are included?</li><li>When is the work due?</li></ul>{btn('Compile agreement',()=>(setSuggestion(null),setModal({type:'compile'})))}</>}</section>
 <div className="side-cards">{amend?<section className="amendment card"><h2>Proposed amendment</h2><hr/><div className="change"><span>{amend.title}</span><strong>+ {fmt(amend.additional)}</strong></div><div className="actions">{btn(amend.status==='awaiting_topup'?'Review top-up':'Review',()=>setModal({type:'amend'}),'white')}{btn('Decline',()=>act('declineAmendment',{id:amend.id}),'outline')}</div></section>:<section className="next-card card"><h2>{deal.state==='settled'?'Deal complete':deal.state==='disputed'?'Dispute review':'Next step'}</h2><p>{({clarifying:'Define the deliverables before committing.',awaiting_approval:'Both parties must approve this version.',agreed:health.payment==='stripe-test'?'Open Stripe sandbox to test the agreed amount.':'The buyer can record simulated funding.',funded:'Submit work or propose a change to the approved scope.',review:'Review the submitted evidence and propose settlement.',disputed:'Review evidence and propose a fair distribution.',settled:'The simulated ledger has been settled.'})[deal.state]}</p>{deal.state==='funded'&&btn('Add scope change',()=>setModal({type:'change'}),'outline')}{['review','disputed'].includes(deal.state)&&proposal&&btn('Review settlement',()=>setModal({type:'settlement'}),'white')}</section>}
 <section className="funding card"><h2>{deal.state==='settled'?'Settled':deal.balances.fund?'Funded':'Deal value'}</h2><hr/><strong className="amount">{fmt(deal.balances.fund||deal.amount)}</strong><small>{health.payment==='stripe-test'?'Stripe sandbox · ledger settlement':'Simulated funds'} · no real money</small>{deal.balances.fund>0&&<div className="fund-meta"><span>Held {fmt(deal.balances.held)}</span><span>Released {fmt(deal.balances.release)}</span>{deal.balances.refund>0&&<span>Refunded {fmt(deal.balances.refund)}</span>}</div>}{deal.state==='agreed'&&btn(role==='buyer'?'Fund deal':'Awaiting buyer',()=>act('fund',{id:v.id}),'white',role!=='buyer')}</section></div></div>}
 if(!deal&&!loaded)return <main className="loading"><div className="brand"><span className="logo"/>mediary.</div><p>{error||'Loading your Deal Room…'}</p>{error&&<button onClick={load}>Retry</button>}</main>;
 function overview(which='All'){
   setFilter(which);setPage('deals');setSearch('');setError('');
   if(user)history.pushState(null,'',which==='Invites'?'/#invites':'/#quests');
   api('/deals').then(setRooms).catch(e=>setError(e.message));
 }
 const invites=rooms.filter(x=>x.invited).length;
 return <><header className="app-header">
  <button className="brand" onClick={()=>location.hash='home'}><span className="logo"/><span>mediary.</span></button>
  {!guest&&<nav aria-label="Workspace">
    <button className={page==='deals'&&filter!=='Invites'?'selected':''} onClick={()=>overview()}>Quests</button>
    {user&&<button className={page==='deals'&&filter==='Invites'?'selected':''} onClick={()=>overview('Invites')}>Invites {invites||''}</button>}
    {deal&&<button className={page==='room'?'selected':''} onClick={()=>setPage('room')}>Room</button>}
    {deal&&<button className={page==='activity'?'selected':''} onClick={()=>setPage('activity')}>Activity</button>}
  </nav>}
  <div className="workspace-buttons">{!guest&&<button className="primary create" onClick={()=>{setError('');setModal({type:'create'})}}>+ New quest</button>}
  {user&&<button className="account-chip" aria-label="Account" title="Your account" onClick={()=>setModal({type:'account'})}>{user.email.slice(0,1).toUpperCase()}</button>}</div>
 </header>
 {page!=='deals'&&deal&&!guest&&<div className="crumbs"><button onClick={()=>overview()}>← All quests</button><span>/</span><button onClick={()=>setPage('room')}>{deal.title}</button>{page==='activity'&&<span>/ Activity</span>}</div>}
 {page==='deals'?<main className="secondary"><div className="title-row"><h1>{user?'Your quests':'Your deals'}</h1>{user?<button className="outline" onClick={()=>location.hash='home'}>Home ↗</button>:<button className="outline" onClick={()=>reset(false)}>Start demo from scratch</button>}</div>
 {user&&<><div className="workspace-info"><p className="identity-line">Signed in as {user.email}{!config.supabase?' · Saved on this PC':''}</p>{rooms.length>0&&<input aria-label="Search quests" type="search" placeholder="Search quests…" value={search} onChange={e=>setSearch(e.target.value)}/>}</div><div className="tabs">{['All','Invites','In progress','Completed'].map(key=><button key={key} className={filter===key?'selected':''} onClick={()=>setFilter(key)}>{key}{key==='Invites'?' ('+rooms.filter(x=>x.invited).length+')':''}</button>)}</div>{rooms.length>0&&!filteredRooms().length&&<p>{search?'No quests match your search.':'No quests in this view.'}</p>}</>}
 {error&&<p role="alert">{error}</p>}
 {user&&rooms.length>0&&<p className="invite-help">Invitations are matched to your signed-in email.</p>}
 {!rooms.length&&<section className="empty-quest"><h2>Create your first quest</h2><p>Describe the work, agree on a price and invite your partner by email. They’ll see the invitation here when they sign in.</p><button className="primary" onClick={()=>setModal({type:'create'})}>New quest</button></section>}<div className="room-list">{filteredRooms().map(r=><button className={'room-tile '+(r.invited?'inbox-tile':'')} key={r.id} onClick={()=>enter(r)}><span><strong>{r.title}</strong><small>{r.invited?'Accept invitation · ':r.role?(r.role==='buyer'?'Task giver · ':'Task taker · '):r.demo?'Seeded demo · ':''}{r.state.replaceAll('_',' ')}</small></span><Icon name="arrow"/></button>)}</div></main>:page==='activity'?<main className="secondary"><button className="textbtn" onClick={()=>setPage('room')}>← Back to deal</button><h1>Quest activity</h1><p>{deal.title}</p><Activity/></main>:<main className="workspace">
 <section className="work"><div className="title-row"><h1>{deal.title}</h1><span className="mode">{health.payment==='stripe-test'?'Stripe sandbox':user?'Simulated funds':'Test mode'}</span></div><p className="subtitle">Agreement between {name('buyer')} and {name('seller')}</p>
 <div className="role-row">{user?<><button className="textbtn" onClick={invite}>{copied?'Copied!':'Copy quest link'}</button>{health.supabase&&btn('Partner profile',()=>setModal({type:'partner'}),'textbtn')}<strong>{role==='buyer'?'Task giver':'Task taker'} · {name(role)}</strong><span>{!config.supabase?'Saved on this PC':online?'● Live':'Syncing'} · {user.email}</span></>:guest?<span>Viewing as {name(role)}</span>:<><span>Demo perspective</span><div className="role-switch">{roles.map(r=><button key={r} className={role===r?'active':''} onClick={()=>{setMessage('');setRole(r)}} disabled={busy}>{name(r)}</button>)}</div><button className="textbtn invite" onClick={invite}><Icon name="link" size={16}/>{copied?'Copied!':'Invite'}</button></>}</div>
 {deal.paymentPending&&<section className="card pending-payment"><h2>Stripe sandbox checkout</h2><p>{fmt(deal.paymentPending.amount)} awaiting verification. Quest changes are paused until checkout is resolved.</p>{role==='buyer'&&<div className="actions">{btn('Resume or verify',()=>act(deal.paymentPending.action,{id:deal.paymentPending.target}))}{btn('Cancel checkout',()=>act(deal.paymentPending.action,{id:deal.paymentPending.target,cancel:true}),'outline')}</div>}</section>}{deal.insight&&<section className="insight" role="status"><strong>Mediary suggests</strong><h3>{deal.insight.title}</h3><p>{deal.insight.reason}</p><div className="actions">{tab!=='Evidence'&&btn('Review evidence',()=>setTab('Evidence'),'small primary')}{btn('Listen',()=>voice.muted?voice.toggle(deal.insight.speech):voice.play(deal.insight.speech),'outline small')}</div></section>}<div className="steps">{stageNames.map((s,i)=><div key={s} className={'step '+(i<active?'done':i===active?'current':'')}><div className="dot">{i<active&&<Icon name="check" size={16}/>}</div><span>{s}</span></div>)}</div>
 <div className="tabs" role="tablist">{['Agreement','Messages','Evidence','Activity'].map(s=><button key={s} role="tab" aria-selected={tab===s} className={tab===s?'selected':''} onClick={()=>setTab(s)}>{user&&s==='Messages'?'Chat'+(incoming&&lastRead!==incoming?' •':''):s}</button>)}</div>
 {error&&<div className="error" role="alert">{error}<button className="textbtn" onClick={()=>setError('')}>Dismiss</button></div>}
 {tab==='Agreement'&&['agreed','review','disputed'].includes(deal.state)&&!proposal&&<div className="chat-route"><span>{deal.state==='agreed'?'Ask Mediary to hold the agreed amount.':'Describe a release or refund in chat.'}</span><button onClick={()=>setTab('Messages')}>Open chat ↗</button></div>}
 {tab==='Agreement'?Agreement():tab==='Messages'?Messages():tab==='Evidence'?Evidence():Activity()}
 {['review','disputed'].includes(deal.state)&&<section className="review-actions"><h3>{deal.state==='disputed'?'Funds held · dispute review':'Delivery ready for review'}</h3>{deal.dispute&&<p>{deal.dispute}</p>}{deal.state==='disputed'&&deal.review&&<article className="suggestion"><b>Mediary’s evidence review</b><p>{deal.review.summary}</p><p>{deal.review.findings}</p></article>}<div className="actions">{btn('Inspect evidence',()=>setTab('Evidence'),'outline')}{proposal?btn('Review settlement',()=>setModal({type:'settlement'})):((role==='buyer'||deal.state==='disputed')&&btn('Propose settlement',()=>setModal({type:'settlement'})))}{deal.state==='review'&&role==='buyer'&&btn('Raise dispute',()=>setModal({type:'dispute'}),'outline')}</div></section>}
 {deal.state==='settled'&&<section className="receipt"><h3>Settlement receipt</h3><p>{fmt(deal.balances.fund)} funded · {fmt(deal.balances.release)} released · {fmt(deal.balances.refund)} refunded · {fmt(deal.balances.held)} held</p><small>Agreement v{v.number} · mutually authorized · simulated only</small></section>}
 <footer className="footer"><span>{health.persistence}</span>{!guest&&deal.demo&&<div><button className="textbtn" onClick={()=>setModal({type:'reset'})}>Reset demo</button></div>}</footer></section>
 <aside className="mediator card"><div className="mediator-head"><h2>Mediary <span>· AI mediator</span></h2><div className="audio-controls"><button className="iconbtn" onClick={()=>voice.toggle(deal.insight?.speech||deal.mediator.text)} aria-label={voice.muted?'Enable voice':'Mute voice'} title={voice.muted?'Enable voice':'Mute voice'}><Icon name={voice.muted?'mute':'volume'} size={23}/></button><button className="iconbtn" title="Replay caption" aria-label="Replay caption" onClick={()=>{if(voice.muted)voice.toggle(deal.insight?.speech||deal.mediator.text);else voice.play(deal.insight?.speech||deal.mediator.text)}}><Icon name="replay" size={25}/></button></div></div>
 <div className="avatar-area"><Avatar activity={busy?'thinking':voice.activity} mouthOpen={voice.mouthOpen} modelUrl={health.avatarUrl||'/avatars/mediary.vrm'} style={{height:'100%'}}/></div>
 <div className="caption"><div className="caption-meta"><span className="live-dot"/>{busy?'Thinking':voice.activity==='thinking'?'Preparing voice':voice.activity==='speaking'?'Speaking':'Ready'} <span>· {voice.audioMode}</span></div><p aria-live="polite">{deal.mediator?.text}</p><small>Mediary suggests</small></div></aside></main>}
 {modal&&<Modal title={({partner:'Partner profile',account:'Your account',create:user?'Create a quest':'Create a Deal Room',compile:'Compile agreement',amend:'Review amendment',versions:'Agreement history',change:'Request a change',evidence:'Submit evidence',dispute:'Raise a dispute',settlement:'Settlement proposal',reset:'Reset demo',invite:'Invite participant'})[modal.type]} close={()=>setModal(null)}>
 {error&&<p className="error" role="alert">{error}</p>}
 {modal.type==='partner'&&<TrackRecord api={api} path={'/deals/'+deal.id+'/partner'}/>}{modal.type==='account'&&user&&<div className="profile-info"><h3>{user.user_metadata?.full_name||user.email.split('@')[0]}</h3><p>{user.email}</p>{health.supabase&&<TrackRecord api={api} path="/profile"/>}<div className="actions"><button className="primary" onClick={()=>{setModal(null);overview()}}>My quests</button><button className="outline" onClick={()=>{setModal(null);overview('Invites')}}>Invitations ({invites})</button><button className="outline" onClick={()=>supabase.auth.signOut({scope:'local'})}>Sign out</button></div></div>}
 {modal.type==='create'&&<form onSubmit={create}>{user&&<DraftAssistant api={api}/>}<label>My role<select name="creator"><option value="buyer">Task giver</option><option value="seller">Task taker</option></select></label>{user&&<label>Partner’s sign-in email<input type="email" name="invite" required placeholder="partner@example.com"/></label>}<label>Quest title<input name="title" placeholder="Portfolio website" required maxLength="100"/></label><div className="form-two"><label>Buyer<input name="buyer" required placeholder="Kavya"/></label><label>Seller<input name="seller" required placeholder="Arjun"/></label></div><label>Amount (INR)<input name="amount" type="number" min="1" step=".01" required defaultValue="10000"/></label><label>Initial requirements<textarea name="description" placeholder="Build a portfolio website…" required/></label><button className="primary" disabled={busy}>{user?'Create and invite':'Create Deal Room'}</button></form>}
 {modal.type==='compile'&&<form onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(await act('compile',{firstMilestone:Math.round(Number(f.get('firstMilestone'))*100),scope:String(f.get('scope')).split('\n').map(s=>s.trim()).filter(Boolean),deadline:f.get('deadline'),versionId:v?.id??null}))setModal(null)}}><p>Clarify the actual requirements with both participants. Each line becomes a separate obligation.</p><label>Deliverables and acceptance criteria<textarea ref={scopeRef} name="scope" rows="6" required defaultValue={v?v.obligations.map(o=>o.title).join('\n'):deal.demo?baseScope.join('\n'):''} placeholder="One measurable deliverable per line"/></label><button type="button" className="outline small" disabled={busy} onClick={suggest}>Ask Mediary to structure requirements</button>{suggestion&&<div className="suggestion"><small>Mediary suggests</small>{suggestion.questions.map(q=><p key={q}>{q}</p>)}</div>}<label>First milestone · ₹ (optional)<input name="firstMilestone" type="number" min="0" step="0.01" max={(deal.amount-1)/100} placeholder="Leave blank for a single delivery" defaultValue={v?.milestones?.length>1?v.milestones[0].amount/100:''}/></label><small>The first deliverable earns this amount. The rest goes to final delivery. Both parties approve the split.</small><label>Agreed deadline<input name="deadline"  type="date" required defaultValue={v?.deadline||'2027-01-10'}/></label><p className="muted">Editing generates a new draft and clears approvals for the new version.</p><button className="primary" disabled={busy}>Generate agreement</button></form>}
 {modal.type==='amend'&&amend&&<><p>Agreement v{amend.baseNumber} stays active until the proposed terms have mutual approval and any top-up is funded.</p><div className="diff"><div><h3>Original obligations</h3>{amend.original.map(o=><p key={o}>{o}</p>)}</div><div><h3>Proposed addition</h3><p>{amend.title}</p><b>+ {fmt(amend.additional)}</b><p>+ {amend.deadlineDays} days</p></div></div><p>{amend.reason}</p><Approval list={amend.approvals}/>{!amend.approvals.length&&amend.status==='pending'&&<form className="compact-form" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);await act('editAmendment',{id:amend.id,title:f.get('title'),amount:Math.round(Number(f.get('amount'))*100),days:Number(f.get('days'))})}}><label>Additional obligation<input name="title" defaultValue={amend.title} required/></label><div className="form-two"><label>Top-up (INR)<input name="amount" type="number" min="0" step=".01" defaultValue={amend.additional/100}/></label><label>Extra days<input name="days" type="number" min="0" max="365" defaultValue={amend.deadlineDays}/></label></div><button className="outline small" disabled={busy}>Update terms</button></form>}<div className="actions">{amend.status==='awaiting_topup'?btn(role==='buyer'?'Fund '+fmt(amend.additional):'Awaiting buyer top-up',async()=>{if(await act('topup',{id:amend.id}))setModal(null)},'primary',role!=='buyer'):btn(amend.approvals.includes(role)?'Approval recorded':'Approve as '+name(role),async()=>{if(await act('approveAmendment',{id:amend.id})&&amend.additional===0)setModal(null)},'primary',amend.approvals.includes(role))}{btn('Decline',async()=>{if(await act('declineAmendment',{id:amend.id}))setModal(null)},'outline')}</div>{!guest&&!user&&<div className="modal-roles">{roles.map(r=>btn('View as '+name(r),()=>setRole(r),role===r?'primary small':'outline small'))}</div>}</>}
 {modal.type==='amend'&&!amend&&<p>Amendment resolved. Close this dialog to view the agreement.</p>}
 {modal.type==='versions'&&deal.versions.map(a=><section className="version" key={a.id}><h3>Version {a.number} {a.id===v.id?'· current':''}</h3><p>{fmt(a.amount)} · {a.deadline}</p><ul>{a.obligations.map(o=><li key={o.id}>{o.title}</li>)}</ul><Approval list={a.approvals}/><small>Hash: {a.hash.slice(0,16)}</small></section>)}
 {modal.type==='change'&&<form onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(await act('message',{text:f.get('text')}))setModal(null)}}><label>Requested change<textarea name="text" required defaultValue={deal.demo?'Please add payment gateway integration.':''}/></label><button className="primary" disabled={busy}>Ask Mediary</button></form>}
 {modal.type==='evidence'&&<form onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget),file=f.get('file');let attachment=null;if(file?.size){if(file.size>1000000){setError('Attachment must be under 1 MB');return}const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(const b of bytes)binary+=String.fromCharCode(b);attachment={name:file.name,type:file.type,data:btoa(binary)}}if(await act('evidence',{obligationId:modal.id,text:f.get('text'),link:f.get('link'),file:attachment}))setModal(null)}}><p>{modal.title}</p><label>Evidence description<textarea name="text" required placeholder="What was completed? How should it be reviewed?"/></label><label>Evidence link (optional)<input name="link" type="url" placeholder="https://…"/></label><label>Attachment (optional, up to 1 MB)<input name="file" type="file"/></label><button className="primary" disabled={busy}>Submit evidence</button></form>}
 {modal.type==='dispute'&&<form onSubmit={async e=>{e.preventDefault();if(await act('dispute',{reason:new FormData(e.currentTarget).get('reason')}))setModal(null)}}><p>Disputed funds remain held. Mediary cannot authorize payment.</p><label>Explain the concern<textarea name="reason" required placeholder="Which agreed obligation is not met?"/></label><button className="primary" disabled={busy}>Raise dispute</button></form>}
 {modal.type==='settlement'&&(proposal?<><p>{proposal.reason}</p><div className="diff"><div><h3>Release to seller</h3><strong>{fmt(proposal.release)}</strong></div><div><h3>Refund to buyer</h3><strong>{fmt(proposal.refund)}</strong></div></div><Approval list={proposal.approvals}/><div className="actions">{btn(proposal.approvals.includes(role)?'Approval recorded':'Approve as '+name(role),async()=>{if(await act('approveSettlement',{id:proposal.id}))if(proposal.approvals.length===1)setModal(null)},'primary',proposal.approvals.includes(role))}{btn('Decline',async()=>{if(await act('declineSettlement',{id:proposal.id}))setModal(null)},'outline')}</div>{!guest&&!user&&<div className="modal-roles">{roles.map(r=>btn('View as '+name(r),()=>setRole(r),role===r?'primary small':'outline small'))}</div>}</>:<form onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget),release=Math.round(Number(f.get('release'))*100);if(await act('proposeSettlement',{release,refund:deal.balances.held-release,reason:f.get('reason')}))setModal(null)}}><p>Held balance: <b>{fmt(deal.balances.held)}</b>. Both parties must approve; unused funds will be refunded.</p><SplitAdvice key={deal.revision} api={api} fmt={fmt} deal={deal} speak={t=>voice.muted?voice.toggle(t):voice.play(t)}/>{deal.assessment.map(a=><p key={a.obligationId} className="muted">{a.title} · {a.status}</p>)}<label>Release to seller (INR)<input name="release" type="number" min="0" max={deal.balances.held/100} step=".01" placeholder="Enter an amount or use a split" required/></label><label>Settlement reasoning<textarea name="reason" required placeholder="Explain your proposal"/></label><button className="primary" disabled={busy}>Propose distribution</button></form>)}
 {modal.type==='reset'&&<><p>Only the seeded demo deal will be reset. Your other Deal Rooms remain untouched.</p><div className="actions">{btn('Restore funded scene',()=>reset(true))}{btn('Start from clarification',()=>reset(false),'outline')}</div></>}
 {modal.type==='invite'&&<><p>Copy this local participant link. Open it in a second tab on this computer.</p><input readOnly value={modal.url} onFocus={e=>e.target.select()}/></>}
 </Modal>}</>
}
createRoot(document.getElementById('root')).render(<Account>{(user,config)=><App key={user?.id||'local'} user={user} config={config}/>}</Account>)

function Milestones({v,deal,role,amend,btn,act,setTab}){
 if(v.milestones?.length<2||!v.milestones)return null;
 const review=deal.milestoneReviews?.find(r=>r.status==='pending');
 return <section className="milestones"><h3>Milestone plan</h3>{v.milestones.map(m=>{
   const released=deal.ledger.some(e=>e.kind==='release'&&e.ref===m.id);
   const ready=m.obligationIds.every(id=>{const item=deal.evidence.findLast(e=>e.obligationId===id);return item&&item.decision!=='changes'});
   return <article key={m.id}><strong>{m.title} · {fmt(m.amount)}</strong>
     <p>{v.obligations.filter(o=>m.obligationIds.includes(o.id)).map(o=>o.title).join(' · ')}</p>
     {released?<b>Released in ledger</b>:review?.milestoneId===m.id?<><b>Awaiting task giver review</b>
       <div className="actions">{btn('View evidence',()=>setTab('Evidence'),'small outline')}
       {role==='buyer'&&<>{btn('Approve release · '+fmt(m.amount),()=>act('approveMilestone',{id:review.id}),'small primary')}
       {btn('Request changes',()=>act('declineMilestone',{id:review.id}),'small outline')}</>}</div></>:
       deal.state==='funded'&&m.amount<deal.balances.held&&role==='seller'&&!amend&&!review?
       ready?btn('Request partial release',()=>act('submitMilestone',{id:m.id}),'small primary'):btn('Add evidence',()=>setTab('Evidence'),'small outline'):null}
   </article>
 })}</section>
}
