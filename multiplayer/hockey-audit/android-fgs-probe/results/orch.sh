#!/bin/bash
# usage: orch.sh <tag> <mode shell|app>   timeline 600 s on S25 (main) + Flip5 (game), Mac as student client
A=$HOJA_TC/android-sdk/platform-tools/adb; S=$WORK
TAG=$1; MODE=$2; DUR=600; MAIN=S25; GAME=FLIP5; MIP=$MAIN_IP; GIP=$GAME_IP
OUT=$S/$TAG; mkdir -p $OUT
both(){ $A -s $MAIN shell "$1" & b1=$!; $A -s $GAME shell "$1" & b2=$!; wait $b1 $b2; }
start(){ s=$1; args=$2
 if [ $MODE = shell ]; then $A -s $s shell "mkdir -p /data/local/tmp/hoja-fgs-test && cd /data/local/tmp/hoja-fgs-test && umask 077; ./fieldprobe hockey-bench.js $DUR $args > probe.log 2>&1 </dev/null & echo \$!"
 else $A -s $s shell "am start -n kr.hoja.fgsprobe/.StartActivity --es args '$DUR $args' --ez wake true --ez wifi ${WIFI:-false}" >/dev/null; fi }
start $GAME "field:10:28870:-"; sleep 2; start $MAIN "field:1:28870:$GIP:28870"
( cd $S && ./fieldprobe-mac hockey-bench.js $DUR field:0:0:$GIP:28870 > $OUT/mac-to-game.log 2>&1 ) &
( cd $S && ./fieldprobe-mac hockey-bench.js $DUR field:0:0:$MIP:28870 > $OUT/mac-to-main.log 2>&1 ) &
T0=$(date +%s); echo "T0=$T0" > $OUT/events.txt
ev(){ echo "$(( $(date +%s)-T0 )) $1" >> $OUT/events.txt; }
sample(){ for s in $MAIN $GAME; do $A -s $s shell 'p=$(ps -A -o PID,ARGS | grep "[l]ibfieldprobe.so\|[.]/fieldprobe hockey" | awk "{print \$1}" | head -1); wl=$(dumpsys power | grep -c "HOJA:fgs-probe"); echo "pid=$p wl=$wl cpuset=$(cat /proc/$p/cpuset 2>/dev/null) cg=$(grep -o "cpuset:[^ ]*\|0::[^ ]*" /proc/$p/cgroup 2>/dev/null|tr "\n" " ") rss=$(grep VmRSS /proc/$p/status|awk "{print \$2}")kB temp=$(dumpsys battery|grep -m1 temperature|awk "{print \$2/10}") lvl=$(dumpsys battery|grep -m1 " level"|awk "{print \$2}") cur=$(cat /sys/class/power_supply/battery/current_now) wake=$(dumpsys power|grep -m1 -o "mWakefulness=[A-Za-z]*") idle=$(dumpsys deviceidle|grep -m1 -o "mState=[A-Z_]*")/$(dumpsys deviceidle|grep -m1 -o "mLightState=[A-Z_]*") freq=$(cat /sys/devices/system/cpu/cpu*/cpufreq/scaling_cur_freq|awk "{printf \"%d \",\$1/1000}")"' | sed "s/^/$(( $(date +%s)-T0 )) $s /" >> $OUT/samples.txt; done; }
( while [ $(( $(date +%s)-T0 )) -lt $DUR ]; do sample; sleep 10; done ) &
SAMP=$!
at(){ while [ $(( $(date +%s)-T0 )) -lt $1 ]; do sleep 1; done; }
both "input keyevent KEYCODE_SLEEP"; ev "screen-off (USB power)"
at 150; both "input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard"; ev "screen-on"
at 240; both "am start -a android.settings.SETTINGS"; ev "app-switch: settings in front"
at 270; both "input keyevent KEYCODE_HOME"; ev "home"
at 300; both "dumpsys battery unplug; input keyevent KEYCODE_SLEEP"; ev "screen-off + battery-unplug simulated"
at 420; both "dumpsys deviceidle force-idle"; ev "deviceidle force-idle (deep doze)"
at 540; both "dumpsys deviceidle unforce; dumpsys battery reset"; ev "unforce + battery reset"
at $((DUR+5)); kill $SAMP 2>/dev/null; sleep 3
for s in $MAIN $GAME; do if [ $MODE = shell ]; then $A -s $s shell cat /data/local/tmp/hoja-fgs-test/probe.log > $OUT/$s.log; else $A -s $s shell run-as kr.hoja.fgsprobe cat files/probe.log > $OUT/$s.log; fi; done
echo done
