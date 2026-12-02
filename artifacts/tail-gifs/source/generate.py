#!/usr/bin/env python3
"""TAIL: vector geometry -> supersampled RGBA PNG frames -> optimized GIFs.
No bitmap morphing. Nodes and connections are animated separately.
"""
from pathlib import Path
import argparse, colorsys, heapq, json, math, zipfile
import cv2
import numpy as np
from PIL import GifImagePlugin, Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
G = json.loads((HERE / 'logo-geometry.json').read_text())
NODES = np.array([[n['x'], n['y']] for n in G['nodes']], dtype=float)
EDGES = G['edges']
SS = 3
SIZE = 512
FPS = 30
SPECS = [
 ('logo_01_construcao', 'Construção e Desconstrução', 6.0),
 ('logo_02_coracao', 'Coração Pulsante', 1.2),
 ('logo_03_rgb', 'RGB Cíclico', 4.0),
 ('logo_04_pulso', 'Pulso de Energia', 4.0),
 ('logo_05_asas', 'Bater de Asas', 3.2),
]

def smooth(x):
    x=np.clip(x,0,1)
    return x*x*(3-2*x)

# Travel measured through the network, not by arbitrary node numbering.
adj=[[] for _ in NODES]
for a,b in EDGES:
    d=float(np.linalg.norm(NODES[a]-NODES[b]));adj[a].append((b,d));adj[b].append((a,d))
DIST=np.full(len(NODES),np.inf);DIST[0]=0;q=[(0.,0)]
while q:
    d,a=heapq.heappop(q)
    if d>DIST[a]:continue
    for b,l in adj[a]:
        if d+l<DIST[b]:DIST[b]=d+l;heapq.heappush(q,(d+l,b))
LENGTHS=[float(np.linalg.norm(NODES[a]-NODES[b])) for a,b in EDGES]
MAXDIST=max(max(DIST),max(min(DIST[a],DIST[b])+l for (a,b),l in zip(EDGES,LENGTHS)))


def rounded_box(mask, center, size, radius, value):
    x,y=center; half=size/2
    x0,y0,x1,y1=[round(z*SS) for z in (x-half,y-half,x+half,y+half)]
    r=max(1,round(radius*SS));v=int(value)
    cv2.rectangle(mask,(x0+r,y0),(x1-r,y1),v,-1)
    cv2.rectangle(mask,(x0,y0+r),(x1,y1-r),v,-1)
    for xx in [x0+r,x1-r]:
        for yy in [y0+r,y1-r]:cv2.circle(mask,(xx,yy),r,v,-1)


def draw_node(mask, p, scale, value):
    if scale<=.005:return
    rounded_box(mask,p,27*scale,4.2*scale,value)
    # Knock out the square center after drawing links: connections never fill a node.
    inner=8*scale
    x,y=p;x0,y0=round((x-inner/2)*SS),round((y-inner/2)*SS)
    x1,y1=round((x+inner/2)*SS),round((y+inner/2)*SS)
    cv2.rectangle(mask,(x0,y0),(x1,y1),0,-1)


def field_colors(kind, t, phase, beat):
    yy=np.arange(512,dtype=float)
    p=np.clip((yy-140)/(371-140),0,1)
    c0=np.array([0x1c,0xe0,0xff],float);c1=np.array([0x24,0x57,0xf0],float)
    if kind==2:
        h0,s0,v0=colorsys.rgb_to_hsv(*(c0/255));h1,s1,v1=colorsys.rgb_to_hsv(*(c1/255))
        rows=np.array([colorsys.hsv_to_rgb((h0+(h1-h0)*r+phase)%1,s0+(s1-s0)*r,v0+(v1-v0)*r) for r in p])*255
    else:
        rows=c0[None,:]*(1-p[:,None])+c1[None,:]*p[:,None]
    if kind==1:
        # Whiter/brighter highlights at the peaks, without changing the brand hue.
        rows=np.clip(rows*(1+.06*beat)+(255-rows)*.14*beat,0,255)
    return np.broadcast_to(rows[:,None,:],(512,512,3)).copy()

STATIC_MASK=None

