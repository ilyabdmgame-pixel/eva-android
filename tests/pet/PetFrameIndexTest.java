package ru.eva.envtest;

import java.io.DataInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

public final class PetFrameIndexTest {
    private static void check(boolean yes,String message){
        if(!yes)throw new AssertionError(message);
    }

    public static void main(String[] args) throws IOException {
        String[] body=PetFrameIndex.body();
        check(body.length==PetMotion.POSE_COUNT,"Pose bank length changed");
        String contact=body[PetAir.CONTACT];
        check("spring_05".equals(contact),"The air rig must slice its exact native source");
        check(body[PetMotion.ROPE_EDGE].equals(body[PetMotion.MANTLE_LAST]),"Rope jump at the edge");
        check(body[PetMotion.ROPE_RECOVER+PetMotion.ROPE_KEYS-1].equals(body[PetMotion.SPRING]),"Missing rope landing");
        Set<String> used=new HashSet<>(Arrays.asList(body));
        check(!used.contains(null),"Uninitialised pose key");
        for(int i=0;i<=PetLadderMotion.LAST_KEY;i++)used.add(PetFrameIndex.rear(i));

        Path assets=Path.of("app/src/main/assets/eva-pet");
        Map<String,String[]> table=new HashMap<>();
        for(String row:Files.readAllLines(assets.resolve("frames.tsv"))){
            String[] fields=row.split("\t");
            check(table.put(fields[0],fields)==null,"Duplicate frame "+fields[0]);
        }
        int[] heights={126,252,315,378,410,540,612};
        long[] bytes=new long[heights.length];
        for(String name:used){
            String[] row=table.get(name);
            check(row!=null,"Missing frame "+name);
            int width=Integer.parseInt(row[3]),height=Integer.parseInt(row[4]);
            try(DataInputStream png=new DataInputStream(Files.newInputStream(assets.resolve(name+".png")))){
                check(png.readLong()==0x89504e470d0a1a0aL&&png.readInt()==13&&png.readInt()==0x49484452,
                    "Missing PNG header "+name);
                check(png.readInt()==width&&png.readInt()==height,"Incorrect registered size "+name);
            }
            for(int i=0;i<heights.length;i++){
                int target=name.equals(contact)?PetFrameIndex.HEIGHT:PetFrameIndex.targetHeight(heights[i]);
                int w=PetFrameIndex.scaled(width,target),h=PetFrameIndex.scaled(height,target);
                check(w>0&&h>0&&w<=width&&h<=height,"Unsafe decode size "+name);
                if(target==PetFrameIndex.HEIGHT)check(w==width&&h==height,"Native geometry changed");
                bytes[i]+=4L*w*h;
            }
        }
        check(bytes[3]<bytes[5]*.50&&bytes[5]==bytes[6],"No density savings or needless upscaling");
        System.out.printf(Locale.ROOT,"Pet body atlas: %d unique frames, %.2f MiB native, %.2f at 378px, %.2f at 410px (ARGB estimates)%n",
            used.size(),bytes[5]/1048576d,bytes[3]/1048576d,bytes[4]/1048576d);
    }
}
