"""Deterministic engineering calculations. All masses are as-supplied unless noted."""
from itertools import product, combinations
from math import comb, pi
from random import Random

import numpy as np

from .domain import number, fail

def qty(value,label,minimum=0):
    result=number(value,label)
    if result<minimum:
        fail(f"{label} must be at least {minimum}.")
    return result

def ratio(value,label):
    result=qty(value,label)
    if result>1:
        fail(f"{label} must be a fraction from 0 to 1.")
    return result

def geometry_volume(item):
    count=qty(item["count"],"Specimen count",1)
    if count!=int(count):
        fail("Use a whole specimen count.")
    a=number(item["a"],"Dimension A (mm)",True)
    b=number(item.get("b") or a,"Dimension B (mm)",True)
    if item["shape"]=="Cylinder":
        volume=pi*(a/2)**2*b
    elif item["shape"]=="Cube":
        volume=a**3
    else:
        c=number(item["c"],"Dimension C (mm)",True)
        volume=a*b*c
    return count*volume/1e9

def mix(data):
    lines=data.get("lines",[])
    if not lines:
        fail("Add at least one material.")
    reference=number(data.get("reference"),"Reference volume (m³)",True)
    if data.get("specimens"):
        target=sum(geometry_volume(item) for item in data["specimens"])
    else:
        target=number(data.get("target"),"Target volume (m³)",True)
    target*=1+qty(data.get("waste",0),"Wastage (%)")/100
    batches=qty(data.get("batches",1),"Batch count",1)
    if batches!=int(batches):
        fail("Use a whole batch count.")
    factor=target/reference
    result=[]
    water_delta,water_product,oxide_na,oxide_si,solid_volume=0,0,0,0,0
    warnings=[]
    water_unknown,chem_unknown,density_unknown=False,False,False
    for line in lines:
        mass=qty(line.get("mass"),f"{line.get('name','Material')} mass")*factor
        category=line["category"]
        row={"name":line["name"],"category":category,"referenceMass":mass/factor,"totalKg":mass,"kgPerBatch":mass/batches,"kgPerM3":mass/target}
        if category=="Aggregate" and (line.get("moisture") not in (None,"") or line.get("absorption") not in (None,"")):
            if line.get("moisture") in (None,"") or line.get("absorption") in (None,""):
                fail("Provide both dry-basis moisture and absorption for SSD correction.")
            moisture=ratio(line["moisture"],"Moisture")
            absorption=ratio(line["absorption"],"Absorption")
            dry=mass/(1+absorption)
            row.update(wetKg=dry*(1+moisture),freeWaterKg=dry*(moisture-absorption))
            water_delta+=row["freeWaterKg"]
        if line.get("density") not in (None,""):
            solid_volume+=mass/number(line["density"],"Density (kg/m³)",True)
        elif mass:
            density_unknown=True
        if category=="Activator":
            if line.get("water") in (None,""):
                water_unknown=True
            else:
                water_product+=mass*ratio(line["water"],"Activator water")
            if line.get("na") in (None,"") or line.get("si") in (None,""):
                chem_unknown=True
            else:
                na,si=ratio(line["na"],"Na₂O equivalent"),ratio(line["si"],"SiO₂")
                if na+si>1:
                    fail("The reported activator oxide fractions exceed the product mass.")
                oxide_na+=mass*na
                oxide_si+=mass*si
        result.append(row)
    target_water=qty(data.get("addedWater",0),"Reference added water (kg)")*factor
    adjusted_water=target_water-water_delta
    if adjusted_water<0:
        warnings.append("Aggregate free water exceeds the planned added water. Revisit the water target before casting.")
    if water_unknown:
        warnings.append("At least one activator water fraction is missing. Total effective water is unavailable.")
    if chem_unknown:
        warnings.append("Activator oxide accounting requires the as-supplied SiO₂ and Na₂O-equivalent fractions.")
    if density_unknown:
        warnings.append("Absolute volume requires a density on the same basis for each material.")
    binder=sum(row["totalKg"] for row in result if row["category"]=="Binder")
    activator=sum(row["totalKg"] for row in result if row["category"]=="Activator")
    count=sum(float(item["count"]) for item in data.get("specimens",[]))
    for row in result:
        row["weighKgPerBatch"]=row.get("wetKg",row["totalKg"])/batches
        row["gramsPerSpecimenIncludingWaste"]=row["totalKg"]*1000/count if count else None
        row["binderPercent"]=100*row["totalKg"]/binder if binder else None
    chemistry=None if chem_unknown or not activator else {
        "na2oEquivalentKg":oxide_na,"siO2Kg":oxide_si,
        "modulus":(oxide_si/60.0843)/(oxide_na/61.9789) if oxide_na else None,
    }
    return {"method":"absolute-volume and SSD mass balance/v1","targetM3":target,"scaleFactor":factor,"batches":batches,"lines":result,"binderKg":binder,"activatorKg":activator,"activatorBinderMassRatio":activator/binder if binder else None,"absoluteVolumeM3":None if density_unknown else solid_volume+target_water/1000,"plannedAddedWaterKg":target_water,"correctedAddedWaterKg":adjusted_water if adjusted_water>=0 else None,"effectiveWaterKg":None if water_unknown or adjusted_water<0 else water_product+target_water,"chemistry":chemistry,"warnings":warnings,"basis":["Reference masses correspond to the stated reference volume.","Aggregate masses with corrections are SSD. Moisture and absorption are fractions of oven-dry mass.","Absolute volume uses the entered material densities, separately added water at 1000 kg/m³ and no allowance for entrained air.","Oxides represent supplied activator equivalents. The calculation does not estimate reactive precursor fractions.","Enter added water separately. Avoid double counting it on the material list.","NIST Chemistry WebBook atomic formula weights and RILEM TC 247-DTA mix design are methodological references."]}

