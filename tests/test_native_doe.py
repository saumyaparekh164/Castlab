from collections import Counter
from pathlib import Path
import unittest

from fastapi.testclient import TestClient

from test_lab import app
from backend.chitosan_study import DOSE, pilot, pilot_xml
from backend.design_expert import parse_design_expert

PILOT={"doses":"0, 0.10, 0.30, 0.50","blocks":3,"seed":42,"strengthSpecimens":3,"healingSpecimens":3,"flowSpecimens":0}

class NativeResearchStudy(unittest.TestCase):
    def test_pilot_has_one_of_each_dose_per_independent_block(self):
        design,inputs=pilot(PILOT)
        self.assertEqual(design["batchCount"],12)
        self.assertEqual(design["specimenCount"],72)
        self.assertEqual(Counter(run["block"] for run in design["runs"] if run["control"]),Counter({"Casting day 1":1,"Casting day 2":1,"Casting day 3":1}))
        self.assertEqual(Counter(run["factorValues"][DOSE] for run in design["runs"]),{"0":3,"0.1":3,"0.3":3,"0.5":3})
        original=pilot_xml(inputs["doses"],inputs["blocks"],inputs["seed"])
        self.assertEqual(Path("research/chitosan-geopolymer-pilot.dxpx").read_bytes(),original)
        parsed=parse_design_expert(original)
        self.assertTrue(all(set(run["sourceResponses"].values())=={"Missing"} for run in parsed["runs"]))
        self.assertEqual([run["order"] for run in parsed["runs"]],list(range(1,13)))

    def test_invalid_source_project_and_missing_control(self):
        for data in (
            b"Run,Dosage\n1,0.1",
            b'<!DOCTYPE DEXXMLDoc [<!ENTITY xx SYSTEM "https://invalid.example">]><DEXXMLDoc>&xx;</DEXXMLDoc>',
        ):
            with self.assertRaises(ValueError):
                parse_design_expert(data)
        with self.assertRaisesRegex(ValueError,"include a 0%"):
            pilot({**PILOT,"doses":"0.1,0.2,0.3"})

    def test_shared_pilot_reuses_treatments_across_distinct_days(self):
        with TestClient(app) as client:
            response=client.post("/doe/chitosan-pilot",json={"data":PILOT})
            self.assertEqual(response.status_code,200,response.text)
            plan=response.json()
            id=plan["id"]
            url="/doe/"+id+"/schedule"
            first=client.post(url,json={"data":{"sessionId":"s-next","block":"Casting day 1"}})
            self.assertEqual(first.status_code,200,first.text)
            self.assertEqual(len(first.json()),4)
            self.assertEqual(client.post(url,json={"data":{"sessionId":"s-next","block":"Casting day 2"}}).status_code,409)
            second=client.post(url,json={"data":{"sessionId":"s-later","block":"Casting day 2"}})
            self.assertEqual(second.status_code,200,second.text)
            self.assertEqual({row["designId"] for row in first.json()},{row["designId"] for row in second.json()})
            self.assertEqual({row["doeOrder"] for row in second.json()},{5,6,7,8})
            self.assertTrue(all(row["doeBlock"]=="Casting day 2" for row in second.json()))
            self.assertEqual(client.post(url,json={"data":{"sessionId":"s-later","block":"Casting day 2"}}).json(),[])