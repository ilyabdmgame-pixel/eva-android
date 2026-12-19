package ru.eva.envtest;

/** Coordinates are in the puppet's 402 x 540 drawing space. One sampler per renderer. */
final class PetParticles {
    static final int BUBBLE_COUNT=4;
    static final float LOOP_X=29, LOOP_Y=-3;
    static final int TAKEOFF=3234;
    private static final float BUBBLE_X,BUBBLE_Y,TAKEOFF_X,TAKEOFF_Y;
    static {
        PetPlay.Pose p=new PetPlay.Pose();
        PetPlay.sample(p,PetPlay.Act.BUBBLES,1100);
        BUBBLE_X=p.handX()+LOOP_X;
        BUBBLE_Y=p.handY()+LOOP_Y;
        PetPlay.sample(p,PetPlay.Act.FIREFLY,TAKEOFF);
        TAKEOFF_X=p.handX();
        TAKEOFF_Y=p.handY()-14;
    }
    float x,y,radius,pop,wing,glow;

    // The wrist stays at the lip from 1040 to 2490 ms. After release the bubbles
    // keep their own origin rather than following the lowering hand.
    boolean bubble(long time,int index){
        float age=time-(1100+index*360);
        float burst=1530+index*85;
        if(age<0||age>=burst+230)return false;
        float f=Math.min(1,age/burst);
        float side=index%2==0?1:-1;
        float size=index==0?16:index==1?10:index==2?19:12;
        pop=PetMotion.ease((age-burst)/230);
        radius=size*PetMotion.ease(age/270)*(1+.4f*pop);
        x=BUBBLE_X+(107-index*12)*f+side*7*PetPlay.sin(f*2);
        y=BUBBLE_Y-(index%2==0?23:9)*f*f+side*8*PetPlay.sin(f*2);
        return true;
    }

    // Arc in from the edge, come to rest on the palm, then dart up as the arm rises.
    void firefly(long time,float handX,float handY){
        float arrival=PetMotion.ease((time-220)/1490f);
        float departure=PetMotion.ease((time-TAKEOFF)/1160f);
        float flying=1-arrival+departure;
        if(time<TAKEOFF){
            float perchY=handY-14;
            x=handX+(1-arrival)*(338-handX+21*PetPlay.sin(time/460f));
            y=perchY+(1-arrival)*(117-perchY+12*PetPlay.sin(time/350f));
        }else{
            // Once airborne, leave the wrist free to lower without dragging the light.
            x=TAKEOFF_X+departure*(357-TAKEOFF_X)+13*PetPlay.sin(departure*2);
            y=TAKEOFF_Y+departure*(110-TAKEOFF_Y)-12*PetPlay.sin(departure);
        }
        wing=(.78f+.22f*PetPlay.sin(time/90f))*(.67f+.33f*flying);
        glow=.72f+.28f*PetPlay.sin((time-240)/470f);
    }
}