def render(kind, t, frame, count):
    global STATIC_MASK
    positions=NODES.copy();edge_progress=np.ones(len(EDGES));node_progress=np.ones(len(NODES))
    beat=0.;phase=(frame/(count-1) if frame<count-1 else 0) if count>1 else 0
    if kind==0:
        # 2.6 s build / .5 s hold / 2.6 s reverse / .3 s rest.
        if t<2.6:u=t/2.6
        elif t<3.1:u=1.
        elif t<5.7:u=1-(t-3.1)/2.6
        else:u=0.
        wave=smooth(u)*(MAXDIST+18)
        node_progress=smooth((wave-DIST)/18);node_progress[0]=1
        for i,((a,b),length) in enumerate(zip(EDGES,LENGTHS)):
            edge_progress[i]=smooth((wave-min(DIST[a],DIST[b]))/length)
    elif kind==1:
        # Two distinct contractions, then rest. Periodic Gaussian tails match at the seam.
        beat1=sum(math.exp(-((t-.17+k*1.2)/.060)**2) for k in [-1,0,1])
        beat2=sum(math.exp(-((t-.39+k*1.2)/.072)**2) for k in [-1,0,1])
        scale=1+.12*beat1+.06*beat2;beat=min(1.,beat1+.5*beat2)
        positions=(positions-[255.5,255.5])*scale+[255.5,255.5]
    elif kind==4:
        q=2*math.pi*t/3.2
        for i,p in enumerate(positions):
            x=p[0]-255.5;y=p[1]-243
            weight=float(smooth(abs(x)/56));lag=.24*abs(x)/175
            a=-np.sign(x)*math.radians(8)*math.sin(q-lag)*weight
            positions[i]=[255.5+x*math.cos(a)-y*math.sin(a),243+x*math.sin(a)+y*math.cos(a)+3.5*math.sin(q-.35)]
    if kind==2 and STATIC_MASK is not None:
        mask=STATIC_MASK.copy();highlight=np.zeros_like(mask)
    else:
        mask=np.zeros((SIZE*SS,SIZE*SS),np.uint8)
        hi=np.zeros_like(mask)
        # A finite pulse enters below the root, traverses both wings, then leaves.
        wave=(t/4)*(MAXDIST+165)-65 if kind==3 else 0
        for ei,(a,b) in enumerate(EDGES):
            p=float(edge_progress[ei])
            if p<.002:continue
            if DIST[a]>DIST[b]:a,b=b,a
            start=positions[a];end=start+(positions[b]-start)*p
            pa,pb=tuple(np.round(start*SS).astype(int)),tuple(np.round(end*SS).astype(int))
            cv2.line(mask,pa,pb,255,round(G['stroke']*SS),cv2.LINE_AA)
            if kind==3:
                # Light progresses continuously along each wire; not only between nodes.
                samples=12
                for j in range(samples):
                    f0=j/samples;f1=(j+1)/samples
                    travel=DIST[a]+LENGTHS[ei]*(f0+f1)/2
                    strength=math.exp(-((travel-wave)/29)**2)
                    aa=positions[a]+(positions[b]-positions[a])*f0;bb=positions[a]+(positions[b]-positions[a])*f1
                    cv2.line(hi,tuple(np.round(aa*SS).astype(int)),tuple(np.round(bb*SS).astype(int)),round(255*strength),round(G['stroke']*SS),cv2.LINE_AA)
        for i,pos in enumerate(positions):
            p=float(node_progress[i]);scale=.72+.28*p
            if p>.002:draw_node(mask,pos,scale,255*p)
            if kind==3:
                strength=math.exp(-((DIST[i]-wave)/29)**2)
                draw_node(hi,pos,1,255*strength)
        mask=cv2.resize(mask,(512,512),interpolation=cv2.INTER_AREA)
        highlight=cv2.resize(hi,(512,512),interpolation=cv2.INTER_AREA)
        if kind==2:STATIC_MASK=mask.copy()
    rgb=field_colors(kind,t,phase,beat)
    alpha=mask.astype(float)/255
    if kind==3:
        strength=np.divide(highlight.astype(float),mask.astype(float),out=np.zeros_like(alpha),where=mask>0)
        strength=np.clip(strength,0,1)
        soft=rgb*.56+np.array([32,58,80])*.44
        bright=np.array([195,252,255])
        rgb=soft*(1-strength[:,:,None])+bright*strength[:,:,None]
        # A restrained cyan halo, retained with full alpha in PNG frames.
        glow=cv2.GaussianBlur(highlight,(0,0),2.8).astype(float)/255*.30
        outalpha=alpha+glow*(1-alpha)
        premul=rgb*alpha[:,:,None]+np.array([28,224,255])*glow[:,:,None]*(1-alpha[:,:,None])
        rgb=np.divide(premul,outalpha[:,:,None],out=np.zeros_like(premul),where=outalpha[:,:,None]>0)
        alpha=outalpha
    rgba=np.dstack([np.clip(rgb,0,255).astype(np.uint8),np.clip(alpha*255,0,255).astype(np.uint8)])
    rgba[rgba[:,:,3]==0,:3]=0
    return Image.fromarray(rgba)


def composite_white(im):
    out=Image.new('RGB',im.size,'white');out.paste(im,mask=im.getchannel('A'));return out


