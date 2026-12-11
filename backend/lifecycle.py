"""Validation and provenance for physical laboratory operations."""

from datetime import time

from .domain import date_value, event, fail, need, number, version
from .records import SUPPORTED_EVIDENCE, run_key

SESSION_STATES = {"Scheduled","Rescheduled","Preparation","Casting","In progress","Complete","Cancelled"}
BATCH_STATES = {"Planned","In preparation","Cast","Cancelled"}
SPECIMEN_STATES = {"Planned","Cast","Demoulded","Curing","Ready for testing","Tested","Damaged","Excluded"}


def quantities(rows, state):
    if not isinstance(rows,list) or len(rows)>100:
        fail("Provide a list of up to 100 material quantities.")
    result=[]
    for item in rows:
        if not isinstance(item,dict):
            fail("Each material quantity needs a name, value and unit.")
        name=str(item.get("material","")).strip()
        unit=item.get("unit")
        if not name or unit not in {"kg","g","L","mL"}:
            fail("Enter a material and choose kg, g, L or mL.")
        value=number(item.get("value"),"Material quantity")
        if value<0:
            fail("Material quantities cannot be negative.")
        lot_id=item.get("lotId")
        result.append({"material":name,"value":value,"unit":unit,"lotId":lot_id or None,
                       "lotRevision":need(state,"lots",lot_id)["revision"] if lot_id else None})
    return result


def verify_links(state, items, allowed):
    if not isinstance(items,list) or len(items)>40:
        fail("Choose up to 40 related records.")
    links=[]
    for item in items:
        if not isinstance(item,dict) or item.get("kind") not in allowed or not isinstance(item.get("id"),str):
            fail("Choose a supported related record.")
        need(state,item["kind"],item["id"])
        link={"kind":item["kind"],"id":item["id"]}
        if link not in links:
            links.append(link)
    return links


