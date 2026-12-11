"""Rebuild frozen scientific summaries and observation figures from a CastLab export."""
import json
from pathlib import Path

from PIL import Image, ImageDraw

try:
    from .science import analyse
except ImportError:
    from science import analyse

def render_observations(rows, response, unit):
    rows=[row for row in rows if row.get("name")==response and row.get("unit")==unit and isinstance(row.get("actualAge"),(int,float)) and isinstance(row.get("value"),(int,float))]
    if not rows:
        raise ValueError("No observations for this response and unit.")
    image=Image.new("RGB",(1600,1000),"white")
    draw=ImageDraw.Draw(image)
    ink="#19233e"
    palette=["#2849ef","#ab54d9","#07845f","#cc5b1c","#1579a7"]
    design_ids=sorted({row.get("designCode","Design") for row in rows})
    min_age,max_age=min(row["actualAge"] for row in rows),max(row["actualAge"] for row in rows)
    min_y,max_y=min(row["value"] for row in rows),max(row["value"] for row in rows)
    left,right,top,bottom=175,1460,135,780
    draw.text((left,45),f"{response} ({unit})",fill=ink,font_size=40)
    for index in range(5):
        y=top+(bottom-top)*index/4
        draw.line((left,y,right,y),fill="#d7dce8",width=2)
        value=max_y-(max_y-min_y)*index/4
        if max_y!=min_y or index==2:
            draw.text((left-14,y),f"{value:.4g}",fill=ink,font_size=27,anchor="rm")
    draw.line((left,top,left,bottom,right,bottom),fill=ink,width=3)
    for age in sorted({row["actualAge"] for row in rows}):
        x=(left+right)/2 if max_age==min_age else left+20+(right-left-40)*(age-min_age)/(max_age-min_age)
        draw.text((x,bottom+18),f"{age:g}",fill=ink,font_size=26,anchor="mt")
    for row in rows:
        x=(left+right)/2 if max_age==min_age else left+20+(right-left-40)*(row["actualAge"]-min_age)/(max_age-min_age)
        y=(top+bottom)/2 if max_y==min_y else top+16+(bottom-top-32)*(max_y-row["value"])/(max_y-min_y)
        color=palette[design_ids.index(row.get("designCode","Design"))%len(palette)]
        draw.ellipse((x-9,y-9,x+9,y+9),fill=color,outline="white",width=2)
    draw.text(((left+right)/2,bottom+65),"Actual test age (days)",fill=ink,font_size=30,anchor="mt")
    x=left
    for index,design in enumerate(design_ids):
        if x>right-100:
            break
        draw.ellipse((x,910,x+15,925),fill=palette[index%len(palette)])
        draw.text((x+22,915),design,fill=ink,font_size=24,anchor="lm")
        x+=35+int(draw.textlength(design,font_size=24))
    return image

def figure_groups(rows):
    return sorted({(row["name"],row["unit"]) for row in rows if row.get("status")=="Recorded" and isinstance(row.get("actualAge"),(int,float))},key=lambda item:(item[0],item[1]))

def reproduce(path=Path(".")):
    manifest=json.loads((path/"manifest.json").read_text(encoding="utf-8"))
    rows=manifest["rows"]
    source=(manifest.get("dataset") or {}).get("rows",rows)
    results=[{"id":item["id"],"results":analyse(source,item["config"])} for item in manifest["analyses"]]
    (path/"recomputed-analyses.json").write_text(json.dumps(results,indent=2),encoding="utf-8")
    for index,(response,unit) in enumerate(figure_groups(rows),1):
        render_observations(rows,response,unit).save(path/f"figure-{index:02}.png",dpi=(300,300))

if __name__=="__main__":
    reproduce()
