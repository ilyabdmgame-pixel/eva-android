"""Bake the launcher's pixel actor. Pillow is only needed when drawing new poses."""
import json
import math
from pathlib import Path
from PIL import Image, ImageDraw

HOME = Path(__file__).resolve().parents[1] / 'app/src/main/assets/home'
CELL = (56, 48)
COUNT = 8
INK, HAIR, AUBURN, COPPER = '#28222d', '#452739', '#773b40', '#a85b4b'
SKIN, LIGHT, AMBER = '#d99a76', '#f4c69b', '#eab95f'
COAT, SEAM, SHIRT, JEANS, SHOE = '#303342', '#505763', '#b9b6aa', '#3b4658', '#cdc5ad'
PAPER, SAGE, WOOD, RED = '#ecdbb8', '#87a79a', '#a77750', '#a95349'
# Per-action hand choreography. Each pose has a lean, lowering of the shoulders,
# then (x,y) for each hand relative to the hips at standing height.
ACTIONS = {
 'idle': ('',[(0,0,-6,0,6,0),(0,0,-6,-1,6,-1),(0,0,-6,0,6,0),(0,0,-6,0,6,0)]),
 'stretch': ('',[(0,0,-5,-2,5,-2),(-1,0,-9,-10,5,-14),(0,-1,-5,-20,5,-20),(1,0,-6,-12,9,-11)]),
 'air': ('latch',[(0,0,-3,-4,6,-8),(1,0,1,-7,11,-12),(2,-1,2,-9,12,-16),(0,1,-3,-3,6,-8)]),
 'makeBed': ('sheet',[(1,0,2,-2,9,-3),(3,4,4,3,14,2),(2,2,2,-5,13,-7),(3,4,6,3,13,4)]),
 'cook': ('spoon',[(0,0,2,-4,9,-6),(1,1,1,-4,13,-5),(2,1,3,-4,11,-2),(0,0,2,-4,8,-3)]),
 'chop': ('knife',[(2,1,6,-1,12,-7),(2,3,6,1,12,1),(1,2,5,0,11,-6),(2,4,5,1,13,2)]),
 'kettle': ('kettle',[(1,3,2,0,10,1),(1,0,3,-5,9,-6),(2,0,5,-5,13,-5),(0,2,3,-1,10,1)]),
 'tea': ('mug',[(0,0,0,-4,6,-3),(0,0,1,-7,5,-9),(-1,0,0,-9,3,-13),(0,0,1,-5,5,-6)]),
 'wash': ('dish',[(2,2,4,0,10,-3),(3,3,5,1,13,0),(1,2,4,0,8,-4),(2,1,3,-2,9,-6)]),
 'fridge': ('handle',[(0,0,0,-5,8,-7),(2,1,3,-5,13,-7),(2,4,4,3,11,3),(0,0,-2,-2,6,-5)]),
 'sweep': ('broom',[(-2,1,-3,-6,2,-10),(0,2,2,-5,6,-9),(3,3,7,-4,10,-8),(1,2,3,-5,7,-10)]),
 'mop': ('mop',[(0,2,-1,-5,4,-10),(3,4,4,-3,10,-8),(1,3,2,-5,7,-8),(-2,1,-4,-7,2,-11)]),
 'wipeDesk': ('cloth',[(2,2,0,-2,6,1),(4,4,3,0,15,2),(2,3,1,0,11,3),(1,2,0,-1,5,2)]),
 'dust': ('duster',[(0,0,-3,-2,7,-6),(2,-1,0,-5,12,-13),(1,0,0,-4,8,-10),(2,0,2,-3,13,-8)]),
 'fluff': ('pillow',[(2,3,2,1,11,0),(1,0,0,-7,9,-8),(0,1,3,-5,8,-5),(2,3,2,-1,10,-2)]),
 'fold': ('plaid',[(2,3,-1,0,13,0),(2,2,3,-4,11,-5),(2,3,5,-2,8,-2),(1,4,3,2,9,2)]),
 'water': ('can',[(0,1,-1,-2,7,-2),(1,0,1,-5,9,-7),(2,1,3,-4,12,-6),(1,2,1,-2,8,-2)]),
 'write': ('pen',[(2,2,3,-1,7,-3),(3,3,3,0,11,-2),(2,3,3,0,8,-1),(3,2,3,-1,12,-3)]),
 'sketch': ('pencil',[(1,0,2,-5,7,-7),(1,1,2,-4,10,-6),(2,1,3,-4,9,-3),(0,0,2,-6,6,-8)]),
 'read': ('book',[(0,3,-4,-5,6,-4),(-1,3,-4,-6,5,-5),(0,3,-1,-7,5,-6),(0,3,-4,-5,6,-4)]),
 'vinyl': ('vinyl',[(1,2,2,-1,9,0),(0,0,0,-5,7,-6),(1,-1,2,-7,9,-8),(2,2,4,0,12,1)]),
 'tv': ('remote',[(0,4,-4,1,5,-1),(0,3,-4,1,8,-5),(1,3,-4,1,10,-5),(0,4,-4,1,5,-2)]),
 'rest': ('',[(0,4,-5,0,6,0),(-1,5,-5,1,4,-3),(-2,4,-4,0,1,-10),(-1,4,-4,0,3,-6)]),
 'nap': ('nap',[(0,3,-2,-4,2,-6),(-1,3,-2,-4,2,-6),(-1,3,-1,-5,2,-7),(0,3,-2,-4,2,-6)]),
 'sleep': ('sleep',[(0,4,-1,-4,3,-6),(0,4,-1,-4,2,-6),(-1,4,-2,-4,2,-7),(0,4,-2,-4,3,-6)]),
 'computer': ('keyboard',[(1,3,1,-3,9,-3),(1,4,2,-2,10,-4),(2,3,1,-4,8,-2),(1,4,3,-2,11,-2)]),
 'greet': ('',[(0,0,-5,-1,5,-5),(0,-1,-5,-1,9,-14),(0,0,-5,-1,6,-17),(0,0,-5,-1,9,-14)]),
 'reach': ('',[(0,0,-5,-1,6,-2),(1,0,0,-3,10,-7),(2,1,2,-3,13,-6),(0,1,-3,-1,8,-4)]),
 'stoop': ('',[(0,0,-4,-1,5,-1),(2,3,1,2,8,2),(4,6,5,6,12,6),(2,3,1,3,8,3)]),
 'carry': ('box',[(0,0,-4,-4,6,-4),(0,-1,-4,-5,6,-5),(1,0,-3,-4,7,-4),(0,-1,-4,-5,6,-5)]),
 'throw': ('ball',[(0,1,-4,-1,6,-6),(-2,1,1,-3,-1,-14),(4,0,-1,-4,15,-9),(2,2,-4,1,10,-3)]),
 'plane': ('plane',[(0,0,-4,-1,5,-7),(-1,0,-1,-4,0,-13),(3,-1,0,-5,13,-12),(2,1,-3,-1,10,-5)]),
 'sitDown': ('',[(0,0,-5,0,5,0),(1,1,-3,-2,7,-2),(1,3,-2,-3,7,-3),(0,5,-4,0,6,0)]),
 'standUp': ('',[(0,5,-4,1,6,1),(2,4,-3,3,7,3),(2,2,-2,0,7,0),(0,0,-5,0,5,0)]),
}
DIRECTIONS = ['walkFront','walkRight','walkBack','walkFrontSide','walkBackSide']
FRONT = [
 '    ######    ','  ##aaaaaa##  ',' #aabbbbbaaa# ','#aabbccbbbaaa#',
 '#abbccbbaabba#','#abbbabbbaabaa','#abbaabbSKSSaa','#abSSabSkShSaa',
 '#aaSkSSAAShSaa','#aaSASSSSSSSa#','#aaSSSSSLSSa# ','#abbaaSSSSa## ',
 ' #aabaaSSaab# ',' #aab#  #aab# ',' #ab#    #ab# ']
