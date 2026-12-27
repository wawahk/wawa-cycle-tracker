package com.wawa.cyclebuddy.recovery;

import java.util.Calendar;
import java.util.TimeZone;

public final class PeriodRuleTest {
    static TimeZone hk=TimeZone.getTimeZone("Asia/Hong_Kong"), ny=TimeZone.getTimeZone("America/New_York");
    static void that(boolean good,String msg){if(!good)throw new AssertionError(msg);}
    static void eq(String actual,String expected){that(actual.equals(expected),actual+" expected "+expected);}
    static long at(String day,TimeZone zone,int hour){
        Calendar c=PeriodRule.parse(day,zone);c.set(Calendar.HOUR_OF_DAY,hour);return c.getTimeInMillis();
    }
    public static void main(String[] args){
        PeriodRule r=new PeriodRule("2026-12-22",28,1,9,0,false);
        long now=at("2026-12-05",hk,10);
        String last="";
        String[] initial={"2026-12-21","2027-01-18","2027-02-15","2027-03-15"};
        for(int i=0;i<300;i++){
            PeriodRule.Occurrence next=r.next(now,hk,last);
            if(i<initial.length)eq(next.day,initial[i]);
            that(next.at>now,"no stale or duplicate date");
            if(i>0)that(next.at==now-60_000L+28*86_400_000L,"wrong recurrence interval");
            Calendar check=PeriodRule.parse(next.day,hk);
            check.add(Calendar.DAY_OF_MONTH,1);
            eq(PeriodRule.key(check),next.periodStart);
            last=next.day;now=next.at+60_000L;
        }
        that(last.compareTo("2048-01-01")>0,"must continue beyond 24 cycles");
        PeriodRule.Occurrence yearsLater=r.next(at("2060-01-01",hk,9),hk,last);
        that(yearsLater.day.compareTo("2060-01-01")>=0,"skip missed dates after long shutdown");
        eq(r.next(at("2026-12-21",hk,10),hk,"").day,"2027-01-18");
        eq(r.next(at("2026-12-21",hk,7),hk,"2026-12-21").day,"2027-01-18");
        PeriodRule changed=new PeriodRule("2027-01-19",28,2,10,15,true);
        PeriodRule.Occurrence two=changed.next(at("2026-12-25",hk,0),hk,"");
        eq(two.day,"2027-01-17");that(two.at==at(two.day,hk,10)+15*60_000L,"respect changed time");
        PeriodRule summer=new PeriodRule("2027-03-08",28,1,9,0,false);
        PeriodRule.Occurrence before=summer.next(at("2027-03-01",ny,9),ny,"");
        PeriodRule.Occurrence after=summer.next(before.at+1000,ny,before.day);
        eq(before.day,"2027-03-07");eq(after.day,"2027-04-04");
        that(after.at-before.at==28*86400000L-3600000L,"local hour is stable through DST");
        PeriodRule dstGap=new PeriodRule("2027-03-15",28,1,2,30,false);
        PeriodRule.Occurrence gap=dstGap.next(at("2027-03-01",ny,9),ny,"");
        eq(gap.day,"2027-03-14");that(gap.at==at(gap.day,ny,3)+30*60_000L,"handle nonexistent wall-clock time");
        System.out.println("PASS 300 chained occurrences, late/reboot recovery, lead and time changes, DST.");
    }
}
