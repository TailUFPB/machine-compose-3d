from PIL import Image
import numpy as np,cv2,json,math
from pathlib import Path
HERE=Path(__file__).resolve().parent
im=np.array(Image.open(HERE/'logo-original.png'))
m=(im[:,:,3]>127).astype('uint8')*255
cs,hi=cv2.findContours(m,cv2.RETR_TREE,cv2.CHAIN_APPROX_SIMPLE)
ns=[]
for c,h in zip(cs,hi[0]):
 x,y,w,ht=cv2.boundingRect(c)
 if h[3]!=-1 and 9<=w<=11 and 9<=ht<=11 and cv2.contourArea(c)>70:
  ns.append([x+(w-1)/2,y+(ht-1)/2])
ns.sort(key=lambda p:(-p[1],p[0]))
# Normalize paired heights to retain exact bilateral symmetry.
for a in ns:
 if a[0]<255.5:
  b=min(ns,key=lambda b:abs(b[0]-(511-a[0]))+abs(b[1]-a[1]))
  a[1]=b[1]=(a[1]+b[1])/2
es=[]
for i,a in enumerate(ns):
 for j in range(i+1,len(ns)):
  b=ns[j];v=np.array(b)-a;dist=np.linalg.norm(v)
  if not 22<dist<110:continue
  # Reject a segment skipping a square node on the same straight route.
  skip=False
  for k,c in enumerate(ns):
   if k in (i,j):continue
   t=np.dot(np.array(c)-a,v)/dist**2
   if .15<t<.85 and np.linalg.norm(np.array(c)-np.array(a)-t*v)<10:skip=True
  if skip:continue
  samples=np.array([np.array(a)+v*t for t in np.linspace(14/dist,1-14/dist,100)])
  vals=m[np.round(samples[:,1]).astype(int),np.round(samples[:,0]).astype(int)]
  if (vals>0).mean()>.97:es.append([i,j])
print(len(ns),'nodes',len(es),'edges')
print(ns);print(es)
(HERE/'logo-geometry.json').write_text(json.dumps({'viewBox':[0,0,512,512],'nodes':[{'id':f'n{i:02}','x':x,'y':y} for i,(x,y) in enumerate(ns)],'edges':es,'stroke':8,'nodeSize':18,'nodeStroke':9},indent=2))
