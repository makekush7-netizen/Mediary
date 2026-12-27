import {proofQuality,recommendation} from './review.mjs';
import {moneyRequest,settlementIntent,settlementCaption} from './settlement-agent.mjs';
import {randomUUID,createHash} from 'node:crypto';
const uid=()=>randomUUID();
const timestamp=()=>new Date().toISOString();
export const roles=['buyer','seller'];
export const fail=(condition,message)=>{if(!condition)throw Error(message)};
const clean=(v,max=500)=>{fail(typeof v==='string'&&v.trim().length>0&&v.length<=max,'Please enter a valid value');return v.trim()};
const money=(n,allowZero=false)=>{fail(Number.isSafeInteger(n)&&n>=(allowZero?0:1)&&n<=10000000000,'Invalid amount (integer paise required)');return n};
const both=a=>roles.every(r=>a.includes(r));
export const current=d=>d.versions.at(-1);
export const balances=d=>d.ledger.reduce((b,e)=>{b[e.kind]+=e.amount;return b},{fund:0,release:0,refund:0});
export const held=d=>{const b=balances(d);return b.fund-b.release-b.refund};
export const participant=(d,r)=>d.participants[r].name;
const audit=(d,actor,event,detail='')=>d.audit.push({id:uid(),at:timestamp(),actor,event,detail});
const note=(d,text,source='Demo rules')=>{d.mediator={text,source,id:uid()};d.messages.push({id:uid(),actor:'mediator',text,at:timestamp(),source})};
function plan(items,amount,first=0){
 money(first,true);
 fail(!first || (first<amount && items.length>1),'Use two or more deliverables and a first milestone below the total');
 const part=(title,amount,scope)=>({id:uid(),title,amount,obligationIds:scope.map(o=>o.id)});
 return first?[part('First milestone',first,items.slice(0,1)),part('Remaining delivery',amount-first,items.slice(1))]:[part('Delivery',amount,items)];
}
const version=(d,terms)=>{const v={id:uid(),number:d.versions.length+1,at:timestamp(),...terms,approvals:[]};v.hash=createHash('sha256').update(JSON.stringify({obligations:v.obligations,milestones:v.milestones,amount:v.amount,deadline:v.deadline,number:v.number})).digest('hex');return v};
const ledger=(d,kind,amount,actor,ref)=>{money(amount);fail(!d.ledger.some(e=>e.ref===ref&&e.kind===kind),'Payment already recorded');d.ledger.push({id:uid(),kind,amount,actor,ref,at:timestamp(),mode:'SIMULATED'});audit(d,actor,'Simulated '+kind,amount+' paise')};
const obligations=(items)=>items.map((title,i)=>({id:'ob-'+uid(),title:clean(title,220),criteria:'Participant review against the stated deliverable.',order:i}));
export const baseScope=['Five-page website','Mobile responsiveness','Two revisions','Deployment'];
export function makeDeal({title,buyer,seller,amount,description},seed=false){
 const d={id:seed?'demo':uid(),revision:0,title:clean(title,100),participants:{buyer:{name:clean(buyer,60),token:uid()},seller:{name:clean(seller,60),token:uid()}},amount:money(amount),description:clean(description,2000),state:'clarifying',versions:[],amendments:[],evidence:[],messages:[],ledger:[],settlements:[],audit:[],createdAt:timestamp(),demo:seed};
 audit(d,'buyer','Deal created');note(d,'Before you commit, let’s clarify the deliverables, acceptance criteria, revision limit and deadline.');return d;
}
export function seedDeal(snapshot=true){
 const d=makeDeal({title:'Portfolio website',buyer:'Kavya',seller:'Arjun',amount:1000000,description:'Build a portfolio website for ₹10,000.'},true);
 if(snapshot){
  const v=version(d,{obligations:obligations(baseScope),amount:d.amount,deadline:'2027-01-10'});v.approvals=[...roles];d.versions.push(v);d.state='funded';audit(d,'mediator','Agreement v1 compiled');audit(d,'buyer','Agreement v1 approved');audit(d,'seller','Agreement v1 approved');ledger(d,'fund',d.amount,'buyer',v.id);requestAmendment(d,'buyer','Please add payment gateway integration.',{title:'Payment gateway',reason:'Payment processing is not included in the approved website deliverables.'});d.revision=1;
 }
 return d;
}
function requestAmendment(d,actor,text,advice){
 const v=current(d);fail(d.state==='funded'&&v,'Amendments require a funded deal');
 fail(!d.amendments.some(a=>['pending','awaiting_topup'].includes(a.status)),'Resolve the current amendment first');
 const gateway=/payment gateway|stripe integration|checkout integration|payment integration/i.test(text);
 const a={id:uid(),baseVersion:v.id,baseNumber:v.number,title:clean(advice?.title||(gateway?'Payment gateway':text),160),request:text,original:v.obligations.map(o=>o.title),additional:gateway?300000:0,deadlineDays:gateway?2:0,reason:advice?.reason||'This change is not explicitly included in the locked obligations. Confirm the scope and cost with both participants.',status:'pending',approvals:[],at:timestamp(),actor};
 d.amendments.push(a);audit(d,actor,'Amendment proposed',a.title);note(d,'This request is outside the agreed scope. Shall we propose an amendment?',advice?.source||'Demo rules');
}
function activate(d,a){
 fail(current(d).id===a.baseVersion,'Stale amendment');fail(both(a.approvals),'Both participants must approve');
 const old=current(d);const date=new Date(old.deadline+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+a.deadlineDays);
 const added=obligations([a.title]);
 const milestones=structuredClone(old.milestones||plan(old.obligations,old.amount));
 if(a.additional)milestones.push(...plan(added,a.additional));
 else milestones.findLast(m=>!d.ledger.some(e=>e.ref===m.id)).obligationIds.push(added[0].id);
 const v=version(d,{obligations:[...old.obligations,...added],milestones,amount:old.amount+a.additional,deadline:date.toISOString().slice(0,10)});v.approvals=[...roles];d.versions.push(v);d.amount=v.amount;a.status='active';audit(d,'mediator','Agreement v'+v.number+' activated',a.title);note(d,'Both participants approved the change. Agreement v'+v.number+' is now active.');
}
function reviewDelivery(d,advice){
 const rows=assessments(d);
 const missing=rows.filter(row=>!row.evidenceIds.length);
 const supplied=rows.filter(row=>row.evidenceIds.length);
 const findings=[
   supplied.length?'Submitted for review: '+supplied.map(row=>row.title).join(', ')+'.':'',
   missing.length?'Missing evidence: '+missing.map(row=>row.title).join(', ')+'.':'',
   missing.length?'Ask for the missing items before agreeing on a split.':'Verify the submissions together before agreeing on a split.'
 ].filter(Boolean).join(' ');
 d.review={versionId:current(d).id,summary:advice?.text||'',source:advice?.source||'Demo rules',findings,
   evidenceCount:d.evidence.length};
 note(d,[advice?.text,findings].filter(Boolean).join(' '),advice?.source);
}

