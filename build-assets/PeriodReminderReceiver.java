package com.wawa.cyclebuddy.recovery;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import java.text.DateFormat;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.UUID;

public final class PeriodReminderReceiver extends BroadcastReceiver {
    static final String FIRE="com.wawa.cyclebuddy.recovery.PERIOD_REMINDER";
    static final String PREF="petal_rolling_period_alert";
    static final String CHANNEL="petal_period_reminders";
    static final int REQUEST=26112602, NOTIFICATION=26112602;
    static final Object LOCK=new Object();

    static SharedPreferences store(Context c){return c.getSharedPreferences(PREF,Context.MODE_PRIVATE);}
    static AlarmManager alarm(Context c){return (AlarmManager)c.getSystemService(Context.ALARM_SERVICE);}
    static NotificationManager notifications(Context c){return (NotificationManager)c.getSystemService(Context.NOTIFICATION_SERVICE);}

    static void ensureChannel(Context c){
        if(Build.VERSION.SDK_INT>=26){
            NotificationChannel ch=new NotificationChannel(CHANNEL,"แจ้งเตือนรอบเดือน",NotificationManager.IMPORTANCE_DEFAULT);
            ch.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
            notifications(c).createNotificationChannel(ch);
        }
    }

    static boolean canNotify(Context c){
        if(Build.VERSION.SDK_INT>=33&&c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return false;
        if(!notifications(c).areNotificationsEnabled())return false;
        ensureChannel(c);
        if(Build.VERSION.SDK_INT<26)return true;
        NotificationChannel channel=notifications(c).getNotificationChannel(CHANNEL);
        return channel!=null&&channel.getImportance()!=NotificationManager.IMPORTANCE_NONE;
    }

    static String fingerprint(PeriodRule r){return r.first+"|"+r.cycle+"|"+r.lead+"|"+r.hour+"|"+r.minute+"|"+r.hide;}
    static PeriodRule rule(SharedPreferences p){
        try{return new PeriodRule(p.getString("first",""),p.getInt("cycle",0),p.getInt("lead",0),p.getInt("hour",0),p.getInt("minute",0),p.getBoolean("hide",true));}
        catch(RuntimeException ex){return null;}
    }
    static Intent fireIntent(Context c){return new Intent(c,PeriodReminderReceiver.class).setAction(FIRE);}
    static PendingIntent pending(Context c,int flags){return PendingIntent.getBroadcast(c,REQUEST,fireIntent(c),flags|PendingIntent.FLAG_IMMUTABLE);}
    static void disarm(Context c,SharedPreferences p){
        PendingIntent old=pending(c,PendingIntent.FLAG_NO_CREATE);
        if(old!=null){alarm(c).cancel(old);old.cancel();}
        p.edit().remove("token").remove("date").remove("at").remove("period").remove("zone").commit();
    }
    static void clear(Context c){
        synchronized(LOCK){SharedPreferences p=store(c);disarm(c,p);p.edit().clear().commit();notifications(c).cancel(NOTIFICATION);}
    }
    static String configure(Context c,PeriodRule r){
        synchronized(LOCK){
            SharedPreferences p=store(c);
            PeriodRule saved=rule(p);
            final TimeZone zone=TimeZone.getDefault();
            boolean same=saved!=null&&fingerprint(saved).equals(fingerprint(r));
            long now=System.currentTimeMillis();
            String day=p.getString("date","");
            if(same&&zone.getID().equals(p.getString("zone",""))&&!day.isEmpty()&&day.compareTo(PeriodRule.key(now,zone))>=0&&pending(c,PendingIntent.FLAG_NO_CREATE)!=null&&canNotify(c))return day;
            if(!p.edit().putString("first",r.first).putInt("cycle",r.cycle).putInt("lead",r.lead)
               .putInt("hour",r.hour).putInt("minute",r.minute).putBoolean("hide",r.hide).commit())throw new IllegalStateException("Cannot save reminder");
            return arm(c,p,r,now);
        }
    }
    private static String arm(Context c,SharedPreferences p,PeriodRule r,long now){
        disarm(c,p);
        // Keep the recurrence even if Android currently suppresses notifications.
        // It can recover at the next scheduled occurrence without opening the WebView.
        TimeZone zone=TimeZone.getDefault();
        PeriodRule.Occurrence next=r.next(now,zone,p.getString("lastDelivered",""));
        String token=UUID.randomUUID().toString();
        Intent event=fireIntent(c).putExtra("token",token);
        PendingIntent planned=PendingIntent.getBroadcast(c,REQUEST,event,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        if(!p.edit().putString("token",token).putString("zone",zone.getID()).putString("date",next.day)
           .putLong("at",next.at).putString("period",next.periodStart).commit()){
            planned.cancel();throw new IllegalStateException("Cannot save scheduled reminder");
        }
        alarm(c).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,next.at,planned);
        return next.day;
    }
    @Override public void onReceive(Context context,Intent intent){
        synchronized(LOCK){
            SharedPreferences p=store(context);
            PeriodRule r=rule(p);
            if(r==null)return;
            String action=intent.getAction();
            long now=System.currentTimeMillis();
            if(FIRE.equals(action)){
                if(!p.getString("token","").equals(intent.getStringExtra("token")))return;
                String day=p.getString("date",""),period=p.getString("period","");
                long at=p.getLong("at",0L);
                boolean inTime=now>=at&&!day.isEmpty()&&day.equals(PeriodRule.key(now,TimeZone.getDefault()));
                boolean notify=inTime&&!day.equals(p.getString("lastDelivered",""))&&canNotify(context);
                if(notify)p.edit().putString("lastDelivered",day).commit();
                // Arm the next date before posting this alert. No finite list or WebView dependency.
                arm(context,p,r,now);
                if(notify)publish(context,r,period);
            }else if(Intent.ACTION_BOOT_COMPLETED.equals(action)||Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                 ||Intent.ACTION_TIME_CHANGED.equals(action)||Intent.ACTION_TIMEZONE_CHANGED.equals(action)){
                arm(context,p,r,now);
            }
        }
    }
    private static void publish(Context c,PeriodRule r,String period){
        ensureChannel(c);
        DateFormat date=new SimpleDateFormat("d MMMM",Locale.forLanguageTag("th-TH"));
        date.setTimeZone(TimeZone.getDefault());
        String body=r.hide?"ใกล้ถึงวันรอบเดือนที่คาดการณ์ไว้":
            "คาดว่าประจำเดือนจะมา "+date.format(new Date(PeriodRule.parse(period,TimeZone.getDefault()).getTimeInMillis()));
        Intent launch=new Intent(c,MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent open=PendingIntent.getActivity(c,NOTIFICATION,launch,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(c,CHANNEL):new Notification.Builder(c);
        b.setSmallIcon(R.drawable.petal_reminder_icon).setContentTitle("Petal Cycle · เตือนรอบเดือน").setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body)).setVisibility(Notification.VISIBILITY_PRIVATE)
            .setCategory(Notification.CATEGORY_REMINDER).setAutoCancel(true).setContentIntent(open);
        if(Build.VERSION.SDK_INT<26)b.setDefaults(Notification.DEFAULT_ALL);
        notifications(c).notify(NOTIFICATION,b.build());
    }
}
