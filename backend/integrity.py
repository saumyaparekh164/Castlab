from collections import Counter

def checks(state):
    result=[]
    def add(key,severity,kind,row,text):
        result.append({"id":key+":"+row["id"],"severity":severity,"kind":kind,"target":row["id"],"message":text,"revision":row.get("revision",1)})
    tests=state["tests"]
    key=lambda row:(row.get("batchId"),row.get("specimenId"),row.get("name"),row.get("testDate"))
    counts=Counter(key(test) for test in tests if test["status"]=="Recorded")
    for row in tests:
        if row["status"]=="Recorded":
            if row.get("value") is None or not row.get("unit"):
                add("units","Calculation blocked","tests",row,"Recorded test lacks a value or unit.")
            if row.get("plannedAge") is not None and row.get("actualAge")!=row["plannedAge"]:
                add("age","Scientific warning","tests",row,"Actual age differs from planned age.")
            if counts[key(row)]>1:
                add("duplicate","Needs attention","tests",row,"Potential duplicate test measurement.")
            if not row.get("protocolId"):
                add("method","Needs attention","tests",row,"Recorded test has no pinned method.")
            instrument=next((item for item in state["instruments"] if item["id"]==row.get("instrumentId")),None)
            if instrument and instrument.get("validThrough") and row.get("testDate","")>instrument["validThrough"]:
                add("calibration","Scientific warning","tests",row,"The linked calibration expired before testing.")
    for row in state["batches"]:
        if row.get("actual") and not row.get("lots"):
            add("lots","Needs attention","batches",row,"Actual quantities have no linked material lots.")
    for row in state["predictions"]:
        if row.get("observed") is None:
            add("prediction","Validation required","predictions",row,"Prediction needs an independent confirmation result.")
    for row in state["evidence"]:
        if row.get("normalizedValue") not in (None,"") and not row.get("unit"):
            add("basis","Calculation blocked","evidence",row,"Extracted quantity has no confirmed unit.")
    for issue in result:
        issue["acknowledgement"]=next((item for item in reversed(state["acknowledgements"]) if item["issueId"]==issue["id"] and item["revision"]==issue["revision"]),None)
    return result
