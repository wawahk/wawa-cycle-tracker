"""Restore approved master paper only where v111 erased sample fields.

No new artwork is generated. Within each measured text patch, copy the
approved master pixels verbatim, then interpolate the glyphs' small masks
from that same paper. Untouched artwork and navigation must compare exact.
"""
import argparse
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
ART=ROOT/'www/assets/petal-111'
DEFAULT_MASTER=ROOT.parent/'petal-master-nav-centered'
SCALE=4.08
# Coordinates on a 300px-wide rendition of the exact 1224x2912 app master.
REGIONS={
 'today':[
  ((48,232,93,292),161,8),((95.5,232,143,292),161,8),
  ((176,193,261,221),171,8),((166,237,277,290),170,8),
  ((57,428,125,455),164,8),((183,428,252,455),164,8),
 ],
 'calendar':[
  ((51,153,109,199),157,8),((192,156,246,204),157,8),
 ],
 'stats':[
  ((63,231,135,262),162,8),((199,230,269,263),169,8),
 ],
}
def paper_denoise(raw,mask):
 y,x=np.mgrid[-16:17,-16:17]
 idx=nd.distance_transform_edt(mask,return_distances=False,return_indices=True)
 edge=raw[idx[0],idx[1]].astype(float)
 original=raw.astype(float)
 # Harmonic reconstruction from nearby texture gives a continuous gradient
 # instead of inserting a flat rectangular color patch.
 kernel=np.array([[0,.25,0],[.25,0,.25],[0,.25,0]])[:,:,None]
 for _ in range(120):
  average=nd.convolve(edge,kernel,mode='nearest')
  edge=np.where(mask[:,:,None],average,original)
 # Borrow the fine material texture from the left/right side of each region.
 # The residual is sub-pixel chroma/luma; feather it locally within the mask.
 strip=raw[:,2:12,:].astype(float)
 grain=strip-nd.gaussian_filter(strip,(1.6,1.6,0))
 grain=np.tile(grain,(1,1+raw.shape[1]//10,1))[:,:raw.shape[1]]
 interior=np.minimum(nd.distance_transform_edt(mask)/2,1.)[:,:,None]
 edge=edge+interior*np.clip(grain,-3.,3.)*.50
 return np.rint(edge).clip(0,255).astype(np.uint8)
def restore(current,master,regions):
 touched=np.zeros(current.shape[:2],dtype=bool)
 for bbox,threshold,radius in regions:
  x,y,X,Y=map(lambda v:round(v*SCALE),bbox)
  raw=master[y:Y,x:X].copy()
  # Very dark, red/purple sample ink only: bright frame, paper and lace
  # cannot seed this mask. Dilation includes the anti-aliased pale outline.
  rr,gg,bb=raw.astype(float).transpose(2,0,1)
  ink=(gg<threshold)&(rr<197)&(rr-gg>13)&(bb-gg>5)
  ids,count=nd.label(ink)
  sizes=np.bincount(ids.ravel());sizes[0]=0
  ink=ink&(sizes[ids]>=6)
  circle=np.ogrid[-radius:radius+1,-radius:radius+1]
  fill=nd.binary_dilation(ink,structure=sum(a*a for a in circle)<=radius**2)
  fixed=paper_denoise(raw,fill)
  current[y:Y,x:X]=fixed
  touched[y:Y,x:X]=True
  print(' region',bbox,'actual glyph masking',int(fill.sum()),'of',fill.size)
 return touched
def main():
 p=argparse.ArgumentParser();p.add_argument('--master-dir',type=Path,default=DEFAULT_MASTER)
 args=p.parse_args()
 for name,regions in REGIONS.items():
  path=ART/(name+'.webp')
  original=np.array(Image.open(path).convert('RGB'))
  master=np.array(Image.open(next(args.master_dir.glob(f'*{name.title()}*.png'))).convert('RGB'))
  assert original.shape==master.shape==(2912,1224,3)
  current=original.copy()
  touched=restore(current,master,regions)
  assert np.array_equal(current[~touched],original[~touched])
  assert np.array_equal(current[2528:],master[2528:])
  Image.fromarray(current).save(path,lossless=True,method=3)
  print(name,int(np.any(current!=original,axis=-1).sum()),'changed within patch only; bottom nav exact')
if __name__=='__main__': main()
