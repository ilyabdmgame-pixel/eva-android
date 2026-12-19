package ru.eva.envtest;

public final class PhoneRequestTest {
    private static void check(boolean value,String what){
        if(!value)throw new AssertionError(what);
    }
    private static PhoneRequest make(String deadline){
        return new PhoneRequest("synthetic-id","call","[]",deadline,1000000,1500);
    }
    public static void main(String[] args){
        PhoneRequest legacy=make(null);
        check(legacy.remaining(1500)==60000,"Legacy local timeout");
        check(legacy.remaining(61499)==1,"Last valid millisecond");
        check(legacy.remaining(61500)==0&&legacy.remaining(120000)==0,"Permission outlived request");
        check(legacy.remaining(1499)==0,"Backwards monotonic clock");
        PhoneRequest delayed=make("1001250");
        check(delayed.remaining(1500)==1250&&delayed.remaining(2749)==1,"Delivery delay was ignored");
        check(delayed.remaining(2750)==0,"Stale result executed");
        check(make("999999").remaining(1500)==0&&make("").remaining(1500)==0,"Expired or malformed deadline");
        check(make(Long.toString(Long.MAX_VALUE)).remaining(1500)==60000,"Deadline extended local bound");
        System.out.println("Native permission requests expire on schedule, including delayed and legacy deliveries.");
    }
}
