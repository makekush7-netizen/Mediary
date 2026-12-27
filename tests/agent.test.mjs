import test from 'node:test';
import assert from 'node:assert/strict';
import {seedDeal,apply,held,current} from '../server/deals.mjs';
import {settlementIntent,explainSplit} from '../server/settlement-agent.mjs';

test('chat split requires two distinct confirmations and conserves held paise',()=>{
 const d=seedDeal();
 const act=(role,a,p)=>apply(d,role,a,p);
 act('buyer','declineAmendment',{id:d.amendments[0].id});
 act('seller','evidence',{obligationId:current(d).obligations[0].id,text:'Delivered the preview'});
 act('seller','submit');
 const text='Please release 80% and refund the rest';
 act('buyer','chat',{text});
 const proposal=d.settlements.at(-1);
 assert.deepEqual([proposal.release,proposal.refund],[800000,200000]);
 assert.equal(held(d),1000000);
 const id=proposal.id;
 act('buyer','approveSettlement',{id});
 assert.throws(()=>act('buyer','approveSettlement',{id}));
 assert.equal(held(d),1000000);
 act('seller','approveSettlement',{id});
 assert.equal(held(d),0);
 assert.equal(d.state,'settled');
 assert.throws(()=>act('seller','approveSettlement',{id}));
});

test('chat handles rupees, percentages and uncertain requests without losing paise',()=>{
 const parse=text=>settlementIntent(text,1000001);
 assert.deepEqual(parse('Refund ₹500'),{refund:50000,release:950001});
 assert.deepEqual(parse('Pay in full'),{release:1000001,refund:0});
 assert.deepEqual(parse('split equally'),{release:500000,refund:500001});
 for(const q of ['Do not release 80%','Pay 120%','refund -10','Refund 100 and pay 500','Release 50% after delivery','send 2 files','release 50%?'])assert.ok(parse(q).clarify);
});