def hydroxide(data):
    molarity=number(data.get("molarity"),"Target molarity (mol/L)",True)
    volume=number(data.get("litres"),"Final solution volume (L)",True)
    purity=ratio(data.get("purity"),"Reagent purity")
    if not purity:
        fail("Reagent purity must be positive.")
    moles=molarity*volume
    pure=moles*39.997/1000
    density=data.get("density")
    return {"method":"NaOH purity and solution accounting/v1","moles":moles,"pureNaOHKg":pure,"reagentKg":pure/purity,"na2oEquivalentKg":moles/2*61.9789/1000,"solutionKg":volume*number(density,"Solution density (kg/L)",True) if density not in (None,"") else None,"basis":["Mass of pure NaOH = molarity × final litres × molar mass.","Solution mass is available only with a density supplied for the stated concentration and conditions."]}

def activator(data):
    keys=("si","na","solids","water")
    old,new=({key:ratio(data[role].get(key),role+" "+key) for key in keys} for role in ("baseline","candidate"))
    for fractions in (old,new):
        if fractions["si"]+fractions["na"]>fractions["solids"]+1e-9 or fractions["solids"]+fractions["water"]>1+1e-9:
            fail("The supplied fractions are incompatible on an as-supplied basis.")
    mass=number(data.get("mass"),"Baseline product mass (kg)",True)
    objective=data.get("objective")
    if objective not in (*keys,"modulus"):
        fail("Choose a substitution objective.")
    fixed_na=qty(data.get("fixedNa",0),"Na₂O-equivalent from other activators")
    fixed_si=qty(data.get("fixedSi",0),"SiO₂ from other activators")
    if objective=="modulus":
        if not fixed_na+mass*old["na"]:
            fail("The baseline activator has zero Na₂O equivalent.")
        target=(fixed_si+mass*old["si"])/(fixed_na+mass*old["na"])
        slope=new["si"]-target*new["na"]
        intercept=target*fixed_na-fixed_si
        if abs(slope)<1e-12:
            fail("The selected target does not define a unique positive substitution mass.")
        new_mass=intercept/slope
    else:
        if new[objective]<=0 or old[objective]<=0:
            fail("Both products need a positive contribution for the selected objective.")
        new_mass=mass*old[objective]/new[objective]
    if new_mass<=0:
        fail("No positive candidate mass reaches the specified target within this one-product substitution.")
    totals=[]
    for key in keys:
        totals.append({"quantity":key,"baselineKg":mass*old[key],"candidateKg":new_mass*new[key],"differenceKg":new_mass*new[key]-mass*old[key]})
    def modulus(row,m):
        denom=fixed_na+m*row["na"]
        return ((fixed_si+m*row["si"])/60.0843)/(denom/61.9789) if denom else None
    return {"method":"single-product substitution/v1","candidateMassKg":new_mass,"target":objective,"baselineModulus":modulus(old,mass),"candidateModulus":modulus(new,new_mass),"balances":totals,"basis":["Fractions come from the exact manufacturer's products and are as supplied.","Only the selected target is enforced. Examine the balances for the remaining quantities.","Chemical equivalence requires a separate performance comparison."],"warnings":["Use measured densities and physical form when preparing and comparing the lab solutions."]}

