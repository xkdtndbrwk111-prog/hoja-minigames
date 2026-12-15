package main

import (
 "sync/atomic"
 "time"
)

// Each hockey match has its own goja Runtime, lock, goroutine and deadlines.
// No cross-match barrier. MatchRoom.advance owns the fixed-step catch-up rule.
const hockeyTickPeriod = time.Second / 120
type duelClockStats struct {
 ticks, skipped, late100, maxLateNS atomic.Uint64
}
func(s *duelClockStats) observe(late time.Duration,missed uint64){
 if late<0{late=0};s.ticks.Add(1);s.skipped.Add(missed)
 if late>100*time.Millisecond{s.late100.Add(1)}
 v:=uint64(late);for old:=s.maxLateNS.Load();v>old;old=s.maxLateNS.Load(){if s.maxLateNS.CompareAndSwap(old,v){break}}
}
func(s *duelClockStats) snapshot()map[string]any{
 return map[string]any{"ticks":s.ticks.Load(),"skippedWakeups":s.skipped.Load(),"lateOver100ms":s.late100.Load(),"maxWakeLateMs":float64(s.maxLateNS.Load())/float64(time.Millisecond)}
}
// Move to the next absolute deadline. Do not spin through stale wakeups:
// the canonical engine advances from monotonic time, not the wakeup count.
func nextDuelDeadline(due,now time.Time,period time.Duration)(time.Time,uint64){
 if now.Before(due){return due.Add(period),0}
 missed:=uint64(now.Sub(due)/period)
 return due.Add(time.Duration(missed+1)*period),missed
}
func(h *matchHost) loopHockey(slot int){
 // Stable per-duel phase offsets spread timer/encoding work across a tick.
 phase:=time.Duration(slot%30)*hockeyTickPeriod/30
 next:=time.Now().Add(hockeyTickPeriod+phase)
 pushPeriod:=time.Second/time.Duration(h.profile.snapshotHz)
 nextPush:=next.Add(pushPeriod)
 timer:=time.NewTimer(time.Until(next));defer timer.Stop()
 for{
  select{case <-h.stop:return;case <-timer.C:}
  select{case <-h.stop:return;default:}
  now:=time.Now()
  due:=next
  var missed uint64
  next,missed=nextDuelDeadline(due,now,hockeyTickPeriod)
  h.hockeyClock.observe(now.Sub(due),missed)
  if err:=h.hockeyPeriodic("tick");err!=nil{return}
  now=time.Now()
  if !now.Before(nextPush){
   nextPush,_=nextDuelDeadline(nextPush,now,pushPeriod)
   if err:=h.hockeyPeriodic("broadcast");err!=nil{return}
  }
  timer.Reset(time.Until(next))
 }
}