function assessments(d){
 return current(d).obligations.map(o=>{
   const entries=d.evidence.filter(e=>e.obligationId===o.id);
   const latest=entries.at(-1);
   const decision=latest?.decision||'pending';
   const reason=latest?proofQuality(latest,d.evidence):'No evidence submitted.';
   const status=decision==='accepted'?'Accepted by task giver':decision==='changes'?'Changes requested':!latest?'missing':reason.includes('vague')?'weak':'submitted · unverified';
   return {obligationId:o.id,title:o.title,evidenceIds:entries.map(e=>e.id),status,decision,reason};
 });
}
export function view(d){const {participants,paymentPending,ledger,...rest}=d;
 const pending=paymentPending?{id:paymentPending.id,amount:paymentPending.amount,action:paymentPending.action,target:paymentPending.target}:undefined;
 return {...rest,paymentPending:pending,ledger:ledger.map(({checkout,...entry})=>entry),participants:Object.fromEntries(roles.map(r=>[r,{name:participants[r].name}])),balances:{...balances(d),held:held(d)},assessment:current(d)?assessments(d):[],insight:current(d)&&d.evidence.length&&['funded','review','disputed'].includes(d.state)?recommendation(assessments(d),held(d)):null};}
export function apply(d,actor,action,p={},advice=null){
 fail(roles.includes(actor),'Participant permission required');
 const v=current(d);const pending=d.amendments.find(a=>['pending','awaiting_topup'].includes(a.status));const activeProposal=d.settlements.find(s=>s.status==='pending');
 const ensure=(allowed)=>fail(allowed.includes(d.state),'Action not allowed in '+d.state);
 const approve=(arr)=>{fail(!arr.includes(actor),'Already approved');arr.push(actor)};
 const target=(obj,id)=>fail(obj&&obj.id===id,'Stale or missing proposal');
 const review=d.milestoneReviews?.find(r=>r.status==='pending');
 fail(!review||['approveMilestone','declineMilestone','chat'].includes(action),'Resolve the current milestone review first');
 switch(action){
 case 'submitMilestone':{
  ensure(['funded']);
  fail(actor==='seller'&&!pending,'Only the task taker can submit after amendments are resolved');
  const m=v.milestones?.find(item=>item.id===p.id);
  fail(m&&m.amount<held(d)&&!d.ledger.some(e=>e.ref===m.id),'Milestone unavailable');
  const evidenceIds=m.obligationIds.map(id=>d.evidence.findLast(e=>e.obligationId===id)?.id);
  fail(evidenceIds.every(id=>!d.evidence.some(e=>e.id===id&&e.decision==='changes')),'Revise the rejected evidence first');
  fail(evidenceIds.every(Boolean),'Submit evidence for every milestone obligation');
  d.milestoneReviews??=[];
  const previous=d.milestoneReviews.findLast(r=>r.milestoneId===m.id);
  fail(!previous||previous.evidenceIds.some((id,i)=>id!==evidenceIds[i]),'Supply revised evidence first');
  d.milestoneReviews.push({id:uid(),milestoneId:m.id,versionId:v.id,evidenceIds,amount:m.amount,status:'pending',sellerApprovedAt:timestamp()});
  audit(d,actor,'Milestone submitted',m.title);
  note(d,'Review the submitted evidence before authorizing this partial release.');
  break;
 }
 case 'approveMilestone':
 case 'declineMilestone':{
  ensure(['funded']);target(review,p.id);
  fail(actor==='buyer'&&v.id===review.versionId,'Only the task giver can review the current milestone');
  const m=v.milestones.find(item=>item.id===review.milestoneId);
  fail(m&&m.amount===review.amount&&m.amount<held(d),'Invalid milestone amount');
  if(action==='approveMilestone'){
    ledger(d,'release',m.amount,actor,m.id);
    for(const e of d.evidence)if(review.evidenceIds.includes(e.id)){
      e.decision='accepted';e.reviewedAt=timestamp();
    }
    review.status='released';review.buyerApprovedAt=timestamp();
    audit(d,actor,'Milestone approved',m.title);
    note(d,'Partial release recorded in the simulated ledger. Settle the remaining balance after delivery.');
  }else{
    review.status='declined';
    audit(d,actor,'Milestone revision requested',m.title);
    note(d,'The balance stays held. Submit revised evidence for review.');
  }
  break;
 }
 case 'compile':{
  ensure(['clarifying','awaiting_approval']);fail(Array.isArray(p.scope)&&p.scope.length>=1&&p.scope.length<=15,'Enter 1–15 obligations');const deadline=clean(p.deadline,10);fail(/^\d{4}-\d{2}-\d{2}$/.test(deadline)&&!Number.isNaN(Date.parse(deadline))&&new Date(deadline).toISOString().slice(0,10)===deadline,'Valid deadline required');
  if(p.versionId!==undefined)fail((v?.id||null)===p.versionId,'Stale agreement draft');
  const items=obligations(p.scope);
  const proposed=version(d,{obligations:items,milestones:plan(items,d.amount,p.firstMilestone??0),amount:d.amount,deadline});d.versions.push(proposed);d.state='awaiting_approval';audit(d,actor,'Agreement v'+proposed.number+' compiled');note(d,advice?.text||'I have structured the stated requirements. Review the obligations and approve this exact agreement version.',advice?.source);break;}
 case 'approveAgreement':
  ensure(['awaiting_approval']);target(v,p.id);approve(v.approvals);audit(d,actor,'Agreement v'+v.number+' approved');if(both(v.approvals)){d.state='agreed';note(d,'Both parties approved the same agreement. The buyer can now fund the deal in simulation.');}break;
 case 'fund':
  ensure(['agreed']);fail(actor==='buyer','Only the buyer can fund');target(v,p.id);fail(both(v.approvals),'Agreement is not approved');ledger(d,'fund',v.amount,actor,v.id);d.state='funded';note(d,'I’m holding ₹'+(v.amount/100).toLocaleString('en-IN')+' in the simulated ledger. The task taker can start work. After delivery, tell me how to divide the balance in chat.');break;
 case 'holdRequest':{
  ensure(['agreed']);
  fail(actor==='buyer','Only the buyer may fund');
  target(v,p.id);
  fail(both(v.approvals),'Both participants must approve first');
  note(d,'You both approved agreement v'+v.number+'. Confirm the simulated hold of ₹'+(v.amount/100).toLocaleString('en-IN')+' to start work. You will both need to approve the final distribution.');
  break;
 }
 case 'chat':
 case 'message':{
  fail(d.state!=='settled','This deal is settled');const text=clean(p.text,2000);d.messages.push({id:uid(),actor,text,at:timestamp()});audit(d,actor,'Message sent');
  if(!review&&moneyRequest(d,action,{text})){
    if(activeProposal){
      note(d,'A split is already waiting for approval. Review or decline it before changing the amounts.');
      break;
    }
    const split=settlementIntent(text,held(d));
    if(split.clarify){note(d,split.clarify);break}
    if(actor!=='buyer'&&d.state==='review'){
      note(d,'The task giver must first accept delivery or raise a dispute. The full amount stays on hold.');
      break;
    }
    const reason=settlementCaption(split,advice);
    d.settlements.push({id:uid(),versionId:v.id,release:split.release,refund:split.refund,
      reason,approvals:[],status:'pending',at:timestamp(),requestedBy:actor,requestId:d.messages.at(-1).id});
    audit(d,'mediator','Settlement proposed from chat',reason);
    note(d,reason,advice?.source||'Scope rules');
    break;
  }
  if(action==='chat'&&!(d.state==='funded'&&!review&&!pending&&/\b(add|extra|additional|new feature|scope change|integrat(?:e|ion))\b/i.test(text)))break;
  if(d.state==='funded'&&!review&&!pending&&(advice?.outside===true||/\b(add|also|extra|additional|new feature|scope change|payment gateway|integrat[eion]+)\b/i.test(text)&&!v.obligations.some(o=>text.toLowerCase().includes(o.title.toLowerCase()))))requestAmendment(d,actor,text,advice);else note(d,advice?.text|| (d.state==='clarifying'?'Let’s clarify the scope, timeline and acceptance criteria before approval.':'I’ve recorded your message. The approved terms remain unchanged.'),advice?.source);break;}
 case 'proposeAmendment':ensure(['funded']);requestAmendment(d,actor,clean(p.text,2000),null);break;
 case 'editAmendment':
  ensure(['funded']);target(pending,p.id);fail(pending.status==='pending'&&!pending.approvals.length,'Cannot edit after approval');pending.additional=money(p.amount,true);fail(Number.isInteger(p.days)&&p.days>=0&&p.days<=365,'Invalid deadline change');pending.deadlineDays=p.days;pending.title=clean(p.title,160);audit(d,actor,'Amendment terms updated');break;
 case 'approveAmendment':
  ensure(['funded']);target(pending,p.id);fail(pending.status==='pending','Amendment is awaiting top-up');fail(v.id===pending.baseVersion,'Stale amendment');approve(pending.approvals);audit(d,actor,'Amendment approved',pending.title);if(both(pending.approvals)){if(pending.additional){pending.status='awaiting_topup';note(d,'Both parties agreed. The amended scope will become active after the buyer records the top-up.')}else activate(d,pending)}break;
 case 'declineAmendment':
  ensure(['funded']);target(pending,p.id);pending.status='declined';audit(d,actor,'Amendment declined',pending.title);note(d,'The amendment was declined. The original agreement remains unchanged.');break;
 case 'topup':
  ensure(['funded']);target(pending,p.id);fail(actor==='buyer'&&pending.status==='awaiting_topup'&&both(pending.approvals),'Top-up requires buyer and mutual approval');fail(v.id===pending.baseVersion,'Stale amendment');ledger(d,'fund',pending.additional,actor,pending.id);activate(d,pending);break;
 case 'evaluateEvidence':{
  ensure(['funded','review','disputed']);fail(actor==='buyer','Only the task giver can review evidence');
  fail(!activeProposal,'Resolve the settlement before changing your review');
  const entry=d.evidence.findLast(e=>e.obligationId===p.obligationId);
  target(entry,p.id);
  fail(!d.milestoneReviews?.some(r=>r.status==='released'&&r.evidenceIds.includes(entry.id)),'This proof was already approved for a release');
  fail(['accepted','changes'].includes(p.decision),'Choose a review decision');
  entry.decision=p.decision;
  entry.reviewedAt=timestamp();
  const label=v.obligations.find(o=>o.id===entry.obligationId).title;
  audit(d,actor,p.decision==='accepted'?'Evidence accepted':'More evidence requested',label);
  note(d,p.decision==='accepted'?'The task giver accepted the evidence for '+label+'.':'Please add stronger evidence for '+label+'. Explain how to verify delivery.');
  break;
 }
 case 'evidence':{
  ensure(['funded','review','disputed']);fail(!activeProposal,'Resolve the settlement before changing evidence');fail(actor==='seller','Only the seller submits delivery evidence');fail(v.obligations.some(o=>o.id===p.obligationId),'Unknown obligation');const text=clean(p.text,2000);let link='';if(p.link){const u=new URL(clean(p.link,1500));fail(['http:','https:'].includes(u.protocol),'Only HTTP(S) links');link=u.href}
  let file=null;if(p.file){const {name,type,data}=p.file;fail(typeof data==='string'&&data.length<=1400000&&/^[A-Za-z0-9+/=]+$/.test(data),'Attachment must be under 1 MB');file={name:clean(name,150),type:typeof type==='string'?type.slice(0,100):'application/octet-stream',data}}
  d.evidence.push({id:uid(),obligationId:p.obligationId,actor,text,link,file,at:timestamp(),versionId:v.id});audit(d,actor,'Evidence submitted',v.obligations.find(o=>o.id===p.obligationId).title);if(d.state==='disputed'){reviewDelivery(d,null);break}note(d,recommendation(assessments(d),held(d)).speech);break;}
 case 'submit':
  ensure(['funded']);fail(actor==='seller','Only seller may submit delivery');fail(!pending,'Resolve the pending amendment before delivery');fail(d.evidence.length>0,'Submit at least one piece of evidence');d.state='review';audit(d,actor,'Delivery submitted');note(d,'Delivery is ready for review. Check the evidence against each obligation before settling.');break;
 case 'dispute':
  ensure(['review']);fail(actor==='buyer','Only buyer may dispute delivery');d.state='disputed';d.dispute=clean(p.reason,1500);audit(d,actor,'Dispute raised',d.dispute);if(activeProposal)activeProposal.status='cancelled';reviewDelivery(d,advice);break;
 case 'proposeSettlement':{
  ensure(['review','disputed']);fail(!activeProposal,'Resolve the current settlement first');fail(actor==='buyer'||d.state==='disputed','Buyer must propose acceptance');const release=money(p.release,true),refund=money(p.refund,true);fail(release+refund===held(d)&&held(d)>0,'Settlement must account for all held funds');const s={id:uid(),versionId:v.id,release,refund,reason:clean(p.reason,1000),approvals:[],status:'pending',at:timestamp()};d.settlements.push(s);audit(d,actor,'Settlement proposed');note(d,'This settlement is a proposal only. Both participants must authorize the exact distribution.');break;}
 case 'approveSettlement':
  ensure(['review','disputed']);target(activeProposal,p.id);fail(v.id===activeProposal.versionId,'Stale settlement');approve(activeProposal.approvals);audit(d,actor,'Settlement approved');if(both(activeProposal.approvals)){const s=activeProposal;fail(s.release+s.refund===held(d),'Balance changed');if(s.release)ledger(d,'release',s.release,actor,s.id);if(s.refund)ledger(d,'refund',s.refund,actor,s.id);s.status='settled';d.state='settled';audit(d,'mediator','Settlement completed');note(d,'Both approved. I released ₹'+(s.release/100).toLocaleString('en-IN')+' to the task taker and refunded ₹'+(s.refund/100).toLocaleString('en-IN')+' to the task giver. Simulated balance held: ₹0.')}break;
 case 'declineSettlement':
  ensure(['review','disputed']);target(activeProposal,p.id);activeProposal.status='declined';audit(d,actor,'Settlement declined');note(d,'The proposal was declined. Funds remain held pending a new agreement.');break;
 default:throw Error('Unknown action');
 }
 fail(held(d)>=0,'Ledger invariant failed');d.revision++;return d;
}