def compositions(parts,total):
    if parts==1:
        yield (total,)
        return
    for value in range(total+1):
        for rest in compositions(parts-1,total-value):
            yield (value,*rest)

def design(data):
    factors=data.get("factors",[])
    keys=[item["name"].strip() for item in factors]
    method=data.get("method","Full factorial")
    count=len(keys)
    cap=int(qty(data.get("maxRuns",100),"Run limit",1))
    if not 1<=count<=8 or not all(keys) or len(set(keys))!=count or cap>500:
        fail("Use 1–8 distinct named factors and a maximum of 500 runs.")
    warnings=[]
    plan=[]
    def actual(row):
        result={}
        for index,(item,x) in enumerate(zip(factors,row)):
            levels=item["levels"]
            if len(levels)!=2:
                fail("This design needs two quantitative limits per factor.")
            low,high=(number(level,"Factor limit") for level in levels)
            if high<=low:
                fail("Each upper factor limit must exceed its lower limit.")
            result[keys[index]]=(high+low)/2+float(x)*(high-low)/2
        return result
    if method in {"Full factorial","D-optimal"}:
        levels=[item["levels"] for item in factors]
        size=int(np.prod([len(item) for item in levels]))
        if not size or any(len(set(item))<2 for item in levels) or size>50000 or (method=="Full factorial" and size>cap):
            fail("The factor space is empty, exceeds the run limit, or repeats levels.")
        candidates=list(product(*levels))
        if method=="D-optimal":
            try:
                x=np.asarray(candidates,dtype=float)
            except ValueError:
                fail("D-optimal candidate factors must be quantitative in this implementation.")
            x=(x-x.mean(axis=0))/x.std(axis=0)
            model=np.column_stack((np.ones(len(x)),x))
            n=int(qty(data.get("optimalRuns",min(cap,len(x))),"D-optimal runs",count+1))
            if n>min(cap,len(x)):
                fail("The requested number of D-optimal runs exceeds the candidate set or run limit.")
            selected=[]
            information=np.eye(model.shape[1])*1e-9
            for _ in range(n):
                gains=np.einsum("ij,jk,ik->i",model,np.linalg.inv(information),model)
                gains[selected]=-np.inf
                candidate=int(np.argmax(gains))
                selected.append(candidate)
                information+=np.outer(model[candidate],model[candidate])
            if np.linalg.matrix_rank(model[selected])<model.shape[1]:
                fail("The chosen candidate space cannot support a full-rank main-effects design.")
            candidates=[candidates[i] for i in selected]
            warnings.append("D-optimal candidate selection uses a greedy main-effects criterion. Inspect aliases and validate the selected matrix independently.")
        plan=[dict(zip(keys,row)) for row in candidates]
    elif method in {"CCD","Box–Behnken","Fractional factorial"}:
        from pyDOE3 import bbdesign, ccdesign, fracfact
        centres=min(20,int(qty(data.get("centers",3),"Centre replicates",1)))
        if method=="CCD":
            if count<2 or 2**count+2*count+centres>cap:
                fail("This central composite design exceeds the run limit or needs more factors.")
            coded=ccdesign(count,center=(centres,0),face="ccf")
        elif method=="Box–Behnken":
            if count<3 or 4*comb(count,2)+centres>cap:
                fail("Box–Behnken needs at least three factors and an adequate run budget.")
            coded=bbdesign(count,center=centres)
        else:
            generator=str(data.get("generator","")).strip().lower()
            tokens=generator.split()
            if len(tokens)!=count or any(not token.lstrip("+-").isalpha() or not token.isascii() for token in tokens):
                fail("Enter one generator term per factor, for example a b c abc.")
            coded=fracfact(generator)
            warnings.append("Effects may be aliased. Review the defining relation before interpreting responses.")
        plan=[actual(row) for row in coded]
    elif method in {"Mixture lattice","Mixture–process","Custom matrix"}:
        if method=="Custom matrix":
            lengths={len(item["levels"]) for item in factors}
            if len(lengths)!=1 or not 1<=next(iter(lengths))<=cap:
                fail("For a custom matrix, each factor column needs the same number of entered levels.")
            plan=[dict(zip(keys,row)) for row in zip(*(item["levels"] for item in factors))]
        else:
            mixture=[item for item in factors if method=="Mixture lattice" or item.get("role")=="Blend share"]
            process=[item for item in factors if item not in mixture]
            parts=len(mixture)
            if parts<2 or (method=="Mixture–process" and not process):
                fail("Specify at least two blend shares and, for a combined design, at least one process factor.")
            degree=int(qty(data.get("degree",3),"Lattice degree",1))
            if degree>30 or comb(degree+parts-1,parts-1)>50000:
                fail("Reduce the lattice degree or factor count.")
            for row in compositions(parts,degree):
                values=[x/degree for x in row]
                if all(item["levels"] and float(item["levels"][0])<=value<=float(item["levels"][-1]) for item,value in zip(mixture,values)):
                    for process_levels in product(*(item["levels"] for item in process)):
                        plan.append(dict(zip([item["name"] for item in mixture+process],[*values,*process_levels])))
                        if len(plan)>cap:
                            fail("The feasible design exceeds the run budget.")
            warnings.append("Blend shares sum to one. Use a scientifically justified mixture or mixture–process model for inference.")
    else:
        fail("Choose a supported experimental design.")
    reps=int(qty(data.get("replicates",1),"Independent batch replicates",1))
    specimens=int(qty(data.get("specimens",3),"Specimens per batch",1))
    if not plan or len(plan)*reps>cap:
        fail("The feasible design and independent replicates do not fit the run budget.")
    blocks=[item.strip() for item in str(data.get("blocks","")).split(",") if item.strip()] or ["All runs"]
    if len(set(blocks))!=len(blocks):
        fail("Use distinct block labels.")
    control=int(qty(data.get("controlRun",0),"Control standard run"))
    if control>len(plan):
        fail("The control must refer to a row in the standard run order.")
    runs=[{"standard":index+1,"factorValues":values,"batchReplicate":rep+1,"block":blocks[rep%len(blocks)],"plannedSpecimens":specimens,"control":control==index+1} for index,values in enumerate(plan) for rep in range(reps)]
    seed=int(number(data.get("seed",42),"Random seed"))
    rng=Random(seed)
    randomised=[]
    for block in blocks:
        selected=[row for row in runs if row["block"]==block]
        rng.shuffle(selected)
        randomised.extend(selected)
    for index,run in enumerate(randomised,1):
        run["order"]=index
    return {"method":method,"seed":seed,"factorNames":keys,"runs":randomised,"batchCount":len(randomised),"specimenCount":len(randomised)*specimens,"estimatedBatchHours":len(randomised)*qty(data["minutesPerBatch"],"Minutes per batch")/60 if data.get("minutesPerBatch") not in (None,"") else None,"estimatedMaterialsKg":len(randomised)*qty(data["kgPerBatch"],"Estimated material kg per batch") if data.get("kgPerBatch") not in (None,"") else None,"warnings":warnings,"basis":["Replicates are separately prepared batches.","Scheduling uses seeded randomisation within blocks. Verify assignments before finalising.","Run generation is a proposal. Researcher approval is needed before batch planning."]}

