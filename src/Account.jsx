import AuthPanel from './AuthPanel.jsx';
import QuestStory,{useReveals} from './QuestStory.jsx';
import React,{useEffect,useState,useRef} from 'react';
import {supabase} from './supabase.js';
import Avatar from './avatar/Avatar.jsx';
import './home.css';

const guide=[
 ['Agree on the work','Describe the quest and invite your partner. Mediary turns the conversation into a checklist you both approve.'],
 ['Review changes together','When a new request changes the price or deadline, compare both versions before signing off.'],
 ['Check delivery','Match evidence to each promise. Accept the work or flag a gap, then approve the same settlement together.']
];

export default function Account({children}){
  const [session,setSession]=useState();
  const [config,setConfig]=useState();
  const [error,setError]=useState('');
  const [local,setLocal]=useState(['#workspace','#new'].includes(location.hash)||location.search.includes('invite=')||location.hash.includes('invite='));
  const [mode,setMode]=useState(new URLSearchParams(location.search).has('reset')?'reset':'login');
  const [landing,setLanding]=useState(['#home','#questions','#example','#process','#inside'].includes(location.hash));
  const [showPanel,setShowPanel]=useState(false);
  const dialog=useRef(null);
  useReveals(!(config&&local&&!config.accounts)&&(!session||landing));
  useEffect(()=>{
    let stop;
    fetch('/api/health').then(r=>r.json()).then(h=>{
      setConfig(h);
      if(!supabase){if(h.accounts)throw Error('Missing Supabase settings');return}
      
      const {data}=supabase.auth.onAuthStateChange((event,next)=>{
        if(event==='PASSWORD_RECOVERY')setMode('reset');
        if(event==='SIGNED_IN'&&next)setShowPanel(false);
        if(!next&&event==='SIGNED_OUT'){
          setMode('login');setShowPanel(false);setLanding(false);
          history.replaceState(null,'','/');
        }
        setSession(next);
      });
      stop=()=>data.subscription.unsubscribe();
    }).catch(e=>setError(e.message));
    const change=()=>{setLanding(location.hash==='#home'||['#process','#example','#questions','#inside'].includes(location.hash));setLocal(['#workspace','#new'].includes(location.hash)||location.hash.includes('invite='))};
    window.addEventListener('hashchange',change);
    return ()=>{stop?.();window.removeEventListener('hashchange',change)};
  },[]);
  useEffect(()=>{
    if(!session||!config||config.accounts)return;
    let active=true;
    const refresh=setInterval(async()=>{
      try{
        const state=await (await fetch('/api/health',{cache:'no-store'})).json();
        if(active&&state.accounts)setConfig(state);
      }catch{ /* Reconnect after the local API restarts. */ }
    },2500);
    return ()=>{active=false;clearInterval(refresh)};
  },[session?.user?.id,config?.accounts]);
  const reset=mode==='reset'&&session;
  const workspace=!!(config?.accounts&&session&&!landing&&!reset);
  useEffect(()=>{
    if(!workspace&&session&&!landing&&mode!=='reset'&&config&&!config.accounts){
      setShowPanel(true);setError('Signed in. Shared storage is reconnecting. Please retry in a moment.');
    }
  },[workspace,session?.user?.id,landing,mode,config?.accounts]);
  useEffect(()=>{
    if(showPanel||reset){if(dialog.current&&!dialog.current.open)dialog.current.showModal()}
    else dialog.current?.close();
  },[showPanel,!!reset,workspace]);
  function close(){
    dialog.current?.close();setShowPanel(false);setError('');
    if(mode==='reset'){setMode('login');history.replaceState(null,'','/')}
  }
  function open(next='login'){
    if(session&&config?.accounts){history.replaceState(null,'','/#quests');setLanding(false);window.scrollTo(0,0);return}
    if(!supabase){setError('Sign-in settings are unavailable.');return}
    setError('');setMode(next);setShowPanel(true);
  }
  if(config&&local&&!config.accounts&&!session&&!config.setupRequired)return children(null,config);
  if(workspace)return children(session.user,config);
  return <div className="home" id="home">
    <header><a className="brand" href="#home"><span className="logo"/>mediary.</a>
      <nav><a href="#process">How it works</a><a href="#example">Example quest</a><a href="#questions">FAQ</a></nav>
      <div className="auth-entry">{!session&&<button onClick={()=>open('login')}>Sign in</button>}<button className="primary" disabled={!config} onClick={()=>open('register')}>{session?'My quests':'Register'} ↗</button></div>
    </header>
    <main>
      <section className="intro">
        <div className="pitch">
          <div className="overline"><i/> Agreement & payment mediation</div>
          <h1>Good work<br/>starts with<br/><span>clear terms.</span></h1>
          <p>Agree on the work, handle changes and settle together. Mediary keeps both sides on the same page from the first message to the final receipt.</p>
          <div className="entry"><button className="primary" disabled={!config} onClick={()=>open('register')}>{session?'Open my quests':'Start a quest'} <span>→</span></button><a href="#process">How it works ↓</a></div>
          {error&&!dialog.current?.open&&<p role="alert">{error}</p>}
        </div>
        <div className="portrait">
          <div className="orbit"/><div className="star" aria-hidden="true">✳</div>
          <Avatar modelUrl={config?.avatarUrl||'/avatars/mediary.vrm'} style={{height:'100%'}}/>
          <div className="signature"><i/> Mediary <span>· AI mediator</span></div>
          <a className="sample" href="#example"><strong>Scope change</strong><p>Payment gateway</p><b>+ ₹3,000</b><span>+ 2 days</span></a>
        </div>
      </section>
      <section className="scope-strip" aria-label="What a quest covers">
        {['Agreements','Live chat','Scope changes','Evidence','Settlement'].map((label,i)=><a key={label} data-reveal style={{'--delay':i*65+'ms'}} href={['#process','#inside','#example','#inside','#questions'][i]}><span aria-hidden="true">{['✓','↗','±','▤','₹'][i]}</span>{label}</a>)}
      </section>
      <section id="process"><h2>How it works</h2><div className="guide">{guide.map(([title,body],i)=><article key={title}><div className="glyph" aria-hidden="true">{['✓','⇄','↗'][i]}</div><h3>{title}</h3><p>{body}</p></article>)}</div></section>
      <QuestStory/>
      <section id="inside" className="inside">
        <div><h2>Inside the Deal Room</h2><p data-reveal>Both people see the same terms, messages and decisions. Each signs in with their own account.</p></div>
        <div className="features">
          <article data-reveal><h3>Private conversation</h3><p>Send a quick update directly to your partner. Choose Ask Mediary when you want help clarifying a requirement or reviewing a change.</p></article>
          <article data-reveal><h3>A mediator you can hear</h3><p>Listen to a recommendation or read the caption. Replay it while you compare versions, or keep the room muted.</p></article>
          <article data-reveal><h3>Evidence for each promise</h3><p>Attach a file, link or delivery note to the exact item it supports. See what still needs review before you approve a settlement.</p></article>
          <article data-reveal><h3>A record of every decision</h3><p>Revisit the original scope, see who approved each change and check the final distribution against the funding history.</p></article>
        </div>
      </section>
      <section id="questions"><h2>Common questions</h2>
        <details><summary>Who can I work with?</summary>Invite someone you already know using their sign-in email. You can start a quest from either side.</details>
        <details><summary>Can Mediary change the price?</summary>Both participants approve the exact change. The current agreement stays in force until the task giver funds any increase.</details>
        <details><summary>Does this move money?</summary>Funding and settlement currently use simulated rupees. No money is collected or transferred.</details>
        <details><summary>What if we disagree about delivery?</summary>Raise a dispute with the obligation in question. Mediary compares both accounts with the submitted evidence. Either participant can decline the proposed split and ask for a revision.</details>
        <details><summary>How do I join a quest from my phone?</summary>Open the shared quest link and sign in with the invited email. Accept the invitation under Quests. The local preview works only on the computer running it.</details>
      </section>
      <section className="closing" data-reveal>
        <h2>What are you working on together?</h2>
        <button className="primary" onClick={()=>open('register')} disabled={!config}>Start a quest →</button>
      </section>
    </main>
    <footer><b>mediary.</b>{config&&!config.accounts&&!config.setupRequired&&<a href="#workspace" onClick={()=>setLocal(true)}>Local workspace</a>}<a href="#home">Back to top ↑</a></footer>
    <dialog ref={dialog} className="account-dialog" onCancel={close}>
      {(showPanel||reset)&&<AuthPanel mode={mode} go={m=>{setError('');setMode(m)}} close={close} google={config?.google} error={error} setError={setError} ready={config?.accounts}/>}
    </dialog>
  </div>
}
