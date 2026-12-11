import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from test_lab import app
from backend import main, store


class ProjectCollaboration(unittest.TestCase):
    def test_invited_members_share_access_and_keep_legacy_record_history(self):
        professor = "professor@example.test"
        assistant = "assistant@example.test"
        new_member = "new-member@example.test"
        outsider = "outsider@example.test"

        def project_members(conn):
            # Exercise production membership lookup against the isolated test database.
            with patch.object(store, "DEMO", False):
                return store.members(conn)

        def signed_in(url, *, headers, **kwargs):
            return httpx.Response(200, json={"email": headers["Authorization"].removeprefix("Bearer ")})

        def as_user(email):
            return {"Authorization": f"Bearer {email}"}

        with tempfile.TemporaryDirectory() as directory, patch.object(store, "DATA", Path(directory)), TestClient(app) as client:
            with store.connect() as conn:
                conn.executemany("INSERT INTO lab_members VALUES (?,?,?,?)", [
                    (store.PROJECT, professor, "reviewer", "Professor"),
                    (store.PROJECT, assistant, "editor", "Lab assistant"),
                ])

            with (
                patch.object(main, "DEMO", False),
                patch.object(main, "members", project_members),
                patch.object(main.httpx, "get", side_effect=signed_in),
                patch.object(main.httpx, "post", return_value=httpx.Response(200)) as mail,
                patch.dict(os.environ, {"SUPABASE_PUBLISHABLE_KEY": "test-key", "LAB_PUBLIC_URL": "https://castlab.example.test"}),
            ):
                self.assertEqual(client.get("/workspace").status_code, 401)
                self.assertEqual(client.get("/workspace", headers=as_user(outsider)).status_code, 403)
                roster = client.get("/workspace", headers=as_user(professor)).json()["team"]
                self.assertCountEqual(roster, [
                    {"email": professor, "name": "Professor"},
                    {"email": assistant, "name": "Lab assistant"},
                ])
                invited = client.post("/members", json={"data":{"email":new_member,"name":"New collaborator"}},
                                      headers=as_user(professor))
                self.assertEqual(invited.status_code, 200, invited.text)
                mail.assert_called_once()

                created = client.post("/records/sessions", json={"data": {"name":"Casting day","date":"2027-01-15"}},
                                      headers=as_user(assistant))
                self.assertEqual(created.status_code, 200, created.text)
                session = created.json()
                with store.connect() as conn:
                    state = store.read(conn, lock=True)
                    legacy = next(row for row in state["sessions"] if row["id"] == session["id"])
                    legacy.update(review="Reviewed", reviewedBy="Former reviewer")
                    store.save(conn, state)
                path = "/records/sessions/"+session["id"]
                change = {"expected": session["revision"], "data":{"name":"Updated casting day"}}
                updated = client.patch(path, json=change, headers=as_user(professor))
                self.assertEqual(updated.status_code, 200, updated.text)
                self.assertEqual(updated.json()["actorEmail"], professor)
                self.assertEqual(updated.json()["history"][0]["name"], "Casting day")
                self.assertEqual(updated.json()["history"][0]["review"], "Reviewed")
                self.assertEqual(client.patch(path, json=change, headers=as_user(assistant)).status_code, 409)

                uploaded = client.post("/files", data={"purpose":"reference"},
                                       files={"file":("batch.txt",b"batch notes")}, headers=as_user(new_member))
                self.assertEqual(uploaded.status_code, 200, uploaded.text)
                file_path = "/files/"+uploaded.json()["id"]
                self.assertEqual(client.get(file_path, headers=as_user(professor)).content, b"batch notes")
                self.assertEqual(client.get(file_path, headers=as_user(outsider)).status_code, 403)
                activity = client.get("/workspace", headers=as_user(new_member)).json()["activity"]
                entry = next(row for row in activity if row["target"] == session["id"] and row.get("revision") == 2)
                self.assertEqual(entry["actorEmail"], professor)