def sustainability(data):
    total_cost=0
    total_carbon=0
    unknown_cost,unknown_carbon=[],[]
    results=[]
    currency=str(data.get("currency","")).strip()
    boundary=str(data.get("boundary","")).strip()
    if not currency or not boundary or not data.get("lines"):
        fail("Enter a currency, system boundary and material or process inventory.")
    volume=number(data.get("volume"),"Batch volume (m³)",True)
    for row in data["lines"]:
        name=str(row["name"])
        amount=qty(row["amount"],name+" quantity")
        if not all(str(row.get(key,"")).strip() for key in ("unit","source","region","date")):
            fail("Each inventory row needs a matching factor unit, source, region and date.")
        cost=qty(row["cost"],"Unit cost")*amount if row.get("cost") not in (None,"") else None
        carbon=qty(row["carbon"],"Carbon factor")*amount if row.get("carbon") not in (None,"") else None
        if cost is None: unknown_cost.append(name)
        else: total_cost+=cost
        if carbon is None: unknown_carbon.append(name)
        else: total_carbon+=carbon
        results.append({"name":name,"amount":amount,"unit":row["unit"],"cost":cost,"kgCo2e":carbon,"source":row["source"],"region":row["region"],"date":row["date"],"uncertainty":row.get("uncertainty")})
    return {"method":"sourced inventory aggregation/v1","boundary":boundary,"currency":currency,"lines":results,"documentedBatchCost":total_cost,"documentedBatchKgCo2e":total_carbon,"costPerM3":total_cost/volume if not unknown_cost else None,"kgCo2ePerM3":total_carbon/volume if not unknown_carbon else None,"missingCost":unknown_cost,"missingCarbon":unknown_carbon,"basis":["Compare only assessments with the same functional unit and boundary.","An incomplete inventory cannot support a complete cost or environmental claim."]}