def validate(state,kind,values,previous,data,reason):
    if kind=="sessions":
        status=values.get("status","Scheduled")
        if status not in SESSION_STATES:
            fail("Choose a valid casting status.")
        if status in {"Cancelled","Rescheduled"} and not str(values.get("deviation") or reason).strip():
            fail("Record why this casting session was cancelled or rescheduled.")
        if values.get("actualDate"):
            date_value(values["actualDate"],"Actual casting date")
    if kind=="batches":
        design=need(state,"designs",values["designId"])
        session=need(state,"sessions",values["sessionId"])
        status=values.setdefault("status","Planned")
        if status not in BATCH_STATES:
            fail("Choose a valid batch status.")
        if status in {"In preparation","Cast"} and session.get("status")=="Cancelled":
            fail("Choose an active casting session.")
        if values.get("doePlanId") or values.get("doeOrder"):
            if not values.get("doePlanId") or not values.get("doeOrder") or design.get("doePlanId")!=values["doePlanId"]:
                fail("The selected formulation must belong to the parent DOE run.")
            run=need(state,"runs",run_key(values["doePlanId"],values["doeOrder"]))
            if values.get("sourceFile"):
                need(state,"files",values["sourceFile"])
            if previous is None and run.get("disposition"):
                fail("Reopen the DOE run before assigning a batch.",409)
            if any(row["id"]!=(previous or {}).get("id") and row.get("runKey")==run["id"] for row in state["batches"]):
                fail("This DOE run already has an independent batch.",409)
            values["runKey"]=run["id"]
        for key in ("plannedAmounts","actualAmounts"):
            if key in data:
                values[key]=quantities(data[key],state)
        target = (values.get("targetStrength"), values.get("targetStrengthAge"), values.get("targetStrengthBasis"))
        if any(item not in (None, "") for item in target):
            strength = number(target[0], "Target compressive strength (MPa)", True)
            age = number(target[1], "Target testing age (days)", True)
            basis = str(target[2] or "").strip()
            if not age.is_integer() or not basis:
                fail("Enter a whole testing age and document the strength target source.")
            values.update(targetStrength=strength, targetStrengthAge=int(age), targetStrengthBasis=basis)
        if values.get("mixCalculationId") and need(state,"calculations",values["mixCalculationId"])["tool"]!="mix":
            fail("Choose a saved mix calculation.")
        values["lotRevisions"].update({item["lotId"]:item["lotRevision"] for item in values.get("actualAmounts",[]) if item["lotId"]})
        if values.get("yieldLitres") not in (None,""):
            values["yieldLitres"]=number(values["yieldLitres"],"Yield (L)",True)
        if status=="Cast":
            if not values.get("actualDate"):
                fail("Enter the actual casting date before marking the batch cast.")
            date_value(values["actualDate"],"Actual batch casting date")
            if not (values.get("actualAmounts") or str(values.get("actual","")).strip()):
                fail("Record weighed quantities before marking this batch cast.")
        if status=="Cancelled" and not str(values.get("deviation") or reason).strip():
            fail("Record the reason for cancelling the batch.")
        if status=="Cancelled" and previous and any(item["batchId"]==previous["id"] and item.get("status") not in {"Planned","Excluded"} for item in state["specimens"]):
            fail("This batch has active physical specimens. Record a deviation and handle their individual disposition.")
        if previous and previous.get("actualDate")!=values.get("actualDate"):
            if any(test["batchId"]==previous["id"] and test.get("testDate") for test in state["tests"]):
                fail("Actual casting date is pinned once dated tests exist.",409)
    if kind=="specimens":
        status=values.setdefault("status","Planned")
        if status not in SPECIMEN_STATES:
            fail("Choose a valid specimen status.")
        if status in {"Damaged","Excluded"} and not str(values.get("condition") or reason).strip():
            fail("Document why the specimen was damaged or excluded.")
        if values.get("demouldedOn"):
            batch=need(state,"batches",values["batchId"])
            origin=batch.get("actualDate") or need(state,"sessions",batch["sessionId"])["date"]
            if date_value(values["demouldedOn"],"Demoulding date")<date_value(origin,"Casting date"):
                fail("Demoulding date cannot precede casting.")
    if kind=="curingEvents":
        specimen=need(state,"specimens",values["specimenId"])
        batch=need(state,"batches",specimen["batchId"])
        if specimen.get("status") in {"Damaged","Excluded"}:
            fail("Review the specimen disposition before adding a curing event.",409)
        start=date_value(values["startDate"],"Curing start")
        origin=batch.get("actualDate") or need(state,"sessions",batch["sessionId"])["date"]
        if start<date_value(origin,"Casting date"):
            fail("Curing start cannot precede casting.")
        if values.get("endDate") and date_value(values["endDate"],"Curing end")<start:
            fail("Curing end cannot precede curing start.")
        if values.get("fileId"):
            photo=need(state,"files",values["fileId"])
            if (photo["purpose"]!="photo" or photo["target"]!=batch["sessionId"]
                    or photo.get("batch") not in (None,"",batch["id"])
                    or photo.get("specimen") not in (None,"",specimen["id"])):
                fail("Choose a curing photograph from this specimen’s casting record.")
        for key,label in (("temperature","Temperature (°C)"),("humidity","Relative humidity (%)")):
            if values.get(key) not in ("",None):
                values[key]=number(values[key],label)
        if isinstance(values.get("humidity"),(int,float)) and not 0<=values["humidity"]<=100:
            fail("Enter relative humidity between 0 and 100%.")
    if kind in {"evidence","research"} and ("links" in data or "links" in values):
        values["links"]=verify_links(state,values.get("links",[]),SUPPORTED_EVIDENCE)
    if kind=="research":
        if values.get("due"):
            date_value(values["due"],"Journal entry date")
        if values.get("observedAt"):
            try:
                time.fromisoformat(values["observedAt"])
            except (TypeError,ValueError):
                fail("Enter a valid journal entry time.")
    if kind=="evidence" and "tags" in data:
        tags=data["tags"]
        if not isinstance(tags,list) or len(tags)>20 or any(not isinstance(tag,str) or len(tag)>60 for tag in tags):
            fail("Enter up to 20 short tags.")
        values["tags"]=list(dict.fromkeys(tag.strip() for tag in tags if tag.strip()))


def mark_related(state,kind,result,actor):
    if kind=="curingEvents":
        specimen=need(state,"specimens",result["specimenId"])
        old=specimen.get("status","Planned")
        status="Curing"
        if not result.get("endDate") and old in {"Planned","Cast","Demoulded"}:
            _mark(state,specimen,status,actor,"Curing event recorded")
    if kind=="tests" and result.get("status")=="Recorded" and result.get("specimenId"):
        specimen=need(state,"specimens",result["specimenId"])
        if specimen.get("status") not in {"Damaged","Excluded","Tested"}:
            _mark(state,specimen,"Tested",actor,"Laboratory result recorded")


def _mark(state,row,status,actor,reason):
    values={key:value for key,value in row.items() if key not in {"id","revision","history","changed","actor","reason"}}
    changed=version(state,"specimens",row,{**values,"status":status},actor,reason)
    event(state,actor,"specimens",row["id"],f"{row['label']} moved to {status.lower()}",revision=changed["revision"])
