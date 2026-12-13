package kr.hoja.fgsprobe;
import android.app.*;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.*;
import java.io.*;

/**
 * Candidate server owner: foreground service + PARTIAL_WAKE_LOCK (+ optional Wi-Fi lock) that runs a
 * native server binary as a child process. extras: args (string), wake (bool, default true), wifi (bool).
 * Action STOP ends the child, releases every lock and removes the notification.
 */
public final class ProbeService extends Service {
 private volatile java.lang.Process child;private PowerManager.WakeLock wake;private WifiManager.WifiLock wifi;private Thread worker;
 @Override public IBinder onBind(Intent i){return null;}
 @Override public void onCreate(){super.onCreate();getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("fgs","HOJA 서버 시험",NotificationManager.IMPORTANCE_LOW));}
 @Override public int onStartCommand(Intent i,int flags,int id){
  Notification n=new Notification.Builder(this,"fgs").setSmallIcon(android.R.drawable.ic_menu_info_details).setContentTitle("HOJA 서버 시험 실행 중").setOngoing(true).build();
  if(Build.VERSION.SDK_INT>=29)startForeground(28870,n,ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);else startForeground(28870,n);
  if(i==null||"STOP".equals(i.getAction())){stopSelf();return START_NOT_STICKY;}
  if(worker!=null)return START_NOT_STICKY;
  final String args=i.getStringExtra("args");final boolean useWake=i.getBooleanExtra("wake",true),useWifi=i.getBooleanExtra("wifi",false);
  worker=new Thread(()->{
   try{
    if(useWake){wake=getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"HOJA:fgs-probe");wake.setReferenceCounted(false);wake.acquire(4*3600_000L);}
    if(useWifi){wifi=getSystemService(WifiManager.class).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF,"HOJA:fgs-probe");wifi.setReferenceCounted(false);wifi.acquire();}
    File dir=getFilesDir(),script=new File(dir,"hockey-bench.js");
    try(InputStream in=getAssets().open("hockey-bench.js");OutputStream out=new FileOutputStream(script)){byte[] b=new byte[65536];int r;while((r=in.read(b))>0)out.write(b,0,r);}
    java.util.List<String> cmd=new java.util.ArrayList<>();cmd.add(new File(getApplicationInfo().nativeLibraryDir,"libfieldprobe.so").getAbsolutePath());cmd.add(script.getAbsolutePath());
    for(String a:args.trim().split("\\s+"))cmd.add(a);
    ProcessBuilder pb=new ProcessBuilder(cmd).directory(dir).redirectErrorStream(true).redirectOutput(new File(dir,"probe.log"));
    child=pb.start();
    try(FileWriter f=new FileWriter(new File(dir,"probe.state"))){f.write("started wake="+useWake+" wifi="+useWifi+" at="+System.currentTimeMillis()+"\n");}
    child.waitFor();
   }catch(Exception e){android.util.Log.w("HojaFgs","probe failed: "+e);}
   finally{child=null;release();new Handler(Looper.getMainLooper()).post(this::stopSelf);}
  },"hoja-fgs-probe");worker.start();return START_NOT_STICKY;
 }
 private synchronized void release(){
  if(wake!=null){if(wake.isHeld())wake.release();wake=null;}
  if(wifi!=null){if(wifi.isHeld())wifi.release();wifi=null;}
 }
 @Override public void onDestroy(){java.lang.Process p=child;if(p!=null)p.destroy();if(worker!=null)worker.interrupt();release();stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();}
}
