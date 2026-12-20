export const effectiveStatusSQL = (alias="m",nowParam="$1") =>
  `CASE WHEN ${alias}.status IS NULL OR (${alias}.status='suspended' AND ${alias}.suspended_until <= ${nowParam}) THEN 'active' ELSE ${alias}.status END`;
export function isRestricted(status){return status==="banned"||status==="suspended";}
export function effectiveState(row,now=Date.now()){
  if(!row?.status||row.status==="active"||(row.status==="suspended"&&Number(row.suspended_until)<=now))return {
    status:"active",restricted:false,reason:null,suspendedUntil:null,updatedAt:row?.updated_at??null
  };
  return {status:row.status,restricted:isRestricted(row.status),reason:row.reason,
    suspendedUntil:row.suspended_until===null?null:Number(row.suspended_until),updatedAt:Number(row.updated_at)};
}
export async function readAccountState(db,id){
  const row=await db.prepare("SELECT status,reason,suspended_until,updated_at FROM account_moderation WHERE user_id=?").get(id);
  return effectiveState(row);
}
export async function readAccountHistory(db,id,{admin=false,limit=100}={}){
  const columns=admin?'e.id,e.action,e.reason,e.suspended_until AS "suspendedUntil",e.created_at AS "createdAt",u.username AS "operator"':'e.id,e.action,e.reason,e.suspended_until AS "suspendedUntil",e.created_at AS "createdAt"';
  const from=admin?"moderation_events e LEFT JOIN users u ON u.id=e.actor_id":"moderation_events e";
  const history=await db.prepare(`SELECT ${columns} FROM ${from} WHERE e.user_id=? ORDER BY e.created_at DESC,e.id DESC LIMIT ?`).all(id,limit);
  const total=(await db.prepare("SELECT count(*) AS total FROM moderation_events WHERE user_id=?").get(id)).total;
  return {history,total:Number(total)};
}
export async function readAccountOverview(db,id){
  return {...await readAccountState(db,id),...await readAccountHistory(db,id,{limit:100})};
}
