import io
import os
from pathlib import Path
from urllib.parse import quote

import httpx
from PIL import Image, UnidentifiedImageError

from .domain import fail
from .store import DATA, DEMO, PROJECT

SUPABASE = os.getenv("SUPABASE_URL","").rstrip("/")
SERVICE = os.getenv("SUPABASE_SERVICE_ROLE_KEY","")
BUCKET = os.getenv("LAB_BUCKET","lab-originals")
MAX_BYTES = 20 * 1024 * 1024
MEDIA = {".dxpx":"application/octet-stream",".dpdx":"application/octet-stream",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp",".pdf":"application/pdf",".xlsx":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",".csv":"text/csv",".txt":"text/plain",".json":"application/json",".docx":"application/vnd.openxmlformats-officedocument.wordprocessingml.document"}

def inspect(filename,data,photo):
    suffix=Path(filename).suffix.lower()
    media=MEDIA.get(suffix)
    if not media or (photo and not media.startswith("image/")):
        fail("Use a supported file format.")
    if not data or len(data)>MAX_BYTES:
        fail("Upload a file up to 20 MB.")
    if media.startswith("image/"):
        try:
            with Image.open(io.BytesIO(data)) as image:
                if image.width*image.height>35_000_000 or Image.MIME.get(image.format)!=media:
                    fail("The image type or size is unsupported.")
                image.verify()
        except (UnidentifiedImageError, OSError, Image.DecompressionBombError, SyntaxError, ValueError):
            fail("This file is not a valid image.")
    return media

def remote(key):
    return f"{SUPABASE}/storage/v1/object/{quote(BUCKET,safe='')}/{quote(PROJECT+'/'+key,safe='/')}"

def headers():
    return {"apikey":SERVICE,"Authorization":f"Bearer {SERVICE}"}

def put(key,data,media):
    if DEMO:
        directory=DATA/"files"
        directory.mkdir(parents=True, exist_ok=True)
        (directory/key).write_bytes(data)
    else:
        response=httpx.post(remote(key),headers={**headers(),"Content-Type":media,"x-upsert":"true"},content=data,timeout=60)
        if not response.is_success:
            fail("Private storage could not save this file.",502)

def get(key):
    if DEMO:
        try:
            return (DATA/"files"/key).read_bytes()
        except FileNotFoundError:
            fail("The original is unavailable.",404)
    response=httpx.get(remote(key),headers=headers(),timeout=60)
    if not response.is_success:
        fail("The original is unavailable.",404)
    return response.content
