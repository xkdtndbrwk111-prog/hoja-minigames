import json,sys,os,statistics as st
d=sys.argv[1]; T0=int(open(d+'/events.txt').readline().split('=')[1])
P=[(0,150,'화면 OFF(USB 전원)'),(150,240,'화면 ON'),(240,300,'앱 전환·홈'),(300,420,'화면 OFF+배터리 모의'),(420,540,'딥 Doze 강제'),(540,600,'복귀')]
def load(f):
    rows=[]
    for l in open(f):
        try:
            r=json.loads(l)
            if 't' in r: rows.append(r)
        except: pass
    return rows
print('| 로그 | 구간 | 기록된 초/전체 | 틱 비율 | 최대 밀림 ms | 100ms 초과 틱 | CPU % | 핑 손실 | RTT p50 / 최대 ms | 재접속 | 끊김 ms |')
print('|---|---|---|---|---|---|---|---|---|---|---|')
for f in sorted(os.listdir(d)):
    if not f.endswith('.log'): continue
    rows=load(d+'/'+f)
    for a,b,name in P:
        rs=[r for r in rows if a<=r['t']-T0<b]
        if not rs: print(f'| {f} | {name} | 0/{b-a} | | | | | | | | |'); continue
        n=rs[0]['n']; ticks=sum(r['ticks'] for r in rs)
        ratio=f"{ticks/(n*120*(b-a)):.3f}" if n else '-'
        lm=max(r['lagMax'] for r in rs); l1=sum(r['lag100'] for r in rs); cpu=st.mean(r['cpu'] for r in rs)
        if 'sent' in rs[0]:
            s=sum(r['sent'] for r in rs); rc=sum(r['recv'] for r in rs)
            p50=[r['rttP50'] for r in rs if 'rttP50' in r]; mx=[r['rttMax'] for r in rs if 'rttMax' in r]
            cl=f"{(1-rc/s)*100 if s else 100:.1f}% | {st.median(p50) if p50 else '-'} / {max(mx) if mx else '-'} | {sum(r['reconnect'] for r in rs)} | {sum(r['downMs'] for r in rs):.0f}"
        else: cl='- | - | - | -'
        print(f"| {f[:-4]} | {name} | {len(rs)}/{b-a} | {ratio} | {lm} | {l1} | {cpu:.0f} | {cl} |")
