#!/usr/bin/env python3
"""Ink/watercolor humpback: preserve generated alpha and animate via a continuous rig.
The original cartoon whale was discarded. This renderer uses only baleia_gravura.png.
"""
from pathlib import Path
import argparse,json,math,zipfile
import cv2
import numpy as np
from PIL import Image,GifImagePlugin

ROOT=Path(__file__).resolve().parent.parent
W,H,SS,FPS,SECONDS=800,400,2,30,8
COUNT=FPS*SECONDS
TAU=math.tau
WHALE_WIDTH=430
COLORS={'deep':'#183b52','surface':'#95cad3','ink':'#163145','belly':'#e4e6df','foam':'#c6e5e8','ray':'#afdae0'}

def rgb(c):return tuple(int(c[i:i+2],16) for i in (1,3,5))

def make_background():
    y=np.linspace(0,1,H*SS)[:,None,None]
    top=np.array([149,202,211.])[None,None,:];bottom=np.array([20,58,85.])[None,None,:]
    base=np.broadcast_to(top*(1-y**.9)+bottom*y**.9,(H*SS,W*SS,3)).copy()
    rng=np.random.default_rng(38)
    wash=rng.normal(0,1,(55,110)).astype(np.float32)
    wash=cv2.resize(wash,(W*SS,H*SS),interpolation=cv2.INTER_CUBIC)
    wash=cv2.GaussianBlur(wash,(0,0),12*SS)
    grain=rng.normal(0,.35,(H*SS,W*SS)).astype(np.float32)
    base+=(wash*3+grain)[:,:,None]
    for pts,opacity in [([(98,-30),(144,-30),(340,440),(242,440)],.075), ([(195,-30),(215,-30),(431,440),(377,440)],.035), ([(535,-30),(562,-30),(500,440),(407,440)],.028)]:
        mask=np.zeros((H*SS,W*SS),np.uint8)
        cv2.fillPoly(mask,[np.array(pts,np.int32)*SS],255,cv2.LINE_AA)
        mask=cv2.GaussianBlur(mask,(0,0),8*SS)
        a=mask.astype(float)[:,:,None]/255*opacity*(1-y*.6)
        base=base*(1-a)+np.array([210,239,237])*a
    return np.clip(base,0,255).astype(np.uint8)

BACKGROUND=make_background()
ASSET=Image.open(ROOT/'source/baleia_gravura.png').convert('RGBA')
# Runtime scaling only: the generated source PNG is retained byte-for-byte.
SPRITE_W=WHALE_WIDTH*SS
SPRITE_H=round(SPRITE_W*ASSET.height/ASSET.width)
sprite=np.array(ASSET.resize((SPRITE_W,SPRITE_H),Image.Resampling.LANCZOS)).astype(np.float32)/255
sprite[:,:,:3]*=sprite[:,:,3,None]
YY,XX=np.mgrid[:SPRITE_H,:SPRITE_W].astype(np.float32)
U=XX/SPRITE_W;V=YY/SPRITE_H
PAD=26*SS
GY,GX=np.mgrid[-PAD:SPRITE_H+PAD,-PAD:SPRITE_W+PAD].astype(np.float32)


def smooth(a):
    a=np.clip(a,0,1);return a*a*(3-2*a)


def rig(t):
    phase=TAU*t/1.6
    u=GX/SPRITE_W;v=GY/SPRITE_H
    tail=smooth((.28-u)/.28)
    # Head initiates a low-amplitude wave; caudal region follows with inertia.
    wave=2.5*SS*(.25+.75*(1-np.clip(u,0,1)))*np.sin(phase-(1-u)*1.45)
    caudal=9.0*SS*tail*np.sin(phase-1.12)
    fin=smooth((v-.44)/.40)*np.exp(-((u-.51)/.24)**2)
    dx=2.4*SS*fin*np.sin(phase-.84)
    dy=wave+caudal+2.8*SS*fin*np.sin(phase-.78)
    mx=(GX-dx).astype(np.float32);my=(GY-dy).astype(np.float32)
    animal=cv2.remap(sprite,mx,my,cv2.INTER_CUBIC,borderMode=cv2.BORDER_CONSTANT,borderValue=0)
    return np.clip(animal,0,1)


