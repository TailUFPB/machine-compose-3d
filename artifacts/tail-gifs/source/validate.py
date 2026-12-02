"""Validate delivered files and selected visual/temporal invariants. Run after generate.py."""
from pathlib import Path
import json
import xml.etree.ElementTree as ET
import numpy as np
from PIL import Image
import generate as gen

root=Path(__file__).resolve().parent.parent
report=[]
for kind,(stem,label,duration) in enumerate(gen.SPECS):
    for transparent,folder in [(True,root),(False,root/'fundo_branco')]:
        row=gen.verify(folder/f'{stem}.gif',duration,transparent)
        im=Image.open(folder/f'{stem}.gif')
        if transparent:
            for i in range(im.n_frames):
                im.seek(i);rgba=np.array(im.convert('RGBA'))
                png=np.array(Image.open(root/'frames'/stem/f'{i:04}.png'))
                assert np.array_equal(rgba[:,:,3]>0,png[:,:,3]>=128),(stem,i,'disposal/transparency')
                y,x=np.nonzero(rgba[:,:,3])
                if len(x):assert x.min()>10 and x.max()<501 and y.min()>10 and y.max()<501,(stem,i,'clipped')
        report.append(row)

# Geometry is connected and the growth is perfectly bilateral.
assert np.isfinite(gen.DIST).all()
mirror={i:int(np.argmin(np.linalg.norm(gen.NODES-[511-x,y],axis=1))) for i,(x,y) in enumerate(gen.NODES)}
for i,j in mirror.items():assert np.allclose(gen.NODES[j],[511-gen.NODES[i,0],gen.NODES[i,1]])
edges={tuple(sorted(e)) for e in gen.EDGES}
assert all(tuple(sorted([mirror[a],mirror[b]])) in edges for a,b in edges)
# Build/debuild are the same animation state at reversed times.
assert np.array_equal(np.array(gen.render(0,1.3,39,180)),np.array(gen.render(0,4.4,132,180)))
# RGB has an identical first/last encoded frame.
im=Image.open(root/'logo_03_rgb.gif');im.seek(0);first=np.array(im.convert('RGBA'))
im.seek(im.n_frames-1);assert np.array_equal(first,np.array(im.convert('RGBA')))
# Distinct heartbeat peaks and rest, without clipping.
def width(t):
    a=np.array(gen.render(1,t,0,36))[:,:,3]
    _,x=np.nonzero(a>=128);return int(x.max()-x.min()+1)
base=width(.9)
assert 1.10<width(.17)/base<1.14
assert 1.04<width(.39)/base<1.08
# Editable elements are present in the exported SVG.
svg=ET.parse(root/'logo_vetorizado.svg');ns={'s':'http://www.w3.org/2000/svg'}
assert len(svg.findall('.//s:g[@id="nos"]/s:rect',ns))==28
assert len(svg.findall('.//s:g[@id="conexoes"]/s:line',ns))==59
assert len(list((root/'frames').rglob('*.png')))==sum(round(s[2]*30) for s in gen.SPECS)
(root/'quality-checks.json').write_text(json.dumps({'passed':True,'checks':['512x512','loop infinito','30 fps médios; delays 30/40 ms','menos de 3 MB por GIF','transparência e disposal em todos os frames','sem recorte','simetria dos nós e conexões','construção/desconstrução reversíveis','RGB primeiro/último idênticos','duas amplitudes de batimento','SVG com elementos independentes'],'files':report},indent=2,ensure_ascii=False))
print('Validação concluída: 10 GIFs, 552 frames RGBA, geometria e loops aprovados.')
