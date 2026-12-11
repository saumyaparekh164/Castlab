import json
import time
from uuid import uuid4

from . import files
from .domain import actor_details, event, need, now
from .science import analyse, parse_designs
from .store import DATABASE_URL, PROJECT, connect, initialize, members, read, save, sql

def process_one(id=None):
    clock = time.time()
    with connect() as conn:
        conn.execute(sql("UPDATE lab_jobs SET status='Failed',result=? WHERE project=? AND status='Running' AND lease<? AND attempts>=3"),(json.dumps({"error":"The worker could not finish after three attempts."}),PROJECT,clock))
        suffix=" FOR UPDATE SKIP LOCKED" if DATABASE_URL else ""
        selection="SELECT id,actor,kind,payload,attempts FROM lab_jobs WHERE project=? AND (status='Queued' OR (status='Running' AND lease<?)) AND attempts<3"
        args=(PROJECT,clock)
        if id:
            selection+=" AND id=?"
            args+=(id,)
        row=conn.execute(sql(selection+" ORDER BY lease LIMIT 1"+suffix),args).fetchone()
        if row is None:
            return False
        id,actor,kind,payload,attempts=row
        attempt=attempts+1
        conn.execute(sql("UPDATE lab_jobs SET status='Running',lease=?,attempts=? WHERE id=?"),(clock+180,attempt,id))
    payload=json.loads(payload)
    state_result=None
    try:
        if kind=="native-doe":
            from .design_expert import parse_design_expert
            result=parse_design_expert(files.get(payload["sha256"]))
        elif kind=="import":
            result=parse_designs(files.get(payload["sha256"]),payload["name"])
        elif kind=="document":
            from .documents import extract
            result=extract(files.get(payload["sha256"]),payload["name"])
        else:
            with connect() as conn:
                dataset=need(read(conn),"datasets",payload["datasetId"])
            result=analyse(dataset["rows"],payload)
            state_result={**result,"id":id,"name":payload["response"]+" · "+str(payload["age"])+" d","config":payload,"datasetId":dataset["id"],"datasetRevision":dataset["revision"],"changed":now(),"revision":1,"history":[]}
        status="Complete"
    except ValueError as error:
        status,result="Failed",{"error":str(error)}
    except Exception:
        status,result="Failed",{"error":"The job could not process its input. Verify the file or analysis settings."}
    with connect() as conn:
        current=conn.execute(sql("SELECT attempts,status FROM lab_jobs WHERE id=?"+(" FOR UPDATE" if DATABASE_URL else "")),(id,)).fetchone()
        if current!=(attempt,"Running"):
            return True
        if state_result:
            state=read(conn,lock=True)
            author=next((member for member in members(conn) if member["email"]==actor),{"name":actor,"email":actor})
            state_result.update(actor_details(author))
            state["analyses"].append(state_result)
            event(state,author,"analyses",id,"Completed "+state_result["name"])
            save(conn,state)
        conn.execute(sql("UPDATE lab_jobs SET status=?,result=? WHERE id=?"),(status,json.dumps(result,allow_nan=False),id))
    return True

if __name__=="__main__":
    initialize()
    while True:
        if not process_one():
            time.sleep(2)