SIDE = [
 '    ######    ','  ##aaaaaa##  ',' #aabbbbaaaa# ','#aabbccbbbaaa#',
 '#abbccbbbaaab#','#abbbaaabbbaaa','#aabbbaabSSSSa','#aabbaabSSkSha',
 '#aaabaSSSSASh#','#aabbaSSSSSSS ','#aaabbSSSSLSS ','#aaabbaaSSSa# ',
 ' #aabaaaSSa#  ',' #aaaba#  a#  ',' #aabb#       ']
BACK = [
 '    ######    ','  ##aaaaaa##  ',' #aabbbbbaaa# ','#aabbccbbbaaa#',
 '#abccbbbabbaa#','#abbbbaabbaaa#','#abbbcabbaaab#','#abbbcabbaabb#',
 '#aabbaabbaaab#','#aabbaaababaa#','#aaabaababbaa#','#aaabbaabbba# ',
 ' #aabbaaabba# ',' #aabbaaaaba# ',' #aabaa#aaab# ']
KEY={'#':INK,'a':HAIR,'b':AUBURN,'c':COPPER,'S':SKIN,'L':LIGHT,'k':INK,'K':INK,'h':LIGHT,'A':AMBER}
def draw_prop(d,prop,x,y,stage):
    def line(points,col,w=1): d.line([(x+a,y+b) for a,b in points],fill=col,width=w)
    def rect(box,c,edge=INK):d.rectangle((x+box[0],y+box[1],x+box[2],y+box[3]),fill=c,outline=edge)
    if prop in ('broom','mop'):
        dx=round(4*math.sin(stage*math.pi/4))
        line([(-3,-8),(7+dx,18)],INK,3);line([(-3,-8),(7+dx,17)],WOOD)
        if prop=='broom':
            d.polygon([(x+5+dx,y+13),(x+9+dx,y+12),(x+14+dx,y+18),(x+6+dx,y+20)],fill='#c39a59',outline=INK)
            line([(8+dx,14),(11+dx,18)],'#98703f')
        else:
            for a in range(-4,6,2):line([(6+dx,14),(7+dx+a,19),(8+dx+a,19)],SAGE,2)
    elif prop in ('book','pencil','pen','keyboard','plane'):
        if prop=='keyboard':
            rect((-9,2,4,4),'#454b50');line([(-7,3),(2,3)],'#8d9695')
        elif prop=='plane':
            d.polygon([(x-2,y),(x+9,y-4),(x+2,y+2)],fill=PAPER,outline=INK)
        elif prop=='book':
            d.polygon([(x-10,y-4),(x-5,y-3),(x-1,y-5),(x+1,y),(x-4,y+3),(x-10,y+1)],fill=PAPER,outline=INK);line([(-5,-2),(-4,2)],WOOD)
        else:
            rect((-5,0,4,3),PAPER);line([(1,0),(4,-4)],'#d39a55' if prop=='pencil' else '#626f76',2)
    elif prop in ('sheet','pillow','plaid','cloth'):
        w={'sheet':12,'pillow':9,'plaid':10,'cloth':5}[prop]; col=PAPER if prop in ('sheet','pillow') else RED if prop=='plaid' else SAGE
        d.polygon([(x-w,y-3),(x,y-3+(stage%3)),(x+2,y+2),(x-w+2,y+4)],fill=col,outline=INK)
        line([(-w+2,1),(-3,1)],'#9a776d')
    elif prop in ('mug','kettle','can','dish'):
        if prop=='dish':
            d.ellipse((x-5,y-3,x+4,y+2),fill='#b5d3cf',outline=INK);line([(-2,-1),(1,-1)],PAPER)
        else:
            rect((-4,-3,2,2),PAPER if prop=='mug' else SAGE)
            line([(2,-2),(4,-2),(4,0),(2,1)],WOOD)
            if prop in ('kettle','can'):line([(-4,-1),(-8,-4),(-9,-4)],SAGE,2)
            if prop=='can' and 2<=stage<=5:line([(-10,-2),(-11,1)],'#a5c9d4');line([(-13,3),(-14,4)],'#a5c9d4')
    elif prop=='spoon':line([(0,-1),(4,5)],WOOD,2);d.ellipse((x+2,y+4,x+5,y+7),fill=SAGE)
    elif prop=='knife':line([(0,0),(3,-1)],WOOD,2);d.polygon([(x+2,y-2),(x+9,y-2),(x+4,y+1)],fill='#c1cece')
    elif prop=='duster':line([(0,0),(7,-5)],WOOD,2);d.ellipse((x+4,y-8,x+11,y-4),fill=SAGE,outline=INK)
    elif prop=='vinyl':d.ellipse((x-6,y-6,x+2,y+2),fill=INK,outline='#626579');rect((-3,-3,-2,-2),RED,RED)
    elif prop=='remote':rect((-1,-4,2,1),'#4a505a');line([(0,-3),(1,-3)],RED)
    elif prop=='box':rect((-9,-5,2,2),WOOD);line([(-4,-4),(-4,1)],PAPER)
    elif prop=='ball' and stage<5:d.ellipse((x-2,y-3,x+2,y+1),fill=RED,outline=INK)
    elif prop in ('handle','latch') and 2<=stage<=4:line([(1,-1),(3,-1)],'#c4cbd0')

