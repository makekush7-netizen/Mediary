import {profile} from './profile.mjs';
import {inspect} from './review.mjs';
import {pair,collect,draftFromBrief,handleMcp} from './drafts.mjs';
import {handlePayment,checkoutEnabled} from './checkout.mjs';
import {createClient} from '@supabase/supabase-js';
import {makeDeal, view, apply, fail} from './deals.mjs';
import {advise, suggestScope} from './mediator.mjs';

const roles=['buyer','seller'];

const email=value=>String(value||'').trim().toLowerCase();
const conflict='Quest updated. Review the latest terms and retry.';

export function membership(row,user){
  return roles.find(role=>row[role]===user.id);
}

export function newRoom(input,user){
  const role=input.creator;
  fail(roles.includes(role),'Choose your role');
  const invite=email(input.invite);
  fail(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(invite)&&invite.length<=254&&invite!==email(user.email),'Enter the other participant’s email');
  const deal=makeDeal(input);
  deal.audit[0].actor=role;
  for(const r of roles)delete deal.participants[r].token;
  return {id:deal.id,buyer:null,seller:null,[role]:user.id,invite_email:invite,revision:deal.revision,document:deal};
}

export function acceptRoom(row,user){
  fail(row.invite_email && row.invite_email===email(user.email) && !membership(row,user),'Invitation unavailable');
  const role=row.buyer?'seller':'buyer';
  const d=structuredClone(row.document);
  d.revision++;
  d.audit.push({id:crypto.randomUUID(),at:new Date().toISOString(),actor:role,event:'Invitation accepted'});
  return {...row,[role]:user.id,invite_email:null,revision:d.revision,document:d};
}

export function questServer(env,client=createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY||env.VITE_SUPABASE_ANON_KEY,{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
  }),local=null){
  const table=()=>client.from('mediary_quests');
  async function save(row,previous){
    if(local)return local.save(row,previous);
    const result=previous
      ?await table().update(row).eq('id',row.id).eq('revision',previous.revision).select('id')
      :await table().insert(row).select('id');
    if(result.error)throw Error('Could not save the quest. Check Supabase connectivity.');
    return result.data.length===1;
  }
  return async function handle(req,res,path,body,json){
    const token=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if(!token||token.length>12000)return json(res,401,{error:'Please sign in.'});
    const {data:{user},error}=await client.auth.getUser(token);
    if(error||!user?.email_confirmed_at||!user.email||user.is_anonymous)
      return json(res,401,{error:'Sign in with a verified email.'});
    if(path==='/api/profile'&&!local&&['GET','POST'].includes(req.method))
      return json(res,200,await profile(client,user,user.id,req.method==='POST'?await body(req):null));
    if(req.method==='POST'&&path.startsWith('/api/drafts/')){
      if(path==='/api/drafts/pair')return json(res,200,pair(user.id));
      const input=await body(req);
      if(path==='/api/drafts/collect')return json(res,200,collect(input.key,user.id));
      if(path==='/api/drafts/brief'){
        const args=await draftFromBrief(input.brief);
        const {key}=pair(user.id);
        const response=handleMcp(key,{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'fill_quest',arguments:args}});
        fail(!response.data?.error,'Check the extracted draft');
        return json(res,200,collect(key,user.id));
      }
    }
    const post=req.method==='POST';
    if(post&&path==='/api/tts'){
      const {speech}=await import('./providers.mjs');
      const audio=await speech((await body(req)).text);
      res.writeHead(200,{'Content-Type':'audio/wav','Cache-Control':'no-store'});
      return res.end(audio);
    }
    if(path==='/api/deals'&&post){
      const row=newRoom(await body(req),user);
      await save(row);
      return json(res,201,{deal:view(row.document),role:membership(row,user)});
    }
    if(path==='/api/deals'&&req.method==='GET'){
      let owned,inbox;
      if(local){
        const rows=local.all();
        owned={data:rows.filter(row=>membership(row,user)).map(r=>({...r,title:r.document.title,state:r.document.state}))};
        inbox={data:rows.filter(row=>row.invite_email===email(user.email)).map(r=>({id:r.id,title:r.document.title}))};
      }else{
      const mine=table().select('id,buyer,seller,revision,title:document->>title,state:document->>state')
        .or('buyer.eq.'+user.id+',seller.eq.'+user.id);
      const invitations=table().select('id,title:document->>title').eq('invite_email',email(user.email));
      [owned,inbox]=await Promise.all([mine,invitations]);
      fail(!owned.error&&!inbox.error,'Quest list unavailable');
      }
      const list=owned.data.map(row=>({id:row.id,title:row.title,state:row.state,role:membership(row,user)}));
      return json(res,200,[...inbox.data.map(row=>({...row,invited:true,state:'invited'})),...list]);
    }
    const match=path.match(/^\/api\/deals\/([0-9a-f-]{36})(?:\/(accept|action|suggest|partner|insight))?$/);
    if(!match)return json(res,404,{error:'Unknown endpoint'});
    const {data:row,error:readError}=local?{data:local.find(match[1])}:await table().select('*').eq('id',match[1]).maybeSingle();
    fail(!readError,'Quest unavailable');
    const role=row&&membership(row,user);
    if(post&&match[2]==='accept'&&row?.invite_email===email(user.email)){
      const next=acceptRoom(row,user);
      if(!await save(next,row))return json(res,409,{error:conflict});
      return json(res,200,{role:membership(next,user),deal:view(next.document)});
    }
    if(!role)return json(res,403,{error:'Private quest'});
    const d=row.document;
    if(!post&&match[2]==='partner'&&!local){
      const partner=row[role==='buyer'?'seller':'buyer'];
      fail(partner,'Your partner needs to join first');
      return json(res,200,await profile(client,user,partner));
    }
    if(post&&match[2]==='insight'){
      fail(['review','disputed'].includes(d.state),'Submit delivery first');
      const {revision}=await body(req);
      fail(revision===d.revision,'Refresh the evidence first');
      return json(res,200,await inspect(view(d)));
    }
    if(!post&&req.method==='GET'&&!match[2])return json(res,200,view(d));
    if(post&&match[2]==='suggest'){
      const {answers}=await body(req);
      fail(['clarifying','awaiting_approval'].includes(d.state)&&typeof answers==='string'&&answers.length<=6500,'Check the draft');
      return json(res,200,await suggestScope(d,answers));
    }
    if(post&&match[2]==='action'){
      const {revision,action,payload={}}=await body(req);
      fail(action!=='chat'||typeof payload.text==='string','Enter a message');
      if(revision!==row.revision)return json(res,409,{error:conflict});
      fail(!row.invite_email||['compile','message','chat','approveAgreement'].includes(action),'Both participants must join first');
      const isFunding=['fund','topup'].includes(action);
      if(d.paymentPending || (isFunding && (checkoutEnabled() || payload.checkout))){
        fail(isFunding,'Resume or cancel the pending Stripe checkout first.');
        let previous=row;
        const commit=async document=>{
          const updated={...previous,document,revision:document.revision};
          if(!await save(updated,previous))throw Error(conflict);
          previous=updated;
          return document;
        };
        return json(res,200,await handlePayment(d,role,user,action,payload,commit));
      }
      const candidate=apply(structuredClone(d),role,action,payload);
      const advice=await advise(d,action,payload);
      const next=advice?apply(structuredClone(d),role,action,payload,advice):candidate;
      if(!await save({...row,document:next,revision:next.revision},row))return json(res,409,{error:conflict});
      return json(res,200,view(next));
    }
    return json(res,405,{error:'Unsupported quest operation'});
  };
}
