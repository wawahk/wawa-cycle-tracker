"""Restore the full lilac flower erased by the old Notes text wipe, pixel-for-pixel."""
from pathlib import Path
from PIL import Image, ImageDraw
import numpy as np

root=Path(__file__).resolve().parents[1]
tile=root/'www/assets/petal-111/note-1.webp'
master=root.parent/'petal-master-nav-centered/Petal-Cycle-03-Notes-Nav-Centered-1224x2912.png'
before=Image.open(tile).convert('RGBA')
native=Image.open(master).convert('RGB')
assert before.size==(555,618) and native.size==(1224,2912)
# Pixel registration against ring and bow in the original approved artwork.
x0,y0=618,746
src=np.array(native.crop((x0,y0,x0+555,y0+618)))
old=np.array(before)
new=old.copy()
assert np.array_equal(src[62:78,242:285],old[62:78,242:285,:3])
# Fully include the flower petals, leaves and the stem, while avoiding
# the original example note ink to the left and retaining the card's alpha.
polygon=[(1054,1156),(1132,1156),(1158,1203),(1157,1283),
         (1142,1316),(1125,1338),(1039,1348),(1027,1314),
         (1044,1283),(1045,1251),(1052,1204)]
mask=Image.new('1',before.size)
ImageDraw.Draw(mask).polygon([(x-x0,y-y0) for x,y in polygon],fill=1)
inside=np.array(mask,dtype=bool)&(old[:,:,3]>0)
new[inside,:3]=src[inside]
assert np.array_equal(old[:,:,3],new[:,:,3])
assert np.array_equal(new[~inside],old[~inside])
assert np.array_equal(new[inside,:3],src[inside])
Image.fromarray(new).save(tile,lossless=True,method=3)
print('Orig flower/stem pixels restored:',np.count_nonzero(np.any(new!=old,axis=2)))
