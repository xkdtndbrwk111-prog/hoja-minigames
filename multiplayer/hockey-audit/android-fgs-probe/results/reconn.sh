#!/bin/bash
A=$HOJA_TC/android-sdk/platform-tools/adb; M=S25; G=FLIP5; D=/data/local/tmp/hoja-fgs-test
st(){ ( $A -s $1 shell "cd $D && ./fieldprobe hockey-bench.js $2 $3 > $4 2>&1 </dev/null" >/dev/null 2>&1 & ) ; }
T0=$(date +%s); echo T0=$T0
st $G 200 field:2:28870:- g1.log; sleep 2; st $M 120 field:1:0:$GAME_IP:28870 m.log
sleep 30; $A -s $G shell 'kill -9 $(pidof fieldprobe)'; echo "kill game @$(( $(date +%s)-T0 ))"; sleep 10; st $G 120 field:2:28870:- g2.log; echo "restart game @$(( $(date +%s)-T0 ))"
sleep 30; $A -s $M shell 'kill -9 $(pidof fieldprobe)'; echo "kill main @$(( $(date +%s)-T0 ))"; sleep 3; st $M 30 field:1:0:$GAME_IP:28870 m2.log; echo "restart main @$(( $(date +%s)-T0 ))"; sleep 34
$A -s $M shell "cat $D/m.log; echo ---; cat $D/m2.log" | python3 -c "
import sys,json
T0=$T0
for l in sys.stdin:
  l=l.strip()
  if l=='---': print('--- main restarted'); continue
  try: r=json.loads(l)
  except: continue
  if 't' in r and (r['reconnect'] or r['downMs'] or r['recv']<15): print(r['t']-T0, 'sent',r['sent'],'recv',r['recv'],'reconn',r['reconnect'],'downMs',r['downMs'],'rttMax',r.get('rttMax'))
"
$A -s $G shell 'kill $(pidof fieldprobe) 2>/dev/null; sleep 1; pidof fieldprobe; echo g-clean'; $A -s $M shell 'pidof fieldprobe; echo m-clean'
pkill -f "shell cd /data/local/tmp/hoja-fgs-test" ; echo end
