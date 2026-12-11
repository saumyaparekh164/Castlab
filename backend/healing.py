"""Proposed image measurements for researcher review."""
import io

import numpy as np
from PIL import Image
from scipy import ndimage

from .domain import fail, number

def grayscale(data):
    with Image.open(io.BytesIO(data)) as image:
        if image.width*image.height>12_000_000:
            fail("Use an image smaller than 12 megapixels for assisted measurements.")
        return np.array(image.convert("L"))

def candidate(original,settings,comparison=None):
    from skimage.filters import threshold_otsu
    from skimage.morphology import skeletonize
    from skimage.registration import phase_cross_correlation

    image=grayscale(original)
    h,w=image.shape
    x=int(number(settings.get("x"),"Crop left"))
    y=int(number(settings.get("y"),"Crop top"))
    width=int(number(settings.get("width"),"Crop width",True))
    height=int(number(settings.get("height"),"Crop height",True))
    if min(x,y)<0 or min(width,height)<8 or x+width>w or y+height>h:
        fail(f"Enter an in-bounds crop of at least 8 × 8 pixels. Original size is {w} × {h}.")
    crop=image[y:y+height,x:x+width]
    if np.ptp(crop)<5:
        fail("The crop has insufficient contrast for a segmentation proposal.")
    threshold=float(threshold_otsu(crop))
    mask=crop<=threshold
    components,total=ndimage.label(mask)
    if not total:
        fail("No dark feature was segmented in this crop.")
    sizes=np.bincount(components.ravel())
    sizes[0]=0
    chosen=components==np.argmax(sizes)
    fraction=float(chosen.mean())
    if not .002<=fraction<=.55:
        fail("The detected feature occupies too little or too much of the crop. Tighten the crop or use manual measurements.")
    skeleton=skeletonize(chosen)
    distance=ndimage.distance_transform_edt(chosen)
    widths=2*distance[skeleton]
    if not len(widths):
        fail("No measurable medial line was found.")
    result={"method":"dark-feature Otsu and medial-axis width proposal/v1","threshold":threshold,"crop":{"x":x,"y":y,"width":width,"height":height},"pixelWidthMedian":float(np.median(widths)),"pixelWidthP10":float(np.quantile(widths,.10)),"pixelWidthP90":float(np.quantile(widths,.90)),"pixelArea":int(chosen.sum()),"n":int(len(widths)),"status":"Proposed","basis":["The result is an image-derived approximation pending review. Confirm that the crop contains the intended crack.","Widths are in pixels until a scale reference is supplied."]}
    if settings.get("scalePixels") or settings.get("scaleMm"):
        scale=number(settings.get("scaleMm"),"Reference length (mm)",True)/number(settings.get("scalePixels"),"Reference length (px)",True)
        result.update(medianWidthMm=result["pixelWidthMedian"]*scale,areaMm2=result["pixelArea"]*scale**2)
    if comparison:
        other=grayscale(comparison)
        if other.shape!=image.shape:
            fail("Image alignment needs equal original image dimensions.")
        shift,error,_=phase_cross_correlation(crop.astype(float),other[y:y+height,x:x+width].astype(float),upsample_factor=4,normalization=None)
        if np.isfinite(shift).all() and np.isfinite(error):
            result["alignmentProposal"]={"verticalPx":float(shift[0]),"horizontalPx":float(shift[1]),"registrationError":float(error)}
    return result
