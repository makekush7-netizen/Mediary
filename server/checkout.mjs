import {stripeMode,createCheckout,getCheckout,expireCheckout,verifyCheckout} from './stripe.mjs';
import {apply,view,fail} from './deals.mjs';
import {randomUUID} from 'node:crypto';

export const checkoutEnabled=()=>stripeMode()==='stripe_test';

export function confirm(session,entry,quest,user){
  const payment=quest.paymentPending;
  fail(payment && session.id===payment.sessionId && payment.payer===user.id &&
    entry.ref===payment.target && entry.amount===payment.amount &&
    session.metadata?.payer===user.id && verifyCheckout(session,quest,payment),
    'Payment does not match the approved terms');
  entry.mode='STRIPE_TEST';
  entry.checkout=session.id;
  entry.paymentId=payment.id;
}

// Save the intent and bind the returned session before redirecting. Every
// transition uses the same revision check as other Supabase quest updates.
export async function handlePayment(d,role,user,action,payload,commit,provider={createCheckout,getCheckout,expireCheckout}){
  fail(role==='buyer','Only the task giver can manage checkout');
  let p=d.paymentPending;
  if(!p && payload.checkout && d.ledger.some(e=>e.paymentId===payload.checkout))return view(d);
  fail(checkoutEnabled(),'Reconnect Stripe sandbox to finish checkout.');
  if(!p){
    fail(!payload.checkout && !payload.cancel,'No pending payment');
    const candidate=apply(structuredClone(d),role,action,{id:payload.id});
    const entry=candidate.ledger.at(-1);
    fail(entry?.kind==='fund' && entry.ref===payload.id && entry.amount>0,'No funding due');
    p={id:randomUUID(),payer:user.id,action,target:entry.ref,amount:entry.amount};
    d=await commit({...d,paymentPending:p,revision:d.revision+1});
  }
  fail(p.payer===user.id && p.action===action && p.target===payload.id,'Resolve the pending checkout first');
  if(!p.sessionId){
    const created=await provider.createCheckout(d,p);
    p={...p,sessionId:created.sessionId};
    d=await commit({...d,paymentPending:p,revision:d.revision+1});
    if(!payload.cancel)return {redirect:created.url};
  }
  if(payload.checkout)fail(payload.checkout===p.id,'Stale checkout');
  let session=await provider.getCheckout(p.sessionId);
  let paid=verifyCheckout(session,d,p);
  if(!paid && session.status==='open' && payload.cancel){
    session=await provider.expireCheckout(p.sessionId);
    paid=verifyCheckout(session,d,p);
  }
  if(paid){
    const next=apply(structuredClone(d),role,action,{id:p.target});
    confirm(session,next.ledger.at(-1),d,user);
    delete next.paymentPending;
    next.audit.at(-1).event='Stripe sandbox funding verified';
    return view(await commit(next));
  }
  if(session.status==='expired'){
    const next={...d,revision:d.revision+1};
    delete next.paymentPending;
    return view(await commit(next));
  }
  if(!payload.checkout && !payload.cancel && session.status==='open' && session.url?.startsWith('https://checkout.stripe.com/'))
    return {redirect:session.url};
  throw Error('Payment pending. Resume or cancel sandbox checkout.');
}