def encode(frames, dst, transparent, colors=255):
    # A single global palette avoids per-frame palette flicker. Sample the whole cycle.
    picks=np.linspace(0,len(frames)-1,12).astype(int)
    samples=Image.new('RGB',(512,512*len(picks)),'white')
    for k,i in enumerate(picks):samples.paste(composite_white(frames[i]),(0,512*k))
    pal=samples.quantize(colors=colors,method=Image.Quantize.MEDIANCUT)
    palette=(pal.getpalette()+[0]*768)[:768]
    palette[762:768]=[255,255,255,0,0,0]
    pal.putpalette(palette)
    output=[]
    colors_array=np.array(palette[:765],np.float32).reshape(255,3)
    def avoid_transparent_color(indices, rgb, opaque):
        # Error diffusion can choose reserved index 255 for a few dark pixels.
        # Replace only those pixels, never making a visible part of the logo transparent.
        bad=(indices==255)&opaque
        if bad.any():
            values=np.array(rgb)[bad].astype(np.float32)
            indices[bad]=np.argmin(((values[:,None,:]-colors_array[None,:,:])**2).sum(axis=2),axis=1)
        return indices
    for im in frames:
        if transparent:
            rgb=im.convert('RGB')
            quant=rgb.quantize(palette=pal,dither=Image.Dither.FLOYDSTEINBERG)
            indices=np.array(quant)
            # GIF has 1-bit alpha. The white alternatives retain soft antialiased edges/halo.
            opaque=np.array(im.getchannel('A'))>=128
            indices=avoid_transparent_color(indices,rgb,opaque)
            indices[~opaque]=255
            quant=Image.fromarray(indices);quant.putpalette(palette);quant.info['transparency']=255
        else:
            quant=composite_white(im).quantize(palette=pal,dither=Image.Dither.FLOYDSTEINBERG)
            indices=np.array(quant);indices[np.array(im.getchannel('A'))==0]=254
            indices=avoid_transparent_color(indices,composite_white(im),np.array(im.getchannel('A'))>0)
            quant=Image.fromarray(indices);quant.putpalette(palette)
        output.append(quant)
    # GIF delay is centiseconds: 30/30/40 ms averages exactly 30 fps, never below 25 fps during motion.
    durations=[(round((i+1)*100/FPS)-round(i*100/FPS))*10 for i in range(len(frames))]
    # Write every sampled frame explicitly: high-level GIF save merges equal holds.
    # Fixed palette + LZW compresses frames, while keeping the exact 30 fps timeline.
    info={'loop':0,'background':255 if transparent else 254,'optimize':False}
    if transparent:info['transparency']=255
    header,_=GifImagePlugin.getheader(output[0].copy(),palette=bytes(palette),info=info)
    with dst.open('wb') as f:
        for block in header:f.write(block)
        for im,delay in zip(output,durations):
            params={'duration':delay,'disposal':2,'include_color_table':False}
            if transparent:params['transparency']=255
            for block in GifImagePlugin.getdata(im,**params):f.write(block)
        f.write(b';')
    return dst.stat().st_size


def svg():
    parts=['<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" role="img" aria-label="Logo TAIL vetorizado">',
      '<defs><linearGradient id="tail-gradient" gradientUnits="userSpaceOnUse" x1="0" y1="140" x2="0" y2="371"><stop stop-color="#1CE0FF"/><stop offset="1" stop-color="#2457F0"/></linearGradient></defs>',
      '<defs><mask id="node-holes"><rect width="512" height="512" fill="white"/>']
    for x,y in NODES:parts.append(f'<rect x="{x-4}" y="{y-4}" width="8" height="8" fill="black"/>')
    parts.append('</mask></defs><g id="conexoes" mask="url(#node-holes)" fill="none" stroke="url(#tail-gradient)" stroke-width="8" stroke-linecap="round">')
    for i,(a,b) in enumerate(EDGES):
        x,y=NODES[a];xx,yy=NODES[b]
        parts.append(f'<line id="conexao-{i:02}" data-from="{G["nodes"][a]["id"]}" data-to="{G["nodes"][b]["id"]}" x1="{x}" y1="{y}" x2="{xx}" y2="{yy}"/>')
    parts.append('</g><g id="nos" fill="none" stroke="url(#tail-gradient)" stroke-width="9" stroke-linejoin="round">')
    for i,(x,y) in enumerate(NODES):
        parts.append(f'<rect id="{G["nodes"][i]["id"]}" x="{x-9}" y="{y-9}" width="18" height="18" rx="1"/>')
    parts+=['</g></svg>'];(ROOT/'logo_vetorizado.svg').write_text('\n'.join(parts))


