// Candidate document owner. Registration, not leisure availability, gates
// teacher invitation polling. No transport discovery or credential storage.
import {createTeacherForeground,createTeacherForegroundScheduler} from './teacher-foreground.mjs';
export function mountCenterTeacherRuntime({doc,lobby,monitor,review,driver,onState=()=>{},onError=()=>{},intervalMs=500}){
 if(!doc||!lobby||!monitor||!review||!driver)throw Error('CENTER_RUNTIME_PORT');
 let disposed=false;
 const eligible=()=>{const s=lobby.snapshot();return !disposed&&doc.visibilityState==='visible'&&s.registration==='registered'&&!s.busy&&!s.unknownGame};
 const foreground=createTeacherForeground({monitor,review,driver,visible:eligible,onError});
 const controller={async pulse(){if(!eligible())return driver.snapshot();try{return await foreground.pulse()}finally{if(!disposed)onState(driver.snapshot())}},dispose:()=>foreground.dispose()};
 const scheduler=createTeacherForegroundScheduler({controller,doc,intervalMs,onError});
 scheduler.start();
 return Object.freeze({pause:()=>scheduler.stop(),resume:()=>{if(!disposed)scheduler.start()},pulse:()=>controller.pulse(),snapshot:()=>foreground.snapshot(),dispose(){if(disposed)return;disposed=true;scheduler.dispose()}});
}
