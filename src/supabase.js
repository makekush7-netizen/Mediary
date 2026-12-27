import {createClient} from '@supabase/supabase-js';

const url=import.meta.env.VITE_SUPABASE_URL;
const key=import.meta.env.VITE_SUPABASE_ANON_KEY;
export const supabase=url&&key?createClient(url,key):null;
export async function authHeaders(){
  const session=(await supabase?.auth.getSession())?.data.session;
  return session?{Authorization:'Bearer '+session.access_token}:{};
}

export async function signIn(){
  const {error}=await supabase.auth.signInWithOAuth({
    provider:'google',options:{redirectTo:location.origin+'/'+location.search,queryParams:{prompt:'select_account'}}
  });
  if(error)throw error;
}

export function subscribeToQuest(id,refresh,status){
  const channel=supabase.channel('quest-'+id)
    .on('postgres_changes',{event:'UPDATE',schema:'public',table:'mediary_updates',filter:'id=eq.'+id},refresh)
    .subscribe(state=>{
      status(state==='SUBSCRIBED');
      if(state==='SUBSCRIBED')refresh();
    });
  return ()=>{supabase.removeChannel(channel)};
}