def circle_alpha(canvas,xy,r,alpha,ring=False):
    if alpha<=0 or not (-r-2<xy[0]<W+r+2 and -r-2<xy[1]<H+r+2):return
    cx,cy=np.round(np.array(xy)*SS).astype(int);rr=max(1,round(r*SS))
    pad=rr+3*SS;x0=max(0,cx-pad);x1=min(W*SS,cx+pad+1);y0=max(0,cy-pad);y1=min(H*SS,cy+pad+1)
    if x1<=x0 or y1<=y0:return
    mask=np.zeros((y1-y0,x1-x0),np.uint8)
    cv2.circle(mask,(cx-x0,cy-y0),rr,255,max(1,round(.55*SS)) if ring else -1,cv2.LINE_AA)
    a=mask.astype(float)[:,:,None]/255*alpha;tile=canvas[y0:y1,x0:x1]
    tile[:]=np.clip(tile*(1-a)+np.array([211,235,233])*a,0,255).astype(np.uint8)


def place_whale(canvas,t):
    animal=rig(t)
    # A continuous subpixel translation retains the engraved texture during travel.
    x=-WHALE_WIDTH-55+(W+WHALE_WIDTH+110)*t/8
    y=146+15*math.sin(TAU*t/4)
    x0=math.floor(x*SS)-PAD;y0=math.floor(y*SS)-PAD
    fracx=x*SS-math.floor(x*SS);fracy=y*SS-math.floor(y*SS)
    if fracx or fracy:
        animal=cv2.warpAffine(animal,np.float32([[1,0,fracx],[0,1,fracy]]),(animal.shape[1],animal.shape[0]),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT)
    xx0=max(0,x0);yy0=max(0,y0);xx1=min(W*SS,x0+animal.shape[1]);yy1=min(H*SS,y0+animal.shape[0])
    if xx1<=xx0 or yy1<=yy0:return
    a=animal[yy0-y0:yy1-y0,xx0-x0:xx1-x0]
    tile=canvas[yy0:yy1,xx0:xx1].astype(np.float32)/255
    tile[:]=a[:,:,:3]+tile*(1-a[:,:,3,None])
    canvas[yy0:yy1,xx0:xx1]=np.clip(tile*255,0,255).astype(np.uint8)


def render(t):
    canvas=BACKGROUND.copy();phase=TAU*t/8
    rng=np.random.default_rng(19)
    seeds=[(rng.uniform(16,784),rng.uniform(0,128),rng.uniform(.4,.85),rng.uniform(.09,.18)) for _ in range(8)]
    for i,(x,y,r,a) in enumerate(seeds):
        for tile in range(-1,5):circle_alpha(canvas,(x+2*math.sin(phase+i),(y-16*t)%128+tile*128),r,a)
    for i,(x,y,r) in enumerate([(80,90,2.8),(226,345,3.7),(407,165,2.4),(590,375,4.0),(741,265,3.0)]):
        span=H+2*r+16;py=(y-span*t/8+r+8)%span-r-8
        circle_alpha(canvas,(x+4*math.sin(phase+i*.8),py),r,.22,True)
    place_whale(canvas,t)
    # Small underwater exhalations, kept subtle to fit the natural-history aesthetic.
    for birth in [2.0,2.35,4.9,5.2]:
        age=t-birth
        if 0<=age<1.4:
            x=-WHALE_WIDTH-55+(W+WHALE_WIDTH+110)*birth/8+WHALE_WIDTH*.72
            y=146+15*math.sin(TAU*birth/4)+SPRITE_H/SS*.18
            fade=min(1,age/.18)*min(1,(1.4-age)/.35)
            for j in range(2):
                a=max(0,age-j*.15)
                circle_alpha(canvas,(x+9*a+5*math.sin(a*2+j),y-39*a-j*5),1.7+j*.6,.34*fade,True)
    return Image.fromarray(cv2.resize(canvas,(W,H),interpolation=cv2.INTER_AREA))

