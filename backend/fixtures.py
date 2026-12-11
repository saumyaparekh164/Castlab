from datetime import datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from datetime import timezone

TEAM = [
    {"email":"owner@demo.invalid","name":"Saumya Parekh"},
    {"email":"ra1@demo.invalid","name":"Research Assistant 1"},
    {"email":"ra2@demo.invalid","name":"Research Assistant 2"},
    {"email":"reviewer@demo.invalid","name":"Supervisor"},
]

def initial(demo):
    data = {key: [] for key in ("designs","sessions","batches","specimens","tests","files","lots","protocols","datasets","activity","comments","analyses","cracks","predictions","calculations","doePlans","evidence","research","acknowledgements","instruments","testTemplates")}
    data["settings"] = {"fields":[{"name":"Chitosan dosage","unit":"% of dry precursor mass"},{"name":"Activator / binder","unit":"mass ratio"}]}
    if not demo:
        return data
    try:
        today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
    except ZoneInfoNotFoundError:
        today = (datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)).date()
    date = lambda offset: (today + timedelta(days=offset)).isoformat()
    demo_meta = {"revision":1,"actor":"Saumya Parekh","history":[]}
    def row(id, **fields):
        return dict(demo_meta, id=id, **fields)
    data["protocols"] = [row("p-demo", name="Trial casting protocol", objective="Record mix handling and compare the scheduled strength readings.", ages="7, 28", method="Demonstration protocol", verified=False)]
    data["lots"] = [row("l-demo",name="Ground granulated blast-furnace slag", code="GGBS-DEMO",supplier="Demonstration material", notes="Illustrative only")]
    for index, name in enumerate(("Pilot reference", "Chitosan trial A", "Chitosan trial B"), 1):
        data["designs"].append(row(f"d{index}", name=name, code=f"CG-{index:02}", source="DOE", runId=str(index), fields={"Chitosan dosage":{"value":str((index-1)*0.25),"unit":"% binder"}}, notes="", protocolId="p-demo"))
    data["sessions"] = [
        row("s-next", name="Pilot batch casting", date=date(2), time="09:30", location="Materials Laboratory", status="Scheduled", notes="Prepare moulds and confirm the material lots before mixing.", assignees=["owner@demo.invalid","ra1@demo.invalid","ra2@demo.invalid"]),
        row("s-old", name="Trial specimens cast", date=date(-7), time="10:00", location="Materials Laboratory", status="Complete", notes="Pilot cast and specimen labelling.", assignees=["owner@demo.invalid","ra1@demo.invalid"]),
        row("s-later", name="Follow-up casting", date=date(7), time="10:00", location="Materials Laboratory", status="Scheduled", notes="", assignees=["ra2@demo.invalid"]),
    ]
    for index, session in enumerate(("s-next","s-next","s-old","s-later"), 1):
        design = data["designs"][(index-1)%3]
        data["batches"].append(row(f"b{index}", sessionId=session, designId=design["id"], designRevision=1, label=f"B-{index:03}", planned="6 cubes", actual="6 cubes" if index==3 else "", notes="", curing="Ambient", lots=["l-demo"], specimenCount=6))
    for index in range(1, 4):
        specimen = f"demo-specimen-{index}"
        data["specimens"].append(row(specimen, batchId="b3", label=f"CG-03-C{index:02}", geometry="Cube", curing="Ambient"))
        data["tests"].append(row(f"t{index}", specimenId=specimen, batchId="b3", name="Compressive strength", plannedAge=7, plannedDate=date(index-1), status="Planned", unit="MPa"))
    return data
