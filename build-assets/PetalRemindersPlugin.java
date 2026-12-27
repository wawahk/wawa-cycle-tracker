package com.wawa.cyclebuddy.recovery;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name="PetalReminders")
public final class PetalRemindersPlugin extends Plugin {
    @PluginMethod public void configure(PluginCall call){
        try{
            PeriodRule r=new PeriodRule(call.getString("first",""),call.getInt("cycle",0),call.getInt("lead",0),
            call.getInt("hour",0),call.getInt("minute",0),call.getBoolean("hide",true));
            String date=PeriodReminderReceiver.configure(getContext(),r);
            JSObject out=new JSObject();
            out.put("date",date);
            out.put("enabled",PeriodReminderReceiver.canNotify(getContext()));
            call.resolve(out);
        }catch(RuntimeException ex){call.reject("Could not schedule continuous reminder",ex);}
    }
    @PluginMethod public void clear(PluginCall call){
        try{PeriodReminderReceiver.clear(getContext());call.resolve();}
        catch(RuntimeException ex){call.reject("Could not turn off reminders",ex);}
    }
}
