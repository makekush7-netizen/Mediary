import React,{useState,useEffect,useRef} from 'react';

const scenes=[
  {label:'Agreement',heading:'What counts as done?',text:'A portfolio website can mean a single page or a full launch. Both sides agree on five pages, mobile layouts, two revisions and deployment.',quote:'Could you build me a portfolio website?',title:'Agreement v1',rows:[['Five pages','Included'],['Mobile layouts','Included'],['Revisions','2 rounds'],['Deployment','Included']],total:'₹10,000',foot:'Both participants approved'},
  {label:'Funding',heading:'When can work start?',text:'Once both sides approve the same version, the task giver records funding. Both people can see the amount held and what needs to happen before release.',quote:'We’ve agreed on the scope. I’m ready to fund it.',title:'Funding recorded',rows:[['Agreed amount','₹10,000'],['Released','₹0'],['Refunded','₹0']],total:'₹10,000 held',foot:'Simulated funds'},
  {label:'Amendment',heading:'What if the brief changes?',text:'A payment gateway adds work. Mediary flags it in chat and drafts an amendment. The original terms stay active until both people approve the change and the extra funding arrives.',quote:'Can we add payments to the site too?',title:'Proposed amendment',rows:[['Original scope','Five pages'],['New work','Payment gateway'],['Extra time','+ 2 days'],['Extra funding','+ ₹3,000']],total:'₹13,000',foot:'Proposed total · awaiting approval'},
  {label:'Delivery',heading:'What can each side verify?',text:'After the change is approved and funded, the task taker uploads evidence for each obligation. The task giver can inspect it, request a fix or raise a dispute.',quote:'I’ve attached the checkout recording. Can you check the live link?',title:'Agreement v2',rows:[['Five pages','Preview link'],['Mobile layouts','Screenshots'],['Payment gateway','Video'],['Deployment','Missing link']],total:'1 open item',foot:'Participants verify the evidence'},
  {label:'Settlement',heading:'Who decides the split?',text:'Mediary compares the dispute with the agreement and flags missing evidence. Both sides review the proposed split. The ledger records it only after both approve.',quote:'We can handle deployment ourselves if we agree on a refund.',title:'Settlement receipt',rows:[['Total funded','₹13,000'],['To task taker','₹12,000'],['Back to task giver','₹1,000']],total:'₹0 held',foot:'Both approved · simulated receipt'}
];

export function useReveals(visible){
  useEffect(()=>{
    if(!visible||!window.IntersectionObserver)return;
    const items=document.querySelectorAll('.home [data-reveal],.home .guide article,.home details,.home section[id] h2');
    const observer=new IntersectionObserver(entries=>{
      for(const entry of entries)if(entry.isIntersecting){
        entry.target.classList.add('arrived');
        observer.unobserve(entry.target);
      }
    },{rootMargin:'0px 0px -5% 0px',threshold:0.08});
    items.forEach(el=>{
      el.classList.add('reveal');
      observer.observe(el);
    });
    return ()=>observer.disconnect();
  },[visible]);
}

export default function QuestStory(){
  const [index,setIndex]=useState(2);
  const stage=scenes[index];
  const controls=useRef(null);
  function select(i){
    setIndex(i);
    const button=controls.current.children[i];
    button.focus({preventScroll:true});
    if(controls.current.scrollWidth>controls.current.clientWidth)
      controls.current.scrollLeft=button.offsetLeft-controls.current.offsetLeft-12;
  }
  return <section id="example" className="story">
    <div className="overline" data-reveal><i/> Example quest · Portfolio website</div>
    <h2>Follow one quest from start to finish.</h2>
    <div className="story-steps" ref={controls} data-reveal>
      {scenes.map((item,i)=><button key={item.label} aria-pressed={i===index} onClick={()=>select(i)}>{item.label}</button>)}
    </div>
    <div className="story-grid" data-reveal>
      <div className="story-copy" aria-live="polite" key={stage.label}>
        <blockquote>“{stage.quote}”</blockquote>
        <h3>{stage.heading}</h3><p>{stage.text}</p>
        <button className="textbtn" onClick={()=>select((index+1)%scenes.length)}>{index===4?'Return to agreement':'Next · '+scenes[index+1].label} →</button>
      </div>
      <article className="sample-sheet" key={index}>
        <h3>{stage.title}</h3>
        {stage.rows.map(([a,b],n)=><div key={a} style={{'--delay':n*55+'ms'}}><span>{a}</span><b>{b}</b></div>)}
        <strong>{stage.total}</strong><small>{stage.foot}</small>
      </article>
    </div>
  </section>
}
