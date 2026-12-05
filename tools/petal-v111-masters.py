"""Prepare the approved 1224×2912 artwork without any printed demo health data."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd
import numpy as np
ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parent / 'petal-master-nav-centered'
DEST = ROOT / 'www/assets/petal-111'
scale=4.08
def pix(box):return [round(i*scale) for i in box]
def ink(a,box,t=130):
 x,y,z,w=pix(box); v=a[y:w,x:z].copy(); mask=(v[:,:,1]<t)&(v[:,:,0]<235)
 m=nd.binary_dilation(mask,iterations=4)
 if m.any() and not m.all():
  ids=nd.distance_transform_edt(m,return_distances=False,return_indices=True)
  back=v[ids[0],ids[1]]
  a[y:w,x:z]=np.uint8(np.where(m[:,:,None],nd.gaussian_filter(back,(2.5,2.5,0)),v))
def erase(a,box,color,fade=12):
 x,y,z,w=pix(box);h,b=w-y,z-x; yy,xx=np.mgrid[:h,:b]
 # Continuous paper base with feathered edges; outside remains pixel-identical.
 alpha=np.clip(np.minimum(np.minimum(xx+1,b-xx),np.minimum(yy+1,h-yy))/fade,0,1)[:,:,None]
 src=a[y:w,x:z].astype(float)
 a[y:w,x:z]=np.uint8(np.rint(src*(1-alpha)+np.array(color)*alpha))
def wordmark(a):
 ink(a,(110,39,211,63),150)
 out=Image.fromarray(a);d=ImageDraw.Draw(out)
 font=ImageFont.truetype('/usr/share/fonts/truetype/liberation/LiberationSerif-BoldItalic.ttf',65)
 d.text((609,203),'Petal Cycle',font=font,fill='#793a55',anchor='mm')
 return np.array(out)
def save(a,n):Image.fromarray(a).save(DEST/(n+'.webp'),lossless=True,method=3)
def today(a):
 erase(a,(48,234,93,291),(248,232,226),9); erase(a,(95.5,233,143,291),(248,232,226),9)
 erase(a,(178,200,260,220),(206,215,231),15); erase(a,(170,238,273,287),(204,214,231),16)
 # Border/stipple remains, remove all date-rail sample numbers.
 for k,x in enumerate([42,77,112,150,190,226,259]):
  erase(a,(x-11,344 if k==3 else 347,x+11,362),(249,223,226) if k==3 else (251,232,227),8)
 erase(a,(57,430,125,455),(250,213,224),11); erase(a,(183,430,252,455),(212,218,237),11)
 erase(a,(66,517,240,575),(248,233,229),14)
 return a
def calendar(a):
 erase(a,(52,155,109,198),(249,232,225),16);erase(a,(192,159,246,203),(248,222,223),15)
 erase(a,(24,271,280,421),(247,231,232),10)
 return a
def stats(a):
 erase(a,(63,232,135,261),(247,219,222),15);erase(a,(200,231,268,262),(206,213,233),15)
 erase(a,(32,394,273,512),(248,235,235),12)
 return a
if __name__=='__main__':
 DEST.mkdir(exist_ok=True)
 for i,name,fn in [(1,'today',today),(2,'calendar',calendar),(4,'stats',stats)]:
  f=next(SOURCE.glob(f'Petal-Cycle-0{i}-*.png'))
  im=Image.open(f).convert('RGB')
  assert im.size==(1224,2912)
  save(fn(wordmark(np.array(im))),name)
