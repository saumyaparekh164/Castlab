import io
import json
import threading

from .reproduce import figure_groups

STYLE_LOCK=threading.Lock()

def workbook(rows,analysis=()):
    from openpyxl import Workbook
    book=Workbook()
    sheet=book.active
    sheet.title="Recorded results"
    headers=["Design","Revision","DOE run","Batch","Specimen","Response","Actual age","Reading","Unit","Method","Raw load (N)","Area (mm²)"]
    sheet.append(headers)
    for row in rows:
        sheet.append([row.get(key) for key in ("designCode","designRevision","runId","batchLabel","specimenId","name","actualAge","value","unit","formula","load","area")])
    for row in sheet.iter_rows(min_row=2):
        for cell in row:
            if cell.data_type=="f":
                cell.data_type="s"
    sheet.freeze_panes="A2"
    sheet.auto_filter.ref=sheet.dimensions
    models=book.create_sheet("Saved analyses")
    models.append(["Title","Method","Dataset"])
    for row in analysis:
        models.append([row["name"],row["method"],row["datasetId"]])
        for cell in models[models.max_row]:
            if cell.data_type=="f":
                cell.data_type="s"
    output=io.BytesIO()
    book.save(output)
    return output.getvalue()

def plot(rows,fmt,dpi,width,height,grayscale):
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure
    groups=figure_groups(rows)
    if not groups:
        raise ValueError("Review matching observations before exporting a figure.")
    response,unit=groups[0]
    filtered=[row for row in rows if row.get("name")==response and row.get("unit")==unit and row.get("actualAge") is not None and row.get("value") is not None]
    fig=Figure(figsize=(width,height),constrained_layout=True)
    FigureCanvasAgg(fig)
    ax=fig.subplots()
    palette=["#2343db","#a73da2","#287964","#b45216","#1c789a"]
    shapes=["o","s","^","D","v","X","P"]
    for index,label in enumerate(sorted({row["designCode"] for row in filtered})):
        subset=[row for row in filtered if row["designCode"]==label]
        ax.scatter([row["actualAge"] for row in subset],[row["value"] for row in subset],label=label,marker=shapes[index%len(shapes)],c="#242424" if grayscale else palette[index%len(palette)],alpha=.8)
    ax.set_title(response)
    ax.set_xlabel("Actual test age (days)")
    ax.set_ylabel(unit)
    ax.legend(frameon=False)
    ax.grid(alpha=.15)
    output=io.BytesIO()
    with STYLE_LOCK:
        fig.savefig(output,format=fmt,dpi=dpi)
    return output.getvalue()

def report(rows,analyses,fmt):
    text=["CastLab — Chitosan × Geopolymer","Research evidence draft",f"Recorded observations: {len(rows)}",f"Saved analyses: {len(analyses)}","Review the methods, figures and interpretation before submission."]
    if fmt=="docx":
        from docx import Document
        document=Document()
        document.add_heading(text[0],0)
        for line in text[1:]: document.add_paragraph(line)
        document.add_heading("Observed responses",1)
        for name,unit in figure_groups(rows):
            document.add_paragraph(f"{name} ({unit})")
        document.add_heading("Interpretation",1)
        document.add_paragraph("Add reviewed interpretation here.")
        output=io.BytesIO()
        document.save(output)
        return output.getvalue()
    if fmt=="tex":
        return ("\\documentclass{article}\n\\usepackage[utf8]{inputenc}\n\\begin{document}\n\\section*{CastLab research evidence draft}\n"+"\n\n".join(line.replace("×","$\\times$").replace("—","---") for line in text)+"\n\\section*{Interpretation}\nAdd reviewed interpretation here.\n\\end{document}\n").encode()
    if fmt=="ipynb":
        return json.dumps({"nbformat":4,"nbformat_minor":5,"metadata":{"kernelspec":{"display_name":"Python 3","language":"python","name":"python3"}},"cells":[{"cell_type":"markdown","id":"overview","metadata":{},"source":["# CastLab research evidence\n","Place this notebook beside the evidence package files."]},{"cell_type":"code","id":"reproduce","execution_count":None,"metadata":{},"outputs":[],"source":["from pathlib import Path\n","from reproduce import reproduce\n","reproduce(Path('.'))"]}]}).encode()
    raise ValueError("Unsupported report format.")
