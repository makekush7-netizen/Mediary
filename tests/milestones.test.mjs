import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,seedDeal,current,held,balances} from '../server/deals.mjs';
import {handlePayment} from '../server/checkout.mjs';
import {stripeMode} from '../server/stripe.mjs';

function terms(amount=400000){
 const d=seedDeal(false);
 apply(d,'buyer','compile',{scope:['Design','Develop'],firstMilestone:amount,deadline:'2027-05-15'});
 for(const role of ['buyer','seller'])apply(d,role,'approveAgreement',{id:current(d).id});
 return d;
}
test('Partial release requires evidence and two roles, then settlement uses only remaining paise',()=>{
 assert.throws(()=>terms(1000000));
 assert.throws(()=>terms(-1));
 const d=terms(),v=current(d),id=v.milestones[0].id;
 apply(d,'buyer','fund',{id:v.id});
 const evidence=()=>apply(d,'seller','evidence',{obligationId:v.obligations[0].id,text:'Preview available for review'});
 const submit=()=>apply(d,'seller','submitMilestone',{id});
 assert.throws(submit);
 evidence();submit();
 const old=d.milestoneReviews[0].id;
 assert.throws(()=>apply(d,'seller','approveMilestone',{id:old}));
 assert.throws(()=>apply(d,'seller','submit'));
 apply(d,'buyer','declineMilestone',{id:old});
 assert.throws(submit);
 evidence();submit();
 assert.throws(()=>apply(d,'buyer','approveMilestone',{id:old}));
 const review=d.milestoneReviews.at(-1);
 apply(d,'buyer','approveMilestone',{id:review.id});
 assert.equal(held(d),600000);
 assert.throws(submit);
 apply(d,'seller','submit');
 const payload={release:500000,refund:100000,reason:'Remaining delivery accepted with discount'};
 assert.throws(()=>apply(d,'buyer','proposeSettlement',{...payload,release:900000}));
 apply(d,'buyer','proposeSettlement',payload);
 for(const r of ['buyer','seller'])apply(d,r,'approveSettlement',{id:d.settlements[0].id});
 assert.deepEqual(balances(d),{fund:1000000,release:900000,refund:100000});
 assert.equal(held(d),0);
});
test('Checkout recovers, expires on cancel, binds payer and records one verified entry',async t=>{
 const env={...process.env};
 t.after(()=>{process.env=env});
 process.env.STRIPE_TEST_SECRET_KEY='sk_live_invalid';
 assert.throws(stripeMode);
 process.env.STRIPE_TEST_SECRET_KEY='sk_test_fake';
 let d=terms(),session;
 const user={id:'buyer-account'},id=current(d).id;
 const provider={
  async createCheckout(deal,p){
   session={id:'cs_test_'+p.id,livemode:false,currency:'inr',mode:'payment',status:'open',payment_status:'unpaid',amount_total:p.amount,
    metadata:{payer:user.id,payment_id:p.id,deal_id:deal.id,target_id:id},url:'https://checkout.stripe.com/test'};
   return {sessionId:session.id,url:session.url};
  },
  async getCheckout(){return session},
  async expireCheckout(){return {...session,status:'expired'}}
 };
 const pay=(payload={},role='buyer')=>handlePayment(d,role,user,'fund',{id,...payload},async next=>d=next,provider);
 await assert.rejects(pay({},'seller'));
 assert.ok((await pay()).redirect);
 const checkout=d.paymentPending.id;
 await assert.rejects(pay({checkout}));
 assert.equal(held(d),0);
 await pay({cancel:true});
 assert.equal(d.paymentPending,undefined);
 await pay();
 await assert.rejects(pay({checkout}));
 Object.assign(session,{payment_status:'paid',status:'complete'});
 const paid=d.paymentPending.id;
 await pay({checkout:paid});
 await pay({checkout:paid});
 assert.equal(d.ledger.length,1);
 assert.equal(d.ledger[0].mode,'STRIPE_TEST');
 assert.equal(held(d),1000000);
});
