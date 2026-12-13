package kr.hoja.fgsprobe;
import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
/** ADB-only trampoline: a visible activity may start a foreground service on every Android version. */
public final class StartActivity extends Activity {
 @Override protected void onCreate(Bundle b){super.onCreate(b);
  Intent i=new Intent(this,ProbeService.class);if(getIntent().getExtras()!=null)i.putExtras(getIntent().getExtras());i.setAction(getIntent().getAction());
  startForegroundService(i);finish();}
}
