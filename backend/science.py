import csv
import io
from collections import defaultdict
from itertools import combinations
from statistics import mean, stdev
from zipfile import ZipFile

import numpy as np
from openpyxl import load_workbook
from scipy import stats
from scipy.spatial import Delaunay, QhullError

def parse_designs(data, name):
    if name.lower().endswith(".xlsx"):
        with ZipFile(io.BytesIO(data)) as archive:
            if len(archive.infolist()) > 250 or sum(info.file_size for info in archive.infolist()) > 40_000_000:
                raise ValueError("Workbook exceeds the import limits.")
        book = load_workbook(io.BytesIO(data), read_only=True, data_only=False, keep_links=False)
        try:
            sheet = book.active
            rows = [[None if cell.data_type == "f" else cell.value for cell in row] for row in sheet.iter_rows(max_row=502,max_col=min(sheet.max_column or 60,60))]
            source = sheet.title
        finally:
            book.close()
    else:
        try:
            rows = list(csv.reader(io.StringIO(data.decode("utf-8-sig"))))
        except UnicodeDecodeError as exc:
            raise ValueError("Save the CSV with UTF-8 encoding.") from exc
        source = "CSV"
    if len(rows) < 2 or len(rows) > 501:
        raise ValueError("Include a header and between 1 and 500 design rows.")
    headers = [str(value).strip() if value is not None else "" for value in rows[0]]
    if not any(headers) or len(headers)>60 or len(set(filter(None,headers)))!=len(list(filter(None,headers))):
        raise ValueError("Use unique column headings and at most 60 columns.")
    return {"headers":headers,"rows":[{"row":index,"values":[str(value) if value is not None else "" for value in row[:len(headers)]]} for index,row in enumerate(rows[1:],2) if any(value not in (None,"") for value in row)],"sheet":source}

def groups(rows, response, age, unit):
    by_batch = defaultdict(list)
    for row in rows:
        if row.get("name")==response and row.get("actualAge")==age and row.get("unit")==unit:
            by_batch[(row["designId"],row["batchId"])].append(row)
    result=[]
    for (design,batch),items in by_batch.items():
        first=items[0]
        run=first.get("runRecord") or {}
        plan=run.get("planId")
        block=run.get("block") if plan else first["castDate"]
        result.append({
            "designId":design,"designRevision":first.get("designRevision"),"batchId":batch,
            "mean":mean(item["value"] for item in items),"n":len(items),"date":first["castDate"],
            "fields":first["fields"],"lots":first["lots"],"block":block,
            "blockKey":f"{plan or 'casting date'}/{block}" if block else None,
        })
    return result

