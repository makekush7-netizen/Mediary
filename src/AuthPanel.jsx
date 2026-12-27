import React,{useState} from 'react';
import {supabase,signIn} from './supabase.js';

const titles={login:'Welcome back',register:'Create your account',forgot:'Reset your password',reset:'Choose a new password',link:'Sign in by email'};

export default function AuthPanel({mode,go,close,google,error,setError,ready}){
 const [pending,setPending]=useState(false);
 const [email,setEmail]=useState('');
 const [notice,setNotice]=useState('');
 const [show,setShow]=useState(false);
 const register=mode==='register',reset=mode==='reset',password=register||reset||mode==='login';
 const move=next=>{setNotice('');setShow(false);go(next)};
 async function submit(e){
   e.preventDefault();
   if(pending)return;
   const fields=new FormData(e.currentTarget),pass=fields.get('password'),name=String(fields.get('name')||'').trim();
   setError('');setNotice('');
   if(register&&!name)return setError('Enter your name.');
   if((register||reset)&&fields.get('confirm')!==pass)return setError('Passwords must match.');
   const address=email.trim(),redirectTo=location.origin+'/'+location.search;
   setPending(true);
   try{
     let result;
     if(register){
       result=await supabase.auth.signUp({email:address,password:pass,options:{data:{full_name:name},emailRedirectTo:redirectTo}});
       if(!result.error&&!result.data.session)setNotice('Check your inbox to confirm your email. Already registered? Sign in below.');
     }else if(reset){
       result=await supabase.auth.updateUser({password:pass});
       if(!result.error)close();
     }else if(mode==='forgot'){
       result=await supabase.auth.resetPasswordForEmail(address,{redirectTo:location.origin+'/?reset=1'});
       if(!result.error)setNotice('If this email has an account, you’ll receive a password reset link.');
     }else if(mode==='link'){
       result=await supabase.auth.signInWithOtp({email:address,options:{shouldCreateUser:false,emailRedirectTo:redirectTo}});
       if(!result.error)setNotice('Open the sign-in link on this device.');
     }else result=await supabase.auth.signInWithPassword({email:address,password:pass});
     if(result.error)throw result.error;
     if(result.data?.session&&mode!=='reset')close();
   }catch(e){setError(e.message||'Could not connect. Try again.')}
   finally{setPending(false)}
 }
 return <section className="auth-panel">
   <div className="modal-head"><h2>{titles[mode]}</h2><button aria-label="Close" onClick={close}>✕</button></div>
   {!ready&&<p className="connection-copy">Hosted quests need a server connection. You can sign in here and return when the connection is ready.</p>}
   {google&&(register||mode==='login')&&<>
     <button className="outline google-action" disabled={pending} onClick={()=>signIn().catch(e=>setError(e.message))}><b>G</b> Continue with Google</button>
     <div className="or-line">or use email</div>
   </>}
   <form key={mode} onSubmit={submit}>
     {register&&<label>Full name<input name="name" required maxLength={60} autoComplete="name" placeholder="Your name"/></label>}
     {!reset&&<label>Email address<input name="email" required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label>}
     {password&&<>
       <label>Password<span className="passfield"><input type={show?'text':'password'} name="password" minLength={mode==='login'?1:8} autoComplete={mode==='login'?'current-password':'new-password'} placeholder={mode==='login'?'Your password':'At least 8 characters'} required/><button type="button" onClick={()=>setShow(!show)}>{show?'Hide':'Show'}</button></span></label>
       {(reset||register)&&<label>Confirm password<input type={show?'text':'password'} autoComplete="new-password" name="confirm" required/></label>}
     </>}
     {mode==='login'&&<button type="button" className="auth-link forgot" onClick={()=>move('forgot')}>Forgot password?</button>}
     {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
     <button className="primary" disabled={pending}>{pending?'Please wait…':({register:'Create account',login:'Sign in',forgot:'Send reset link',link:'Send sign-in link',reset:'Save password'})[mode]}</button>
   </form>
   {mode==='login'&&<button className="auth-link" onClick={()=>move('link')}>Email me a sign-in link</button>}
   {!reset&&<p className="auth-change">{mode==='login'?'New to Mediary? ':register?'Already registered? ':''}
     <button className="auth-link" onClick={()=>move(mode==='login'?'register':'login')}>{mode==='login'?'Create account':'Sign in'}</button></p>}
 </section>
}
