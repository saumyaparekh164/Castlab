import io
import unittest

from fastapi import HTTPException
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
from docx import Document

from test_lab import app
from backend.documents import extract
from backend.healing import candidate
from backend.tools import activator, design, hydroxide, mix, pareto, sustainability


class ScientificTools(unittest.TestCase):
    def test_mix_mass_and_moisture(self):
        result=mix({"reference":1,"target":0.5,"batches":2,"waste":20,"addedWater":160,"lines":[{"name":"Dry binder","category":"Binder","mass":400,"density":2850},{"name":"SSD stone","category":"Aggregate","mass":1010,"density":2650,"moisture":.03,"absorption":.01},{"name":"Activator","category":"Activator","mass":180,"density":1300,"water":.5,"na":.1,"si":.27}]})
        self.assertAlmostEqual(result["targetM3"],.6)
        self.assertAlmostEqual(result["lines"][1]["weighKgPerBatch"],309)
        self.assertAlmostEqual(result["correctedAddedWaterKg"],84)
        self.assertAlmostEqual(result["effectiveWaterKg"],150)
        self.assertAlmostEqual(result["chemistry"]["na2oEquivalentKg"],10.8)
        self.assertEqual(result["warnings"],[])

    def test_product_equivalence_keeps_other_residuals(self):
        result=activator({"mass":10,"objective":"si","baseline":{"si":.24,"na":.08,"solids":.32,"water":.68},"candidate":{"si":.50,"na":.20,"solids":.72,"water":.28}})
        self.assertAlmostEqual(result["candidateMassKg"],4.8)
        self.assertAlmostEqual(result["balances"][0]["differenceKg"],0)
        self.assertAlmostEqual(result["balances"][1]["differenceKg"],.16)
        hydroxide_values=hydroxide({"molarity":10,"purity":.98,"litres":.5})
        self.assertAlmostEqual(hydroxide_values["pureNaOHKg"],.199985)
        self.assertIsNone(hydroxide_values["solutionKg"])

    def test_doe_generators_and_shared_scheduling(self):
        factors=[{"name":"Dose","unit":"%","levels":[0,1]}, {"name":"Temperature","unit":"°C","levels":[23,30]}]
        coded=design({"method":"CCD","factors":factors,"centers":3})
        self.assertEqual(coded["batchCount"],11)
        self.assertEqual(len({run["order"] for run in coded["runs"]}),11)
        mixture=design({"method":"Mixture–process","degree":2,"factors":[{"name":"A","role":"Blend share","levels":[0,1]},{"name":"B","role":"Blend share","levels":[0,1]},{"name":"Temperature","role":"Process factor","levels":[23,30]}]})
        self.assertEqual(mixture["batchCount"],6)
        self.assertTrue(all(abs(row["factorValues"]["A"]+row["factorValues"]["B"]-1)<1e-9 for row in mixture["runs"]))
        with TestClient(app) as client:
            creation=client.post("/tools/doe",json={"data":{"method":"Full factorial","factors":factors,"seed":44,"maxRuns":8,"replicates":2,"specimens":3}})
            self.assertEqual(creation.status_code,200,creation.text)
            record=creation.json()
            url="/doe/"+record["id"]+"/schedule"
            payload={"data":{"sessionId":"s-next"}}
            result=client.post(url,json=payload,headers={"X-Demo-User":"reviewer@demo.invalid"})
            self.assertEqual(result.status_code,200,result.text)
            self.assertEqual(len(result.json()),8)
            self.assertEqual(len({item["designId"] for item in result.json()}),4)
            self.assertEqual(client.post(url,json=payload).json(),[])

    def test_document_provenance_and_unsigned_extraction(self):
        doc=Document()
        doc.add_paragraph("Unverified density 1300 kg/m³")
        table=doc.add_table(rows=1,cols=1)
        table.cell(0,0).text="Na₂O 8%"
        buffer=io.BytesIO()
        doc.save(buffer)
        result=extract(buffer.getvalue(),"product.docx")
        self.assertEqual([row["locator"] for row in result["segments"]],["Paragraph 1","Table 1 · row 1 · column 1"])
        self.assertTrue(all(row["confidence"] is None for row in result["segments"]))
        with TestClient(app) as client:
            source=client.post("/files",data={"purpose":"reference"},files={"file":("analysis-source.docx",buffer.getvalue(),"application/octet-stream")})
            self.assertEqual(source.status_code,200)
            job=client.post("/documents/"+source.json()["id"]+"/extract")
            self.assertEqual(job.status_code,202,job.text)
            status=client.get("/jobs/"+job.json()["id"]).json()
            self.assertEqual(status["status"],"Complete",status)
            self.assertEqual(client.get("/workspace").json()["evidence"],[])

    def test_pareto_and_missing_environmental_factors(self):
        input_rows=[{"name":"A","values":{"Strength":33,"Carbon":12}},{"name":"B","values":{"Strength":32,"Carbon":14}},{"name":"C","values":{"Strength":31,"Carbon":9}}]
        result=pareto({"candidates":input_rows,"objectives":[{"name":"Strength","goal":"max"},{"name":"Carbon","goal":"min"}]})
        self.assertEqual({item["name"] for item in result["pareto"]},{"A","C"})
        result=sustainability({"boundary":"Cradle to gate","currency":"INR","volume":.5,"lines":[{"name":"Slag","amount":20,"unit":"kg","cost":3,"source":"Fixture EPD","region":"IN","date":"2025"}]})
        self.assertEqual(result["costPerM3"],120)
        self.assertIsNone(result["kgCo2ePerM3"])
        self.assertEqual(result["missingCarbon"],["Slag"])

    def test_crack_proposal_needs_calibration_for_physical_width(self):
        sample=Image.new("L",(80,80),240)
        ImageDraw.Draw(sample).rectangle((37,3,42,76),fill=20)
        buffer=io.BytesIO()
        sample.save(buffer,format="PNG")
        settings={"x":12,"y":15,"width":56,"height":50}
        result=candidate(buffer.getvalue(),settings)
        self.assertEqual(result["status"],"Proposed")
        self.assertAlmostEqual(result["pixelWidthMedian"],6)
        self.assertNotIn("medianWidthMm",result)
        calibrated=candidate(buffer.getvalue(),{**settings,"scalePixels":20,"scaleMm":1})
        self.assertAlmostEqual(calibrated["medianWidthMm"],.3)

    def test_invalid_mix_requests_are_blocked(self):
        with self.assertRaises(HTTPException):
            mix({"reference":1,"target":1,"lines":[{"name":"Stone","category":"Aggregate","mass":10,"moisture":.02}]})

if __name__=="__main__":
    unittest.main()