def quantize_frames(frames,colors):
    fixed=[rgb(c) for c in COLORS.values()]+[(108,208,229),(13,58,102),(204,244,247)]
    sample=Image.new('RGB',(W,H*10))
    for i,frame in enumerate(np.linspace(0,len(frames)-1,10).astype(int)):sample.paste(frames[frame],(0,H*i))
    adaptive=max(32,colors-len(fixed))
    pal=sample.quantize(colors=adaptive,method=Image.Quantize.MEDIANCUT)
    entries=[tuple(pal.getpalette()[i:i+3]) for i in range(0,adaptive*3,3)]+fixed
    entries=(entries+[entries[-1]]*255)[:255]+[(0,0,0)]
    flat=[v for c in entries for v in c]
    palette=Image.new('P',(1,1));palette.putpalette(flat)
    # Screen-space ordered dither is stationary: no crawling error-diffusion in the ocean.
    bayer=np.array([[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]],float)
    noise=np.tile((bayer/16-.5)*2.4,(H//4+1,W//4+1))[:H,:W,None]
    output=[];colors_array=np.array(entries[:255],float)
    for im in frames:
        a=np.clip(np.array(im).astype(float)+noise,0,255).astype(np.uint8)
        q=np.array(Image.fromarray(a).quantize(palette=palette,dither=Image.Dither.NONE))
        bad=q==255
        if bad.any():q[bad]=np.argmin(((a[bad,None,:].astype(float)-colors_array[None,:,:])**2).sum(axis=2),axis=1)
        output.append(q)
    return output,flat


def encode(frames,colors):
    frames,pal=quantize_frames(frames,colors)
    first=Image.fromarray(frames[0]);first.putpalette(pal)
    header,_=GifImagePlugin.getheader(first,palette=bytes(pal),info={'loop':0,'optimize':False,'background':0})
    dst=ROOT/'baleia_nadando.gif'
    with dst.open('wb') as f:
        for b in header:f.write(b)
        previous=None
        for i,current in enumerate(frames):
            if previous is None:delta=current;offset=(0,0)
            else:
                changed=current!=previous;yy,xx=np.nonzero(changed)
                if len(xx):
                    x0,x1,y0,y1=xx.min(),xx.max()+1,yy.min(),yy.max()+1
                    delta=np.where(changed[y0:y1,x0:x1],current[y0:y1,x0:x1],255).astype(np.uint8);offset=(int(x0),int(y0))
                else:delta=np.full((1,1),255,np.uint8);offset=(0,0)
            frame=Image.fromarray(delta);frame.putpalette(pal)
            delay=(round((i+1)*100/FPS)-round(i*100/FPS))*10
            options={'duration':delay,'disposal':1,'include_color_table':False}
            if previous is not None:options['transparency']=255
            for b in GifImagePlugin.getdata(frame,offset=offset,**options):f.write(b)
            previous=current
        f.write(b';')
    # Confirm the GIF's delta composition reproduces every quantized full frame exactly.
    gif=Image.open(dst);palette_array=np.array(pal,dtype=np.uint8).reshape(256,3)
    assert gif.n_frames==COUNT
    delays=[]
    for i,expected in enumerate(frames):
        gif.seek(i);decoded=np.array(gif.convert('RGB'))
        assert np.array_equal(decoded,palette_array[expected]),('delta frame mismatch',i)
        delays.append(gif.info['duration'])
    assert sum(delays)==SECONDS*1000 and all(d in [30,40] for d in delays)
    assert gif.info.get('loop')==0
    return dst.stat().st_size


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--encode-only',action='store_true');parser.add_argument('--preview',action='store_true');args=parser.parse_args()
    ROOT.mkdir(exist_ok=True,parents=True)
    if args.preview:
        render(4).save(ROOT/'preview.png');print('Preview pronta.');return
    folder=ROOT/'frames';folder.mkdir(exist_ok=True);frames=[]
    for i in range(COUNT):
        if args.encode_only:im=Image.open(folder/f'{i:04}.png').convert('RGB')
        else:
            im=render(i/FPS);im.save(folder/f'{i:04}.png')
        frames.append(im)
        if i%60==0:print(f'Frame {i}/{COUNT}',flush=True)
    frames[120].save(ROOT/'preview.png')
    for colors in [255,224,192,160,128]:
        size=encode(frames,colors);print(f'GIF: {size/1e6:.2f} MB; {colors} cores.',flush=True)
        if size<=4_000_000:break
    assert size<=4_000_000,'Ajuste a paleta antes de entregar.'
    assert np.array_equal(np.array(render(0)),np.array(render(8))),'O cenário não fecha o loop.'
    (ROOT/'verificacao.json').write_text(json.dumps({'arquivo':'baleia_nadando.gif','estilo':'gravura/aquarela naturalista; substitui integralmente o desenho infantil','resolucao':[W,H],'frames':COUNT,'duracao_ms':8000,'fps_medio':30,'delays_ms':[30,40],'loop':0,'cores':colors,'bytes':size,'delta_frames_verified':True,'loop_scene_verified':True,'supersampling':SS,'asset':'source/baleia_gravura.png','asset_generated_with':'built-in imagegen'},indent=2,ensure_ascii=False))
    with zipfile.ZipFile(ROOT/'frames_png.zip','w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
        for p in sorted(folder.glob('*.png')):z.write(p,'frames/'+p.name)
    print('Concluído.',flush=True)

if __name__=='__main__':main()
