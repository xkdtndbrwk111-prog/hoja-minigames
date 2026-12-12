// Board-facing candidate port. Direct authenticated loopback adapter; no Supabase SDK or main-server implementation.
export function createDirectTeacherTransport({base='',token,request=fetch}={}){
 if(typeof token!=='string'||!(/^[a-f0-9]{48}$/.test(token)))throw Error('관리 인증키를 확인하세요.');
 const post=async(path,body={})=>{
  const r=await request(base+'/api/admin/'+path,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(5000)});
  if(!r.ok){let e;try{e=(await r.json()).error;}catch{}throw Error(e||'요청 실패 '+r.status);}return r.json();
 };
 return Object.freeze({mode:'local',status:()=>post('teacher-status'),setup:data=>post('setup',data),invitations:()=>post('invitations'),start:(sessionId,delayMs=3000)=>post('prepare',{sessionId,delayMs}),release:(sessionId,id)=>post('release',{sessionId,id}),results:()=>post('results')});
}
// Cloud board projection: absent batch stays unknown, never turns unknown into zero.
// A batch is a verified, session-matched event from a future cloud adapter, not a polling fallback.
export function admissionProjection({sessionId,mode,localStatus,completedBatch,classId}){
 const source=mode==='local'?localStatus:completedBatch;
 if(!source||source.sessionId!==sessionId||!Array.isArray(source.roster))return null;
 const rows=source.roster.filter(p=>!classId||p.classId===classId);
 return {count:rows.length,rows};
}
