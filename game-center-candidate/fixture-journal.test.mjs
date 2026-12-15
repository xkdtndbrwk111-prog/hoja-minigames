import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openFixtureJournal} from './fixture-journal.mjs';
const tx=(txId,matchId,seat,price)=>({txId,matchId,seat,price});
const evidence=(kind,evidenceId,extra={})=>({kind,evidenceId,...extra});
const dir=mkdtempSync(join(tmpdir(),'hoja-fixture-journal-'));
function child(source){const r=spawnSync(process.execPath,['--input-type=module','-e',`import {openFixtureJournal} from ${JSON.stringify(new URL('./fixture-journal.mjs',import.meta.url).href)};const j=openFixtureJournal(${JSON.stringify(dir)}); ${source}`],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout)}
try{
 let j=openFixtureJournal(dir,{a:50,b:30});
 const a=tx('tx1','match1','a',5),b=tx('tx2','match1','b',3);
 j.charge(a);j.charge(b);assert.deepEqual(j.snapshot().balances,{a:45,b:27});
 assert.deepEqual(child('console.log(JSON.stringify(j.pending()))').map(t=>t.txId),['tx1','tx2']);
 const charged=child('j.charge({txId:"tx1",matchId:"match1",seat:"a",price:5}); console.log(JSON.stringify(j.snapshot().balances))');
 assert.deepEqual(charged,{a:45,b:27});
 j=openFixtureJournal(dir);assert.throws(()=>j.charge({...a,price:6}),/TX_CONFLICT/);assert.throws(()=>j.charge({...a,txId:'other'}),/DUPLICATE_SEAT_MATCH/);
 assert.throws(()=>j.finalize({txId:'tx1',matchId:'match1',evidence:evidence('unconfirmed-expired','e0')}),/PENDING/);
 assert.throws(()=>j.finalize({txId:'tx1',matchId:'bad',evidence:evidence('normal','e1')}),/UNKNOWN_TX/);
 const settled=child('console.log(JSON.stringify(j.finalize({txId:"tx1",matchId:"match1",evidence:{kind:"normal",evidenceId:"host1"}})))');
 assert.equal(settled.status,'settled');assert.equal(settled.balance,45);
 const refunded=child('console.log(JSON.stringify(j.finalize({txId:"tx2",matchId:"match1",evidence:{kind:"confirmed-failure",evidenceId:"fault1"}})))');
 assert.equal(refunded.status,'refunded');assert.equal(refunded.balance,30);
 j=openFixtureJournal(dir);assert.deepEqual(j.pending(),[]);assert.deepEqual(j.snapshot().balances,{a:45,b:30});
 assert.deepEqual(j.finalize({txId:'tx1',matchId:'match1',evidence:evidence('confirmed-failure','late')}),settled);
 assert.deepEqual(j.finalize({txId:'tx2',matchId:'match1',evidence:evidence('normal','late-host')}),refunded);
 assert.deepEqual(j.snapshot().balances,{a:45,b:30});
 // A different class ledger can fail after a debit; explicit compensation must survive restart.
 j.charge(tx('tx3','match2','a',5));assert.throws(()=>j.charge(tx('tx4','match2','b',31)),/INSUFFICIENT/);
 j=openFixtureJournal(dir);assert.deepEqual(j.pending().map(t=>t.txId),['tx3']);
 const compensation=j.finalize({txId:'tx3',matchId:'match2',evidence:evidence('confirmed-failure','partial-fail')});assert.equal(compensation.status,'refunded');assert.equal(compensation.balance,45);
 j.charge(tx('tx5','match3','b',0));assert.equal(j.finalize({txId:'tx5',matchId:'match3',evidence:evidence('unconfirmed-expired','expired',{deadlinePassed:true})}).status,'refunded');
 assert.deepEqual(openFixtureJournal(dir).snapshot().balances,{a:45,b:30});
 // Corruption cannot silently initialize a new ledger.
 writeFileSync(join(dir,'fixture-ledger.json'),'{broken');assert.throws(()=>openFixtureJournal(dir,{a:999}));
 console.log('FIXTURE_JOURNAL_PASS: restart, duplicate debit/receipt, delayed conflict, partial compensation, zero price, corrupt fail closed');
}finally{rmSync(dir,{recursive:true,force:true})}