def contact(previews):
    w,h=1280,312
    out=Image.new('RGB',(w,h),'#f5f7fb');d=ImageDraw.Draw(out)
    try:
        font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf',14)
    except OSError:font=ImageFont.load_default()
    names=['01 · Construção','02 · Coração','03 · RGB','04 · Pulso','05 · Asas']
    for i,im in enumerate(previews):
        thumb=composite_white(im).resize((256,256),Image.Resampling.LANCZOS)
        out.paste(thumb,(i*256,0));d.text((i*256+15,272),names[i],font=font,fill='#17243a')
    out.save(ROOT/'contact_sheet.png')
    cards=''.join(f'<figure><img src="{stem}.gif" alt="{label}"><figcaption>{label}<small>{duration:g} s · 512 × 512 · 30 fps nominais</small></figcaption></figure>' for stem,label,duration in SPECS)
    (ROOT/'preview.html').write_text('''<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TAIL — cinco animações</title><style>*{box-sizing:border-box}body{margin:0;padding:32px 20px;background:#f3f6fa;color:#15243b;font-family:Arial,sans-serif}h1{font-size:24px;margin:0 0 10px}.grid{display:grid;grid-template-columns:repeat(5,minmax(200px,1fr));gap:12px;overflow-x:auto;padding:15px 0}figure{margin:0;background:white;border:1px solid #dce4ef;border-radius:12px;overflow:hidden}img{width:100%;display:block;background:repeating-conic-gradient(#edf0f4 0% 25%,#fff 0% 50%) 0/16px 16px}figcaption{padding:12px;font-size:14px;font-weight:bold}small{display:block;font-size:11px;font-weight:normal;margin-top:8px}p{font-size:14px}a{color:#2457f0}</style><h1>TAIL · cinco movimentos</h1><p>GIFs transparentes, em loop. As versões em fundo branco preservam melhor as bordas suaves.</p><div class="grid">'''+cards+'''</div><p><a href="contact_sheet.png">Contact sheet PNG</a> · <a href="logo_vetorizado.svg">Logo SVG com nós e conexões separados</a> · <a href="frames_png.zip">Frames PNG RGBA</a></p></html>''')


def verify(dst, expected_duration, transparent):
    im=Image.open(dst);delays=[]
    for i in range(im.n_frames):im.seek(i);delays.append(im.info.get('duration',0))
    assert im.size==(512,512)
    assert im.info.get('loop')==0
    assert im.n_frames==round(expected_duration*FPS)
    assert all(30<=delay<=40 for delay in delays)
    assert abs(sum(delays)-expected_duration*1000)<=10,(dst,sum(delays))
    assert dst.stat().st_size<=3_000_000,(dst,dst.stat().st_size)
    im.seek(0)
    if transparent:assert im.convert('RGBA').getpixel((0,0))[3]==0
    else:assert im.convert('RGB').getpixel((0,0))==(255,255,255)
    return {'arquivo':str(dst.relative_to(ROOT)),'bytes':dst.stat().st_size,'resolucao':[512,512],
       'duracao_ms':sum(delays),'quadros_codificados':im.n_frames,'fps_nominais':30,'fps_medio':im.n_frames/(sum(delays)/1000),
       'timing_ms':sorted(set(delays)),'loop':0,'transparente':transparent}


def main():
    args=argparse.ArgumentParser();args.add_argument('--only',type=int,choices=range(1,6));args.add_argument('--encode-only',action='store_true');opt=args.parse_args()
    ROOT.mkdir(parents=True,exist_ok=True);(ROOT/'fundo_branco').mkdir(exist_ok=True)
    svg();metrics=[];previews=[]
    for kind,(stem,label,duration) in enumerate(SPECS):
        if opt.only and opt.only!=kind+1:continue
        count=round(duration*FPS);frames=[];folder=ROOT/'frames'/stem;folder.mkdir(parents=True,exist_ok=True)
        for i in range(count):
            if opt.encode_only:im=Image.open(folder/f'{i:04}.png').convert('RGBA')
            else:
                im=render(kind,i/FPS,i,count);im.save(folder/f'{i:04}.png')
            frames.append(im)
        previews.append(frames[[85,5,40,50,20][kind]])
        for transparent,dst in [(True,ROOT/f'{stem}.gif'),(False,ROOT/'fundo_branco'/f'{stem}.gif')]:
            for colors in [255,192,128,96]:
                size=encode(frames,dst,transparent,colors)
                if size<=3_000_000:break
            row=verify(dst,duration,transparent);row['cores_paleta']=colors;metrics.append(row)
            print(f'{dst.name}: {size/1e6:.2f} MB, {row["quadros_codificados"]} quadros, {row["duracao_ms"]} ms, transparente={transparent}',flush=True)
    if not opt.only:
        contact(previews)
        (ROOT/'verificacao.json').write_text(json.dumps(metrics,indent=2,ensure_ascii=False))
        with zipfile.ZipFile(ROOT/'frames_png.zip','w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
            for p in sorted((ROOT/'frames').rglob('*.png')):z.write(p,p.relative_to(ROOT))
    print('Concluído.',flush=True)

if __name__=='__main__':main()
