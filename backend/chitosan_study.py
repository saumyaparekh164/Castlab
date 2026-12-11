"""Proposed pilot study for the zero-clinker chitosan research project."""

from decimal import Decimal, InvalidOperation
from random import Random
from xml.etree import ElementTree as ET

from .design_expert import DEX_DOCTYPE, native_plan, parse_design_expert

DOSE = "Chitosan dosage"
DOSE_UNIT = "% of dry precursor mass"
TITLE = "Zero-clinker chitosan concrete pilot"
RESPONSES = (
    ("Slump", "mm"),
    ("Compressive strength at 28 days", "MPa"),
    ("Crack closure after 28 days of healing", "%"),
    ("Water-flow recovery after 28 days of healing", "%"),
)
PURPOSE = "Compare chitosan dose groups against a zero-chitosan alkali-activated concrete control."
CONDITIONS = (
    "Keep the clinker-free precursor blend, alkali dose, silicate modulus, aggregate grading, effective water and curing regime fixed.",
    "Use a documented chitosan grade and dry solids content. Check dispersion and setting in the actual activator first.",
    "The zero-dose run uses the same base matrix. If a carrier is used, account for its water and chemistry. Include a carrier-matched zero-dose control.",
    "Mix all dose groups independently in each casting-day block. Randomise their order. Cubes and crack specimens from a batch are subsamples.",
    "Crack specimens at a fixed age using the approved geometry and initial-width window. Record calibrated baseline widths and matched points during healing.",
    "Measure surface closure and water-flow recovery separately. Compare uncracked companion strength and reserve matched specimens if the tests are incompatible.",
)


def doses_from(raw):
    if not isinstance(raw, str) or len(raw) > 100:
        raise ValueError("Enter three to six proposed dosage levels, separated by commas.")
    try:
        doses = [Decimal(token.strip()) for token in raw.split(",")]
    except InvalidOperation as error:
        raise ValueError("Enter numeric chitosan percentages separated by commas.") from error
    if not 3 <= len(doses) <= 6 or any(not dose.is_finite() or not 0 <= dose <= 100 or dose.as_tuple().exponent < -5 for dose in doses):
        raise ValueError("Use three to six finite percentages, with at most five decimal places.")
    if len(set(doses)) != len(doses) or Decimal(0) not in doses:
        raise ValueError("Use distinct dosages and include a 0% chitosan control.")
    return [format(dose.normalize(),"f") if dose else "0" for dose in sorted(doses)]


def pilot_xml(doses, blocks, seed):
    root = ET.Element("DEXXMLDoc", name=TITLE)
    info = ET.SubElement(root,"designInfo",studyType="Factorial",studySubType="Randomized",designType="Factorial",
                         noOfRuns=str(len(doses)*blocks),noOfFactors="1",noOfResponses=str(len(RESPONSES)))
    ET.SubElement(info,"designNotes").text = "\n".join((PURPOSE, "Proposed pilot. Confirm the factor window and laboratory methods before use.", *CONDITIONS))
    block_info = ET.SubElement(root,"blockInfo")
    for block in range(blocks):
        ET.SubElement(block_info,"block",code=str(block),name=f"Casting day {block+1}")
    factor = ET.SubElement(ET.SubElement(root,"factorInfo"),"factor",id="A",name=DOSE,unit=DOSE_UNIT,type="Categoric")
    levels=ET.SubElement(factor,"categoric",noOfLevels=str(len(doses)),contrasts="Nominal")
    for dose in doses:
        ET.SubElement(levels,"level",name=dose)
    ET.SubElement(root,"constraintInfo")
    response_info=ET.SubElement(root,"responseInfo")
    for index,(name,unit) in enumerate(RESPONSES,1):
        ET.SubElement(response_info,"response",id=str(index),name=name,unit=unit,type="Normal",format="General",modelBase="Factorial",stdDevSource="ANOVA",stdDev="Missing")
    columns = ET.SubElement(ET.SubElement(ET.SubElement(root,"guiState"),"designLayout"),"visibleColumns")
    for kind,id in [("stdorder",None),("runorder",None),("block",None),("factor","A"),*(("response",str(i)) for i in range(1,len(RESPONSES)+1))]:
        column=ET.SubElement(columns,"column",type=kind,**({"id":id} if id else {}))
        ET.SubElement(column,"width").text={"stdorder":"45","runorder":"45","block":"105","factor":"180","response":"240"}[kind]
    model=ET.SubElement(root,"designModel",terms="2")
    ET.SubElement(model,"designTerm",id="0",coef="1",term="Intercept")
    ET.SubElement(model,"designTerm",id="1",coef="1",term="A")
    random=Random(seed)
    order=0
    for block in range(blocks):
        assignments=list(enumerate(doses))
        random.shuffle(assignments)
        for index,dose in assignments:
            order+=1
            node=ET.SubElement(root,"run",stdNo=str(block*len(doses)+index+1),dsnId=str(index+2),runNo=str(order),
                               blockNo=str(block),blockName=f"Casting day {block+1}",pointId="11",pointName="Factorial",
                               buildPointId="5",buildPointName="NA",note="Zero chitosan control" if dose=="0" else "",rowStatus="Normal")
            ET.SubElement(node,"facActual",id="A").text=dose
            for response in range(1,len(RESPONSES)+1):
                ET.SubElement(node,"resVal",id=str(response)).text="Missing"
    for response in range(1,len(RESPONSES)+1):
        ET.SubElement(ET.SubElement(root,"responseModel",id=str(response)),"transform",id="0",name="None")
    ET.SubElement(root,"buildInfo",noOfReplicates=str(blocks),buildTime="0")
    ET.indent(root,space="")
    return (DEX_DOCTYPE+"\n"+ET.tostring(root,encoding="unicode")+"\n").encode("utf-8")


def pilot(inputs):
    doses=doses_from(inputs.get("doses"))
    blocks=inputs.get("blocks")
    seed=inputs.get("seed")
    cubes=inputs.get("strengthSpecimens")
    crack=inputs.get("healingSpecimens")
    flow=inputs.get("flowSpecimens")
    for value,low,high,message in (
            (blocks,2,8,"Choose two to eight independent casting days."),
            (seed,0,2147483647,"Enter a nonnegative whole-number randomisation seed."),
            (cubes,1,20,"Choose one to twenty strength specimens per batch."),
            (crack,1,20,"Choose one to twenty healing specimens per batch."),
            (flow,0,20,"Choose zero to twenty additional water-flow specimens per batch.")):
        if type(value) is not int or not low<=value<=high:
            raise ValueError(message)
    project=parse_design_expert(pilot_xml(doses,blocks,seed))
    selected=[run["order"] for run in project["runs"]]
    controls=[run["order"] for run in project["runs"] if run["factorValues"]["A"]=="0"]
    plan=native_plan(project,selected,controls,{},cubes+crack+flow)
    plan.update(studyPilot=True, seed=seed, method="Randomised complete-block chitosan dose pilot",
                strengthSpecimens=cubes*len(selected),healingSpecimens=crack*len(selected),
                separateFlowSpecimens=flow*len(selected),basis=list(CONDITIONS))
    return plan, {"doses":doses,"blocks":blocks,"seed":seed,"strengthSpecimens":cubes,"healingSpecimens":crack,
                  "flowSpecimens":flow,"factors":plan["factors"]}