def frame(name,k):
    im=Image.new('RGBA',CELL);d=ImageDraw.Draw(im)
    walking=name in DIRECTIONS;w=2*math.pi*k/COUNT
    prop,keys=ACTIONS.get(name,ACTIONS['idle'])
    idx=k//2; frac=(k%2)/2
    next_i=min(idx+1,3) if name in ('sitDown','standUp') else (idx+1)%4
    lean,down,lx,ly,rx,ry=(round(a+(b-a)*frac) for a,b in zip(keys[idx],keys[next_i]))
    seated=name in ('read','rest','tv','computer')
    rear=name in ('walkBack','walkBackSide'); side=walking and name!='walkFront' or name in ('cook','chop','water','fridge','sweep','mop','wipeDesk','dust','write','sketch','computer','air')
    stride=round(3*math.sin(w)) if walking else 0
    bx=25+lean; hip=29+down-(1 if walking and k%4==1 else 0)
    sway=(1 if k in (3,4,5) else 0) if walking else 0
    if walking:lx=-5-stride;rx=5+stride;ly=-1-abs(stride)//2;ry=-2+abs(stride)//2
    def limb(points,outer,inner,width):
        d.line(points,fill=outer,width=width+2);d.line(points,fill=inner,width=width)
    for sign,offset in [(-1,stride),(1,-stride)]:
        dx=offset if side else round(offset*.4)
        foot_y=39-(max(0,offset) if walking else 0)
        knee=(25+sign*3+dx,hip+5)
        ankle=(25+sign*3+dx,foot_y)
        if seated or name in ('sitDown','standUp') and down>=3:knee=(bx+sign*4+3,hip+1);ankle=(bx+sign*4+4,40)
        limb([(bx+sign*2,hip),knee,ankle],INK,JEANS,3)
        d.rectangle((ankle[0]-2,ankle[1],ankle[0]+3,ankle[1]+2),fill=INK)
        d.line((ankle[0],ankle[1]+1,ankle[0]+3,ankle[1]+1),fill=SHOE)
    hx=bx+round(lean*.65);hy=hip-22
    # Long locks fall behind the shoulder, ahead of the back leg.
    d.polygon([(hx-6,hy+7),(hx+5,hy+6),(hx+8+sway,hy+18),(hx+6+sway,hy+23),(hx+4,hy+20),(hx-5,hy+20),(hx-9+sway,hy+23),(hx-8,hy+13)],fill=HAIR,outline=INK)
    d.line([(hx-5,hy+9),(hx-6,hy+16),(hx-7+sway,hy+20)],fill=AUBURN,width=2)
    d.polygon([(bx-4,hip-10),(bx+3,hip-10),(bx+5,hip-6),(bx+4,hip+1),(bx-5,hip+1),(bx-6,hip-4)],fill=COAT,outline=INK)
    if not rear:d.polygon([(bx-2,hip-9),(bx+2,hip-9),(bx+1,hip-5),(bx-1,hip-3)],fill=SHIRT)
    d.line((bx-3,hip,bx+3,hip),fill=SEAM)
    # Shoulders, elbows and wrists keep distinct silhouettes at low resolution.
    for sign,dx,dy in [(-1,lx,ly),(1,rx,ry)]:
        hand=(25+dx,29+dy)
        arm=[(bx+sign*4,hip-8),((bx+sign*5+hand[0])//2+sign,(hip-7+hand[1])//2+1),hand]
        limb(arm,INK,SEAM if sign<0 else COAT,2)
        d.rectangle((hand[0]-1,hand[1]-1,hand[0]+1,hand[1]+1),fill=SKIN)
    pattern=BACK if rear else SIDE if side else FRONT
    for j,row in enumerate(pattern):
        for i,c in enumerate(row):
            if c!=' ':
                col=KEY[c]
                if name in ('rest','nap','sleep') or name=='idle' and k==6:
                    if c in ('k','A'):col=AUBURN if c=='k' else SKIN
                d.point((hx-7+i,hy+j),fill=col)
    draw_prop(d,prop,25+rx,29+ry,k)
    if name in ('sleep','nap'):
        box=im.getbbox(); figure=im.crop(box).rotate(90,expand=True)
        im=Image.new('RGBA',CELL);im.alpha_composite(figure,(8,40-figure.height+(k//4)))
        d=ImageDraw.Draw(im)
        if name=='sleep':d.polygon([(13,33),(28,33),(31,39),(10,40)],fill=RED,outline=INK);d.line((15,35,27,35),fill='#d39573')
        else:d.line((10,41,33,41),fill='#b29e8e')
        if k>=3:d.line((38+(k//6),23-k//3,40+(k//6),23-k//3),fill='#c8c0ae')
    return im

def sleeping_frame(index):
    im=Image.new('RGBA',(22,48))
    d=ImageDraw.Draw(im)
    lift=int(index in (2,3,4))
    # Hair spreads across the pillow, the face stays above the turned-down quilt.
    d.ellipse((2,0,19,15),fill=INK)
    d.ellipse((3,1,18,14),fill=HAIR)
    d.line([(4,8),(5,3),(9,2),(13,2)],fill=AUBURN,width=2)
    d.ellipse((7,4,16,13),fill=SKIN)
    d.polygon([(5,4),(12,2),(16,4),(13,6),(10,5),(8,9),(5,10)],fill=AUBURN)
    for x in (9,14): d.line((x,8,x+1,8),fill=INK)
    d.point((12,11),fill=COPPER)
    d.polygon([(6,13),(15,13),(19,16),(18,24),(4,24),(3,17)],fill=COAT,outline=INK)
    d.polygon([(2,17-lift),(8,16-lift),(18,17-lift),(20,38),(17,45),(4,45),(1,38)],fill='#884c47',outline='#453039')
    d.line([(2,18-lift),(9,17-lift),(18,18-lift)],fill='#e4bc88',width=2)
    for y in (22,30,38):
        for x in (6,14):
            d.line([(x-2,y),(x,y-2),(x+2,y),(x,y+2),(x-2,y)],fill='#ba825c')
    d.line([(3,20),(4,35),(5,42)],fill='#633d40')
    d.rectangle((15,15-lift,17,17-lift),fill=SKIN)
    return im

def main():
    names=[*ACTIONS,*DIRECTIONS]
    definitions=json.loads((HOME/'room-activities.json').read_text())
    assert definitions.keys() <= set(names)
    atlas=Image.new('RGBA',(CELL[0]*COUNT,CELL[1]*len(names)))
    for row,name in enumerate(names):
        for k in range(COUNT):atlas.paste(frame(name,k),(k*CELL[0],row*CELL[1]))
    atlas.save(HOME/'art/desktop-eva.png',optimize=True)
    bed=Image.new('RGBA',(22*COUNT,48))
    for k in range(COUNT): bed.paste(sleeping_frame(k),(22*k,0))
    bed.save(HOME/'art/desktop-sleep.png',optimize=True)
    (HOME/'desktop-clips.mjs').write_text('// Generated by tools/bake_desktop_poses.py\nexport const clips='+json.dumps(names,separators=(',',':'))+';\n')

if __name__=='__main__':main()
