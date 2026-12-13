// Trusted result projection for student presentation. No ranking or scoring rules here.
export function studentBubbleResult(view){
 const r=view?.result;if(view?.phase!=='finished'||!r||r.round!==view.round||!Array.isArray(r.rows)||!['individual','class','team'].includes(view.mode)||r.mode!==undefined&&r.mode!==view.mode||!Object.prototype.hasOwnProperty.call(r,'winner'))return null;
 const me=r.rows.find(p=>p.id===view.selfId&&!p.bot);if(!me)return null;
 const w=r.winner,mode=view.mode,key=mode==='team'?'teamId':mode==='class'?'classId':'id',winKey=mode==='individual'?'playerId':key;
 if(w!==null&&(!w||typeof w[winKey]!=='string'))return null;
 const num=x=>Number.isSafeInteger(x)&&x>=0?x:null;
 const groups=[];
 if(mode!=='individual'){const rows=[...r.rows,...(r.bots??[])];for(const p of rows){const id=p[key];if(typeof id!=='string')return null;let g=groups.find(g=>g.id===id);if(!g){g={id,label:mode==='team'?(id==='blue'?'파랑 팀':'빨강 팀'):p.classLabel,own:me[key]===id,humans:0,bots:0,alive:0,score:0,known:true};groups.push(g);}g.humans+=Number(!p.bot);g.bots+=Number(!!p.bot);g.alive+=Number(p.status==='alive');if(num(p.score)===null)g.known=false;else g.score+=p.score;}for(const g of groups)if(!g.known)g.score=null;}
 const winnerRow=mode==='individual'&&w?r.rows.find(p=>p.id===w.playerId):null,winnerGroup=mode!=='individual'&&w?groups.find(g=>g.id===w[winKey]):null;
 if(w!==null&&!winnerRow&&!winnerGroup)return null;
 return {mode,round:r.round,outcome:w===null?'draw':w[winKey]===me[key]?'win':'loss',reason:r.reason,score:num(me.score),attacks:num(me.attacks),defended:num(me.defended),winnerLabel:w===null?null:winnerRow?winnerRow.number+'번':winnerGroup.label,groups};
}
export function mountBubbleResult(shell){
 const el=document.createElement('section');el.className='bubble-final-result';el.hidden=true;el.setAttribute('aria-live','polite');shell.shell.append(el);
 let last='';
 const add=(p,tag,text,cls)=>{const e=document.createElement(tag);if(cls)e.className=cls;e.textContent=text;p.append(e);return e;};
 return {update(v){const m=studentBubbleResult(v);if(!m){el.hidden=true;last='';return;}const sig=JSON.stringify(m);if(sig===last)return;last=sig;el.hidden=false;el.replaceChildren();el.dataset.outcome=m.outcome;
 const heading=add(el,'div','','bubble-final-hero');add(heading,'p',({individual:'개인전',team:'학급 내 팀전',class:'학급 대항전'})[m.mode]+' · '+m.round+'회차');add(heading,'h1',({win:'승리!',loss:'경기 종료',draw:'무승부'})[m.outcome]);add(heading,'p',m.winnerLabel?m.winnerLabel+' 승리':m.reason==='time-limit'?'제한 시간 종료':'승자 없음');
 const metrics=add(el,'div','','bubble-final-metrics');for(const [label,n] of [['내 점수',m.score],['공격',m.attacks],['방어',m.defended]]){const card=add(metrics,'div','','bubble-final-paper');add(card,'span',label);add(card,'strong',n===null?'—':String(n));}
 if(m.groups.length){const list=add(el,'div','','bubble-final-groups');for(const g of m.groups){const card=add(list,'div','','bubble-final-paper');card.dataset.own=String(g.own);add(card,'strong',g.label);add(card,'p',g.humans+'명'+(g.bots?' + 봇 '+g.bots+'명':''));add(card,'p',g.alive+' 생존 · '+(g.score===null?'점수 확인 중':g.score+'점'+(g.bots?' (봇 포함)':'')));}}
 add(el,'p','선생님의 다음 경기 안내를 기다려 주세요.','bubble-final-wait');
 },destroy(){el.remove();}};
}
