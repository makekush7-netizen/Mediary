import fs from 'node:fs';
import path from 'node:path';

import {seedDeal} from './deals.mjs';

// One revisioned document per room. The document includes its approvals,
// evidence, ledger and audit, which must commit in the same database write.
export async function openStore(env=process.env){
  const file=path.resolve(env.MEDIARY_DATA_FILE||'data/deals.json');
  fs.mkdirSync(path.dirname(file),{recursive:true});
  let db=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{deals:[seedDeal()]};
  function persist(next){
    const tmp=file+'.tmp';
    fs.writeFileSync(tmp,JSON.stringify(next,null,2),{mode:0o600});
    fs.renameSync(tmp,file);
    db=next;
  }
  if(!fs.existsSync(file))persist(db);
  return {
    shared:false,
    read:()=>db,
    write(deal,previous){
      const existing=db.deals.find(d=>d.id===deal.id);
      if(existing!==previous)throw Error('Deal changed during review. Refresh and retry.');
      persist({deals:previous?db.deals.map(d=>d===previous?deal:d):[...db.deals,deal]});
    }
  };
}

// Separate from the role-switching demo. Only the authenticated API can read
// these records. Keep each revision check and atomic rename in one event turn.
export function privateRooms(file='data/private-quests.json'){
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const rooms=new Map();
  if(fs.existsSync(file)){
    for(const row of JSON.parse(fs.readFileSync(file,'utf8')))rooms.set(row.id,row);
  }
  return {
    all:()=>Array.from(rooms.values()),
    find:id=>rooms.get(id),
    save(row,previous){
      if(rooms.get(row.id)!==previous)return false;
      const next=new Map(rooms);
      next.set(row.id,row);
      const tmp=file+'.tmp';
      fs.writeFileSync(tmp,JSON.stringify(Array.from(next.values())),{mode:0o600});
      fs.renameSync(tmp,file);
      rooms.set(row.id,row);
      return true;
    }
  };
}
