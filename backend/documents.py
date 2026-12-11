import io
import os
import json
from pathlib import Path
from zipfile import ZipFile

from PIL import Image

from .science import parse_designs

MAX_SEGMENTS=500

def ocr(image,timeout):
    import pytesseract
    configured=os.getenv("TESSERACT_CMD")
    if configured:
        pytesseract.pytesseract.tesseract_cmd=configured
    return pytesseract.image_to_data(image,output_type=pytesseract.Output.DICT,timeout=timeout)

def extract(data,name):
    source=Path(name).suffix.lower()
    segments=[]
    warnings=[]
    def add(locator,value):
        text=str(value).strip() if value is not None else ""
        if text and len(segments)<MAX_SEGMENTS:
            segments.append({"locator":locator,"text":text[:5000],"confidence":None})
    if source in {".xlsx",".csv"}:
        table=parse_designs(data,name)
        for row in table["rows"]:
            for index,value in enumerate(row["values"]):
                column=table["headers"][index] if index<len(table["headers"]) else ""
                add(f"{table['sheet']} · row {row['row']} · column {index+1} ({column})",value)
    elif source==".docx":
        from docx import Document
        with ZipFile(io.BytesIO(data)) as archive:
            if len(archive.infolist())>1000 or sum(item.file_size for item in archive.infolist())>35_000_000:
                raise ValueError("Document exceeds extraction limits.")
        document=Document(io.BytesIO(data))
        for index,paragraph in enumerate(document.paragraphs,1):
            add(f"Paragraph {index}",paragraph.text)
        for index,table in enumerate(document.tables,1):
            for row_index,row in enumerate(table.rows,1):
                for column,cell in enumerate(row.cells,1):
                    add(f"Table {index} · row {row_index} · column {column}",cell.text)
    elif source==".pdf":
        import pdfplumber
        with pdfplumber.open(io.BytesIO(data)) as pdf:
            if len(pdf.pages)>100:
                raise ValueError("Split PDF files larger than 100 pages before extraction.")
            for index,page in enumerate(pdf.pages,1):
                text=page.extract_text() or ""
                for line,content in enumerate(text.splitlines(),1):
                    add(f"Page {index} · text line {line}",content)
                if not text:
                    if index>10:
                        warnings.append(f"Page {index} needs OCR. OCR is limited to the first ten pages per run.")
                        continue
                    try:
                        raster=page.to_image(resolution=180).original
                        result=ocr(raster,timeout=12)
                        for word,value in enumerate(result["text"]):
                            add(f"Page {index} · OCR x={result['left'][word]}, y={result['top'][word]}",value)
                    except (RuntimeError, OSError):
                        warnings.append(f"Page {index} has no text layer. Configure Tesseract OCR or enter verified values manually.")
    elif source==".json":
        def flatten(value,path="$",depth=0):
            if depth>12 or len(segments)>=MAX_SEGMENTS:
                return
            if isinstance(value,dict):
                for key,entry in value.items(): flatten(entry,path+"."+key,depth+1)
            elif isinstance(value,list):
                for index,entry in enumerate(value): flatten(entry,f"{path}[{index}]",depth+1)
            else:
                add(path,value)
        flatten(json.loads(data))
    elif source in {".jpg",".jpeg",".png",".webp"}:
        try:
            with Image.open(io.BytesIO(data)) as image:
                image.thumbnail((2400,2400))
                result=ocr(image,timeout=15)
            for index,word in enumerate(result["text"]):
                if not str(word).strip(): continue
                add(f"OCR x={result['left'][index]}, y={result['top'][index]}",word)
                segments[-1]["confidence"]=float(result["conf"][index])
        except (RuntimeError,OSError):
            warnings.append("Tesseract OCR is unavailable. Enter verified values manually from the retained original.")
    else:
        for index,line in enumerate(data.decode("utf-8-sig").splitlines(),1):
            add(f"Line {index}",line)
    if len(segments)>=MAX_SEGMENTS:
        warnings.append("Showing the first 500 segments. Split the source document to review the rest.")
    return {"segments":segments,"warnings":warnings}
