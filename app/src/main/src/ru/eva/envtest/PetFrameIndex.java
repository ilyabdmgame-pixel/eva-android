package ru.eva.envtest;

/** Stable pose names and sampling sizes, independent of the Android bitmap decoder. */
final class PetFrameIndex {
    static final int HEIGHT=540;
    private PetFrameIndex(){}

    private static final String[] FRAMES={
        "idle","wave","curious","sit","walk_0","walk_1","walk_2","walk_3","climb","peek","land","smile","point","lean","stretch","doze","climb_a","climb_b","grab","fall",
        "pocket","book_take","book_read","book_page","book_close","book_store",
        "cup_hold","cup_raise","cup_sip","cup_lower","wink","yawn",
        "walk_4","walk_5","walk_6","walk_7",
        "crawl_down","crawl_a","crawl_b","crawl_up","ladder_hold","ladder_a","ladder_b","ladder_high",
        "mantle_hang","mantle_pull","mantle_knee","mantle_stand",
        "mantle_00","mantle_01","mantle_02","mantle_03","mantle_04","mantle_05",
        "mantle_06","mantle_07","mantle_08","mantle_09","mantle_10","mantle_11",
        "walk_8","walk_9","walk_10","walk_11"
    };
    private static final String[] GENERATED_BANKS={"spring","reach_book","reach_tea","seat_swing",
        "rope_grip","crawl_step","lean","rise","gait","crawl_fold","gait_mid"};

    static String[] body(){
        String[] names=new String[PetMotion.POSE_COUNT];
        int i=0;
        for(String frame:FRAMES)names[i++]=frame;
        for(String bank:GENERATED_BANKS){
            int count=bank.equals("rope_grip")?PetMotion.ROPE_GRIPS:PetMotion.GENERATED_FRAMES;
            bank(names,i,bank,0,count);
            i+=count;
        }
        bank(names,PetMotion.WALK_PIVOT,"walk_pivot",0,PetMotion.WALK_PIVOTS);
        bank(names,PetMotion.MANTLE_BETWEEN,"mantle_mid",0,PetMotion.MANTLE_INBETWEENS);
        names[PetMotion.ROPE_EDGE]=names[PetMotion.MANTLE_LAST];
        bank(names,PetMotion.ROPE_EDGE,"rope_edge",1,PetMotion.ROPE_EDGE_KEYS);
        int last=PetMotion.ROPE_KEYS-1;
        names[PetMotion.ROPE_MOUNT]=names[PetMotion.ROPE_EDGE+PetMotion.ROPE_EDGE_KEYS-1];
        bank(names,PetMotion.ROPE_MOUNT,"rope_mount",1,last);
        names[PetMotion.ROPE_MOUNT+last]=names[PetMotion.ROPE_GRIP];
        names[PetMotion.ROPE_RELEASE]=names[PetMotion.ROPE_GRIP];
        bank(names,PetMotion.ROPE_RELEASE,"rope_release",1,PetMotion.ROPE_KEYS);
        names[PetMotion.ROPE_BRAKE]=names[PetMotion.ROPE_GRIP];
        bank(names,PetMotion.ROPE_BRAKE,"rope_brake",1,last);
        names[PetMotion.ROPE_BRAKE+last]=names[PetMotion.ROPE_GRIP];
        names[PetMotion.ROPE_RECOVER]=names[PetMotion.ROPE_RELEASE+last];
        bank(names,PetMotion.ROPE_RECOVER,"rope_recover",1,last);
        names[PetMotion.ROPE_RECOVER+last]=names[PetMotion.SPRING];
        return names;
    }

    static String rear(int key){return "rear_"+(key<10?"0":"")+key;}

    private static void bank(String[] names,int base,String bank,int first,int end){
        for(int k=first;k<end;k++)names[base+k]=bank+(k<10?"_0":"_")+k;
    }

    static int targetHeight(int displayHeight){
        return Math.max(1,Math.min(HEIGHT,displayHeight));
    }

    static int scaled(int pixels,int targetHeight){
        return Math.max(1,(int)(pixels*(targetHeight/(float)HEIGHT)+.5f));
    }
}
