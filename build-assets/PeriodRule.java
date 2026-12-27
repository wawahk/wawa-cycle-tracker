package com.wawa.cyclebuddy.recovery;

import java.util.Calendar;
import java.util.GregorianCalendar;
import java.util.Locale;
import java.util.TimeZone;

/** Local wall-clock cycle math. UTC ordinals keep daylight saving out of date differences. */
final class PeriodRule {
    final String first;
    final int cycle, lead, hour, minute;
    final boolean hide;

    PeriodRule(String first, int cycle, int lead, int hour, int minute, boolean hide) {
        if (first == null || !first.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}") ||
            cycle < 15 || cycle > 60 || lead < 1 || lead > 10 ||
            hour < 0 || hour > 23 || minute < 0 || minute > 59) throw new IllegalArgumentException("Invalid period reminder");
        parse(first, TimeZone.getTimeZone("UTC")).getTimeInMillis();
        this.first=first; this.cycle=cycle; this.lead=lead; this.hour=hour; this.minute=minute; this.hide=hide;
    }

    static Calendar parse(String s, TimeZone zone) {
        Calendar c=new GregorianCalendar(zone,Locale.ROOT);
        c.clear(); c.setLenient(false);
        c.set(Integer.parseInt(s.substring(0,4)),Integer.parseInt(s.substring(5,7))-1,Integer.parseInt(s.substring(8,10)),12,0,0);
        return c;
    }

    static String key(Calendar c) {
        return String.format(Locale.ROOT,"%04d-%02d-%02d",c.get(Calendar.YEAR),c.get(Calendar.MONTH)+1,c.get(Calendar.DAY_OF_MONTH));
    }

    static String key(long ms, TimeZone zone) {
        Calendar c=new GregorianCalendar(zone,Locale.ROOT);c.setTimeInMillis(ms);return key(c);
    }

    static final class Occurrence {
        final long at;
        final String day, periodStart;
        Occurrence(long at,String day,String periodStart) {this.at=at;this.day=day;this.periodStart=periodStart;}
    }

    Occurrence next(long now, TimeZone zone, String lastDelivered) {
        final TimeZone utc=TimeZone.getTimeZone("UTC");
        Calendar start=parse(first,utc);
        start.add(Calendar.DAY_OF_MONTH,-lead);
        final long origin=start.getTimeInMillis();
        long elapsed=(parse(key(now,zone),utc).getTimeInMillis()-origin)/86400000L;
        // Direct jump to this cycle, even after years of inactivity.
        long i=Math.max(0,Math.floorDiv(elapsed,cycle));
        for(;;i++){
            Calendar due=new GregorianCalendar(utc,Locale.ROOT);
            due.setTimeInMillis(origin+i*cycle*86400000L);
            String day=key(due);
            if(lastDelivered!=null&&!lastDelivered.isEmpty()&&day.compareTo(lastDelivered)<=0)continue;
            Calendar wall=parse(day,zone);
            wall.setLenient(true); // During a DST gap, use the next representable local time.
            wall.set(Calendar.HOUR_OF_DAY,hour);wall.set(Calendar.MINUTE,minute);
            long at=wall.getTimeInMillis();
            if(at<=now)continue;
            due.add(Calendar.DAY_OF_MONTH,lead);
            return new Occurrence(at,day,key(due));
        }
    }
}
