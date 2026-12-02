"""Validate final natural-history whale animation, not the discarded cartoon."""
from pathlib import Path
import json,zipfile
import numpy as np
from PIL import Image
import generate as gen

p=Path(__file__).resolve().parent.parent
im=Image.open(p/'baleia_nadando.gif');assert im.size==(800,400) and im.n_frames==240 and im.info['loop']==0
frames=[];delays=[]
for i in range(im.n_frames):
    im.seek(i);a=np.array(im.convert('RGBA'));assert (a[:,:,3]==255).all()
    frames.append(a[:,:,:3]);delays.append(im.info['duration'])
assert sum(delays)==8000 and set(delays)=={30,40}
assert im.n_frames/(sum(delays)/1000)==30
assert (p/'baleia_nadando.gif').stat().st_size<=4_000_000
assert gen.ASSET.mode=='RGBA' and gen.ASSET.getchannel('A').getextrema()==(0,255)
# Every rigged pose stays inside the source padding and the vertical scene margins.
ymin,ymax=400.,0.
for i in range(240):
    t=i/30;animal=gen.rig(t);yy,xx=np.nonzero(animal[:,:,3]>.1)
    assert xx.min()>1 and xx.max()<animal.shape[1]-2 and yy.min()>1 and yy.max()<animal.shape[0]-2
    y=146+15*np.sin(gen.TAU*t/4)
    ymin=min(ymin,y-gen.PAD/gen.SS+yy.min()/gen.SS)
    ymax=max(ymax,y-gen.PAD/gen.SS+yy.max()/gen.SS)
assert ymin>50 and ymax<350
for t in [0,239/30]:
    animal=gen.rig(t);yy,xx=np.nonzero(animal[:,:,3]>.1)
    x=-gen.WHALE_WIDTH-55+(gen.W+gen.WHALE_WIDTH+110)*t/8
    left=x-gen.PAD/gen.SS+xx.min()/gen.SS;right=x-gen.PAD/gen.SS+xx.max()/gen.SS
    assert right<0 or left>800
assert np.array_equal(np.array(gen.render(0)),np.array(gen.render(8)))
seam_diff=np.abs(frames[-1].astype(float)-frames[0].astype(float)).mean();assert seam_diff<1.0
assert not (p/'baleia.svg').exists(),'Discarded cartoon SVG must not be delivered.'
assert len(list((p/'frames').glob('*.png')))==240
with zipfile.ZipFile(p/'frames_png.zip') as z:assert len(z.namelist())==240 and z.testzip() is None
Image.fromarray(frames[120]).save(p/'preview_gif.png')
report=json.loads((p/'verificacao.json').read_text())
report.update({'vertical_bounds':[round(float(ymin),2),round(float(ymax),2)],'whale_outside_at_seam':True,'seam_mean_rgb_difference':round(float(seam_diff),5),'generated_alpha_preserved':True,'old_cartoon_discarded':True,'png_frames':240,'frames_zip_integrity':True})
(p/'verificacao.json').write_text(json.dumps(report,indent=2,ensure_ascii=False))
print(json.dumps(report,ensure_ascii=False))
