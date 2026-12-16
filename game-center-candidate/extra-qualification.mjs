// Qualification only: native host metadata is not an operational grant.
// Candidate room limits are bounded by the approved single-class 22 seats.
import {createRegistry,validateRegistry} from './game-registry.mjs';
import {EXTRA_GAMES} from '../multiplayer/platform/extra-native-games.mjs';
export function extraQualification(registry=createRegistry()){
 validateRegistry(registry);
 return Object.entries(EXTRA_GAMES).map(([hostId,host])=>{
  const row=registry.rows.find(x=>x.hostId===hostId);
  if(!row?.native||!row.native.scope.includes('class'))throw Error('EXTRA_REGISTRY_MISMATCH');
  const c=row.native.capacity;
  const sizes=host.sizes?[...host.sizes]:Array.from({length:Math.min(22,host.max)-host.min+1},(_,i)=>i+host.min);
  if(host.sizes?JSON.stringify(c.sizes)!==JSON.stringify(host.sizes):c.min!==host.min||c.max!==host.max)throw Error('EXTRA_CAPACITY_MISMATCH');
  return {id:row.id,hostId,mode:host.mode,capacity:sizes,durationMs:host.durationMs,inputs:[...row.native.inputs],requires:['P5_RESULT_SCHEMA','SCOPED_ADMISSION','ACTUAL_PHONE_LIFECYCLE','FIELD_DEVICE'],operational:false};
 });
}
