import io
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

from fastapi.testclient import TestClient

from test_lab import app
from backend import store
from backend.fixtures import initial
from backend.records import create_tables, write_entities
from backend.science import analyse
from backend.store import PROJECT, connect, sql


class ResearchLifecycle(unittest.TestCase):
    def save(self, client, path, data, *, revision=None, reason="", method="POST", actor="ra1"):
        result = client.request(method, path, json={"data": data, "expected": revision, "reason": reason},
                                headers={"X-Demo-User": f"{actor}@demo.invalid"})
        self.assertEqual(result.status_code, 200, result.text)
        return result.json()

    def test_run_to_report_with_casting_and_curing_provenance(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(store, "DATA", Path(folder)), TestClient(app) as client:
            pilot = self.save(client, "/doe/chitosan-pilot", {"name": "Lifecycle validation", "doses": "0, 0.1, 0.3, 0.5", "blocks": 3, "seed": 17, "strengthSpecimens": 3, "healingSpecimens": 3, "flowSpecimens": 0})
            session = self.save(client, "/records/sessions", {"name": "Pilot lab fixture", "date": "2027-01-12"})
            block = pilot["result"]["runs"][0]["block"]
            batches = self.save(client, f"/doe/{pilot['id']}/schedule", {"sessionId": session["id"], "block": block})
            self.assertEqual(len(batches), 4)
            batch = batches[0]
            workspace = client.get("/workspace").json()
            run = next(item for item in workspace["runs"] if item["id"] == batch["runKey"])
            self.assertEqual(run["status"], "Scheduled")
            lot = self.save(client, "/records/lots", {"name": "Fly ash fixture", "code": "LC-FLY-ASH"})
            amount = {"material": "Fly ash", "value": 1.125, "unit": "kg", "lotId": lot["id"]}
            batch = self.save(client, f"/records/batches/{batch['id']}",
                              {"status": "Cast", "actualDate": "2027-01-13", "actualAmounts": [amount]},
                              revision=batch["revision"], reason="Record actual weighing", method="PATCH")
            specimen = self.save(client, "/records/specimens",
                                 {"label": "LC-FIXTURE-01", "batchId": batch["id"], "geometry": "Cube", "status": "Cast"})
            for start, end, method in (("2027-01-13", "2027-01-14", "Sealed"),
                                       ("2027-01-14", "", "Controlled chamber")):
                self.save(client, "/records/curingEvents", {"specimenId": specimen["id"], "method": method,
                                                            "startDate": start, "endDate": end, "humidity": 61})
            current = next(row for row in client.get("/workspace").json()["specimens"] if row["id"] == specimen["id"])
            self.assertEqual(current["status"], "Curing")
            test = self.save(client, "/records/tests", {"name": "Fixture reading", "specimenId": specimen["id"],
                             "batchId": batch["id"], "status": "Recorded", "testDate": "2027-01-20", "value": 0, "unit": "mL"})
            dataset = self.save(client, "/datasets", {"name": "Frozen fixture results", "selection": {"runKey": run["id"]}})
            self.assertEqual(len(dataset["rows"]), 1)
            recorded = dataset["rows"][0]
            self.assertEqual((recorded["actualAge"], recorded["value"], recorded["unit"]), (7, 0, "mL"))
            self.assertEqual(recorded["runRecord"]["status"], "Completed")
            self.assertEqual([row["method"] for row in recorded["curingHistory"]], ["Sealed", "Controlled chamber"])
            self.assertEqual(recorded["lotRecords"][0]["id"], lot["id"])
            self.assertEqual(recorded["batchRecord"]["actualAmounts"][0]["lotRevision"], lot["revision"])
            evidence = self.save(client, "/records/evidence", {"name": "Fixture evidence", "category": "Research note",
                                 "tags": ["pilot", "pilot"], "links": [{"kind": "runs", "id": run["id"]},
                                                                      {"kind": "tests", "id": test["id"]}]})
            self.assertEqual(evidence["tags"], ["pilot"])
            with connect() as conn:
                reading = conn.execute(sql("SELECT test,revision FROM lab_dataset_reading WHERE project=? AND dataset=?"),
                                       (PROJECT, dataset["id"])).fetchone()
                self.assertEqual(reading, (test["id"], test["revision"]))
                links = conn.execute(sql("SELECT target FROM lab_evidence_runs WHERE project=? AND evidence=?"),
                                     (PROJECT, evidence["id"])).fetchall()
                self.assertEqual(links, [(run["id"],)])
            job = client.post("/analyses", json={"data": {"datasetId": dataset["id"], "response": "Fixture reading",
                                                          "age": 7, "unit": "mL", "mode": "summary"}})
            self.assertEqual(job.status_code, 202, job.text)
            job_id = job.json()["id"]
            status = client.get("/jobs/" + job_id).json()
            self.assertEqual(status["status"], "Complete", status)
            analysis = next(row for row in client.get("/workspace").json()["analyses"] if row["id"] == job_id)
            report = self.save(client, "/reports", {"name": "Lifecycle report", "datasetId": dataset["id"],
                                                    "analysisIds": [analysis["id"]], "interpretation": "Initial draft"})
            report = self.save(client, f"/records/reports/{report['id']}", {"interpretation": "Reviewed observation"},
                               revision=report["revision"], reason="Revise narrative", method="PATCH")
            changed=self.save(client, f"/records/tests/{test['id']}", {"value": 2},
                              revision=test["revision"], method="PATCH", actor="reviewer")
            self.assertEqual(changed["history"][0]["value"],0)
            self.assertEqual(changed["actorEmail"],"reviewer@demo.invalid")
            bundle = client.get("/exports", params={"format": "zip", "report": report["id"]})
            self.assertEqual(bundle.status_code, 200, bundle.text[:100] if bundle.status_code != 200 else "")
            with ZipFile(io.BytesIO(bundle.content)) as archive:
                manifest = json.loads(archive.read("manifest.json"))
                self.assertEqual(manifest["analyses"][0]["revision"], analysis["revision"])
                self.assertEqual(manifest["dataset"]["revision"], dataset["revision"])
                self.assertEqual(manifest["rows"][0]["value"],0)
                self.assertEqual(manifest["report"]["interpretation"], "Reviewed observation")

    def test_legacy_workspace_migration_is_idempotent(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(store, "DATA", Path(folder)):
            original = initial(True)
            with connect() as conn:
                conn.execute("CREATE TABLE lab_workspace (id text PRIMARY KEY, body text NOT NULL)")
                conn.execute("INSERT INTO lab_workspace VALUES (?,?)", (PROJECT, json.dumps(original)))
            for _ in range(2):
                store.initialize()
                with connect() as conn:
                    restored = store.read(conn)
                    self.assertEqual(restored["batches"], original["batches"])
                    self.assertEqual(restored["tests"], original["tests"])
                    self.assertEqual(restored["settings"], original["settings"])
                    self.assertNotIn("batches", json.loads(conn.execute("SELECT body FROM lab_workspace").fetchone()[0]))

    def test_relational_storage_rejects_orphan_batches(self):
        with sqlite3.connect(":memory:") as conn:
            conn.execute("PRAGMA foreign_keys=ON")
            conn.execute("CREATE TABLE lab_workspace (id text primary key)")
            conn.execute("INSERT INTO lab_workspace VALUES ('fixture')")
            create_tables(conn)
            with self.assertRaises(sqlite3.IntegrityError):
                write_entities(conn, lambda query: query, "fixture", {"batches":[
                    {"id":"unlinked","label":"X","sessionId":"missing-session","designId":"missing-design"}
                ]})

    def test_blocked_comparison_counts_batches_not_specimens_and_keeps_plans_separate(self):
        def points(plan, block, treatment, batch, values):
            return [{"designId": treatment, "designRevision": 1, "batchId": batch, "value": value,
                     "castDate": "2027-01-13", "fields": {}, "lots": [], "name": "Strength", "unit": "MPa", "actualAge": 28,
                     "runRecord": {"planId": plan, "block": block}} for value in values]

        first = points("pilot", "Block 1", "Control", "b1", [20, 20, 20]) + points("pilot", "Block 1", "C1", "b2", [24])
        second = points("pilot", "Block 2", "Control", "b3", [30]) + points("pilot", "Block 2", "C1", "b4", [36, 36])
        separate = points("another study", "Block 2", "C1", "b5", [200])
        config = {"mode": "blocked-compare", "a": "C1", "b": "Control", "response": "Strength", "age": 28, "unit": "MPa"}
        result = analyse(first + second + separate, config)
        self.assertEqual(result["difference"], 5)
        self.assertEqual([row["countA"] for row in result["blocks"]], [1, 1])
        self.assertEqual([row["difference"] for row in result["blocks"]], [4, 6])
        self.assertLess(result["interval"][0], 5)
        self.assertGreater(result["interval"][1], 5)
        with self.assertRaisesRegex(ValueError, "at least two independent blocks"):
            analyse(first + separate, config)