def pareto(data):
    rows=data.get("candidates",[])
    objectives=data.get("objectives",[])
    if not 2<=len(rows)<=500 or not 2<=len(objectives)<=8:
        fail("Enter two or more comparable candidates and two to eight objectives.")
    signed=[]
    weights=[]
    keys=[item["name"] for item in objectives]
    if len(set(keys))!=len(keys):
        fail("Objective names must be distinct.")
    for item in objectives:
        if item.get("goal") not in {"min","max"}:
            fail("Choose min or max for each objective.")
        weights.append(qty(item.get("weight",1),"Objective weight"))
    if sum(weights)==0:
        fail("At least one objective weight must be positive.")
    for row in rows:
        vector=[number(row["values"][item["name"]],item["name"]) for item in objectives]
        if any((item.get("min") not in ("",None) and value<number(item["min"],"Lower bound")) or (item.get("max") not in ("",None) and value>number(item["max"],"Upper bound")) for item,value in zip(objectives,vector)):
            continue
        signed.append((row,np.asarray([value*(1 if item["goal"]=="max" else -1) for item,value in zip(objectives,vector)])))
    if not signed:
        fail("No candidate meets the constraints.")
    points=np.asarray([item[1] for item in signed])
    spans=np.ptp(points,axis=0)
    normalized=(points-points.min(axis=0))/np.where(spans>0,spans,1)
    scores=normalized@np.asarray(weights)/sum(weights)
    result=[]
    for index,(row,point) in enumerate(signed):
        if not any(np.all(other>=point) and np.any(other>point) for other in points):
            result.append({**row,"weightedScore":float(scores[index])})
    result.sort(key=lambda item:item["weightedScore"],reverse=True)
    return {"method":"constrained Pareto ranking/v1","pareto":result,"feasibleCount":len(signed),"excludedCount":len(rows)-len(signed),"objectives":objectives,"basis":["Ranking uses the supplied candidate responses and weighted min–max scores over feasible candidates.","Record uncertainty separately. Predicted responses require new confirmation batches."]}

TOOLS={"mix":mix,"hydroxide":hydroxide,"activator":activator,"doe":design,"sustainability":sustainability,"optimise":pareto}
