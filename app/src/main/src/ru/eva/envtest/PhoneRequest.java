package ru.eva.envtest;

/** Lifetime of one /phone/execute request, including time spent waiting for Android permission. */
final class PhoneRequest {
    static final long TIMEOUT_MS=60000;
    static final String EXPIRED="Запрос устарел. Повтори команду в чате";
    final String id,action,args;
    private final long received,allowance;

    PhoneRequest(String id,String action,String args,String expiresAt,long wallTime,long elapsedTime){
        this.id=id;this.action=action;this.args=args;
        received=elapsedTime;
        allowance=allowance(expiresAt,wallTime);
    }

    private static long allowance(String expiresAt,long now){
        // Previous Web UIs sent no absolute deadline. Both paths use the same local upper bound.
        if(expiresAt==null)return TIMEOUT_MS;
        try{
            long deadline=Long.parseLong(expiresAt);
            return deadline<=now?0:Math.min(TIMEOUT_MS,deadline-now);
        }catch(NumberFormatException invalid){return 0;}
    }

    long remaining(long elapsedTime){
        if(elapsedTime<received)return 0;
        return Math.max(0,allowance-(elapsedTime-received));
    }
}