def analyse(rows, config):
    grouped = groups(rows,config["response"],config["age"],config["unit"])
    if not grouped:
        raise ValueError("No matching recorded readings for this response, age and unit.")
    summaries=[]
    for design in sorted({row["designId"] for row in grouped}):
        batch_means=[row["mean"] for row in grouped if row["designId"]==design]
        summaries.append({"designId":design,"count":len(batch_means),"mean":mean(batch_means),"sd":stdev(batch_means) if len(batch_means)>1 else None})
    result={"method":"equal-weight batch means/v1","batchGroups":grouped,"summaries":summaries}
    if config.get("mode")=="blocked-compare":
        a,b=(config.get(key) for key in ("a","b"))
        if not a or not b or a==b:
            raise ValueError("Choose two distinct treatments.")
        selected=[row for row in grouped if row["designId"] in (a,b) and row["blockKey"]]
        if any(len({row["designRevision"] for row in selected if row["designId"]==design})>1 for design in (a,b)):
            raise ValueError("Each treatment in a blocked comparison must use the same formulation revision across its batches.")
        by_block=defaultdict(lambda: defaultdict(list))
        for row in selected:
            by_block[row["blockKey"]][row["designId"]].append(row)
        contrasts=[]
        for key, treatments in sorted(by_block.items()):
            left,right=treatments[a],treatments[b]
            if left and right:
                contrasts.append({
                    "blockKey":key,"block":left[0]["block"],"countA":len(left),"countB":len(right),
                    "difference":mean(row["mean"] for row in left)-mean(row["mean"] for row in right),
                })
        if len(contrasts)<2:
            raise ValueError("The selected treatments need matching results in at least two independent blocks.")
        differences=[row["difference"] for row in contrasts]
        effect=mean(differences)
        result.update(method="paired treatment contrasts across independent blocks/v1",difference=effect,blocks=contrasts)
        sd=stdev(differences)
        if sd>0:
            margin=float(stats.t.ppf(.975,len(differences)-1))*sd/len(differences)**.5
            result["interval"]=[effect-margin,effect+margin]
        else:
            result["note"]="The observed block differences have zero variation. A sampling interval is unavailable."
    if config.get("mode")=="compare":
        batches=[[row["mean"] for row in grouped if row["designId"]==config.get(key)] for key in ("a","b")]
        if config.get("a")==config.get("b") or not all(batches):
            raise ValueError("Choose two distinct designs with matching test results.")
        a,b=batches
        result["difference"]=mean(a)-mean(b)
        if min(len(a),len(b))>1 and (stdev(a)>0 or stdev(b)>0):
            interval=stats.ttest_ind(a,b,equal_var=False).confidence_interval()
            result["interval"]=[float(interval.low),float(interval.high)]
        else:
            result["note"]="Descriptive difference only. This comparison lacks estimable batch-level uncertainty."
        dates=[{row["date"] for row in grouped if row["designId"]==config.get(key)} for key in ("a","b")]
        if not dates[0].intersection(dates[1]):
            result["note"]=(result.get("note","")+" Casting dates do not overlap between these designs. Interpret the difference with the casting schedule in view.").strip()
    if config.get("mode") in {"model","interaction","surface"}:
        factors=config.get("factors",[])
        if not factors or len(set(factors))!=len(factors) or len(factors)>4:
            raise ValueError("Choose one to four distinct independent numeric factors.")
        try:
            x=np.array([[float(row["fields"][factor]["value"]) for factor in factors] for row in grouped])
        except (KeyError,ValueError,TypeError) as exc:
            raise ValueError("Each included batch requires a numeric value for every selected factor.") from exc
        if not np.isfinite(x).all() or any(np.ptp(x,axis=0)==0):
            raise ValueError("All selected factors need finite variation.")
        for factor in factors:
            units={row["fields"][factor].get("unit") for row in grouped}
            if len(units)!=1 or not next(iter(units)):
                raise ValueError("Each factor needs a consistent and explicit unit.")
        centred=(x-x.mean(axis=0))/x.std(axis=0)
        base=np.ones((len(x),1))
        for key in ("date","lots"):
            levels=[str(row[key]) for row in grouped]
            categories=sorted(set(levels))
            if len(categories)>1:
                base=np.column_stack([base,*[np.array([item==level for item in levels],dtype=float) for level in categories[1:]]])
        base_rank=np.linalg.matrix_rank(base)
        mode=config["mode"]
        order=1 if mode=="model" else 2
        if mode=="surface" and len(factors)!=2:
            raise ValueError("The surface view needs exactly two independent quantitative factors.")
        terms=list(factors)
        columns=[centred[:,i] for i in range(len(factors))]
        pairs=list(combinations(range(len(factors)),2)) if order==2 else []
        for i,j in pairs:
            columns.append(centred[:,i]*centred[:,j])
            terms.append(f"{factors[i]} × {factors[j]}")
        if mode=="surface":
            for i,factor in enumerate(factors):
                columns.append(centred[:,i]**2)
                terms.append(f"{factor}²")
        predictors=np.column_stack([base,*columns])
        rank=np.linalg.matrix_rank(predictors)
        if rank-base_rank<len(terms):
            raise ValueError("Factor effects are aliased with each other, casting day or material lots.")
        if len(x)<=rank:
            raise ValueError("There are no residual degrees of freedom at the batch level.")
        y=np.array([row["mean"] for row in grouped])
        coefficients=np.linalg.lstsq(predictors,y,rcond=None)[0]
        fitted=predictors@coefficients
        residual=y-fitted
        df=int(len(y)-rank)
        variance=float(residual@residual/df)
        se=np.sqrt(np.maximum(np.diag(np.linalg.pinv(predictors.T@predictors))*variance,0))
        critical=float(stats.t.ppf(.975,df))
        block_only=y-base@np.linalg.lstsq(base,y,rcond=None)[0]
        error_ss=float(residual@residual)
        model_ss=max(0.0,float(block_only@block_only)-error_ss)
        model_df=int(rank-base_rank)
        f_stat=(model_ss/model_df)/variance if variance>0 and error_ss>1e-24 else None
        result.update(method={"model":"batch-level blocked linear regression/v1","interaction":"batch-level blocked interaction regression/v1","surface":"batch-level blocked quadratic regression/v1"}[mode],df=df,anova={"modelDf":model_df,"errorDf":df,"modelSS":model_ss,"errorSS":error_ss,"f":f_stat,"p":float(stats.f.sf(f_stat,model_df,df)) if f_stat is not None else None},coefficients=[{"factor":factor,"estimate":float(coefficients[index]),"se":float(se[index]),"low":float(coefficients[index]-critical*se[index]),"high":float(coefficients[index]+critical*se[index])} for index,factor in enumerate(terms,start=base.shape[1])],diagnostics=[{"batchId":row["batchId"],"fitted":float(fitted[index]),"residual":float(residual[index])} for index,row in enumerate(grouped)])
        if mode=="surface":
            try:
                hull=Delaunay(np.unique(centred,axis=0))
            except QhullError as exc:
                raise ValueError("These observed settings do not bound a two-dimensional surface.") from exc
            axis_a=np.linspace(centred[:,0].min(),centred[:,0].max(),13)
            axis_b=np.linspace(centred[:,1].min(),centred[:,1].max(),13)
            points=np.array([(a,b) for b in axis_b for a in axis_a])
            supported=hull.find_simplex(points)>=0
            settings=points*x.std(axis=0)+x.mean(axis=0)
            reference=base.mean(axis=0)
            predictions=np.column_stack([np.tile(reference,(len(points),1)),points,points[:,0]*points[:,1],points**2])@coefficients
            result["surface"]={"axes":factors,"units":[grouped[0]["fields"][factor]["unit"] for factor in factors],"reference":"Average coding of observed casting-day and material-lot blocks","size":13,"points":[{"a":float(setting[0]),"b":float(setting[1]),"value":float(predicted) if inside else None} for setting,predicted,inside in zip(settings,predictions,supported)]}
    return result
