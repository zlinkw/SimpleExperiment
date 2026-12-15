"""Standalone, network-free test of the Agent's embedded async proof boundary."""
import copy
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import threading
import traceback
from types import SimpleNamespace
import unittest

SOURCE = Path(__file__).resolve().parents[2] / "src" / "clusterAgentRuntime.legacy.ts"
ROOT = "/proven/fixture"
WORKER = "fixture-worker"
DIGEST = "a" * 64
PROOF_ID = "b" * 64
SCOPE = "c" * 64
PAYLOAD = {"opId": "code-sync-proof-registration-1", "workerId": WORKER, "projectId": "fixture-project",
           "codeFingerprint": DIGEST, "manifestDigest": DIGEST, "scopeSignature": SCOPE,
           "codeManifest": {"fixture.py": {"size": 7}}}


class MockRuntime:
    def __init__(self, store_blocks=False, wake_blocks=False, store_error=None, wake_error=None, receipt_error=None):
        self.store_calls, self.wake_calls, self.log, self.threads = [], [], [], []
        self.store_entered, self.wake_entered = threading.Event(), threading.Event()
        self.store_release, self.wake_release = threading.Event(), threading.Event()
        if not store_blocks:
            self.store_release.set()
        if not wake_blocks:
            self.wake_release.set()

        def task_thread(*args, **kwargs):
            thread = threading.Thread(*args, **kwargs)
            self.threads.append(thread)
            return thread

        self.documents = {}

        def store(path, document, **_kwargs):
            root, _ = path
            before = self.documents.get(path, {"proofs": {}})
            proven = [proof for key, proof in document["proofs"].items() if before["proofs"].get(key) != proof]
            if proven:
                self.store_calls.append((root, proven[0]))
                self.store_entered.set()
                assert self.store_release.wait(2), "mock durable store was not released"
                if store_error:
                    raise store_error
            if receipt_error and any(row["status"] != "unknown" for row in document.get("requestReceipts", {}).values()):
                raise receipt_error
            self.documents[path] = copy.deepcopy(document)

        def wake(root, worker):
            self.wake_calls.append((root, worker))
            self.wake_entered.set()
            assert self.wake_release.wait(2), "mock scheduler wake was not released"
            if wake_error:
                raise wake_error

        self.scope = {**{name: globals()[name] for name in ("copy", "hashlib", "json", "os", "re", "sys", "traceback")},
                      "threading": SimpleNamespace(Thread=task_thread), "CODE_SYNC_REQUEST_LOCK": threading.RLock(),
                      "CODE_SYNC_PROOF_LOCK": threading.RLock(), "CODE_SYNC_REQUESTS": {},
                      "print": lambda message, **_kwargs: self.log.append(message),
                      "durable_code_manifest_digest": lambda _manifest: DIGEST,
                      "code_sync_proof_runtime_generation": lambda: "fixture-generation",
                      "code_sync_proof_id": lambda *_args: PROOF_ID,
                      "path_for": lambda root, name: (root, name), "atomic_write": store,
                      "code_sync_proof_document": lambda root, **_kwargs: copy.deepcopy(self.documents.get(
                          (root, "code_sync_proofs.json"), {"schemaVersion": 1, "proofs": {}})),
                      "_code_sync_stat_record": lambda _root, path, _expected, **_kwargs: {"path": path},
                      "signal_durable_plan_queue_processor": wake,
                      "now_iso": lambda: "2026-12-14T00:00:00Z"}

        source = SOURCE.read_text(encoding="utf-8")
        for name in ("_code_sync_receipt_key", "_read_code_sync_request_receipt", "_store_code_sync_proof",
                     "register_code_sync_proof", "code_sync_request_state", "register_code_sync_proof_request"):
            start = source.index("\ndef " + name + "(") + 1
            end = source.index("\nCODE_SYNC_REQUEST_LOCK" if name == "register_code_sync_proof" else "\ndef ", start + 4)
            exec(compile("\n" * source.count("\n", 0, start) + source[start:end], str(SOURCE), "exec"), self.scope)

    def start(self, payload=PAYLOAD):
        return self.scope["register_code_sync_proof_request"](ROOT, payload, WORKER)

    def state(self, root=ROOT, worker=WORKER, op_id=PAYLOAD["opId"]):
        return self.scope["code_sync_request_state"](root, worker, op_id)

    def close(self):
        self.store_release.set()
        self.wake_release.set()
        for thread in self.threads:
            thread.join(timeout=3)
            assert not thread.is_alive(), "mock background thread did not exit"


class CodeSyncCompletionTests(unittest.TestCase):
    def test_interrupted_receipt_survives_terminal_cache_rotation(self):
        mock = MockRuntime()
        key = mock.scope["_code_sync_receipt_key"](WORKER, PAYLOAD["opId"])
        pending = dict(workerId=WORKER, operationId=PAYLOAD["opId"], projectId=PAYLOAD["projectId"],
                       requestDigest="a"*64, manifestDigest=DIGEST, scopeSignature=PAYLOAD["scopeSignature"],
                       totalFiles=1, status="unknown")
        receipts = {key: pending, **{str(i): {"status": "completed"} for i in range(128)}}
        mock.documents[(ROOT, "code_sync_proofs.json")] = {"schemaVersion": 1, "proofs": {}, "requestReceipts": receipts}
        store = mock.scope["_store_code_sync_proof"]
        store(ROOT, None, {**pending, "operationId": "next", "status": "failed", "processedFiles": 0, "error": "stop"})
        self.assertEqual(mock.state()["status"], "unknown")
        store(ROOT, None, {**pending, "status": "failed", "processedFiles": 0, "error": "stop"})
        self.assertEqual(mock.state()["status"], "failed")
        self.assertEqual(len(mock.documents[(ROOT, "code_sync_proofs.json")]["requestReceipts"]), 128)

    def test_thread_launch_failure_is_durable_or_explicitly_unknown(self):
        def refuse():
            raise RuntimeError("cannot start thread")
        for storage_error, expected in [(None, "failed"), (OSError("write failed"), "unknown")]:
            mock = MockRuntime(receipt_error=storage_error)
            mock.scope["threading"].Thread = lambda **kwargs: SimpleNamespace(start=refuse)
            self.assertEqual(mock.start()["status"], expected)
            mock.scope["CODE_SYNC_REQUESTS"].clear()
            self.assertEqual(mock.state()["status"], expected)
            self.assertEqual(mock.start()["status"], expected)
            self.assertEqual(mock.wake_calls, [])

    def test_completion_requires_finished_durable_write_but_never_waits_for_wake(self):
        mock = MockRuntime(store_blocks=True, wake_blocks=True)
        self.addCleanup(mock.close)
        mock.start()
        self.assertTrue(mock.store_entered.wait(1))
        self.assertEqual(mock.state()["status"], "running")
        self.assertEqual(mock.state()["processedFiles"], 1)
        self.assertNotIn("result", mock.state())
        self.assertEqual(mock.wake_calls, [])
        mock.store_release.set()
        self.assertTrue(mock.wake_entered.wait(1))
        snapshot = mock.state()
        self.assertEqual((snapshot["status"], snapshot["operationId"], snapshot["workerId"]),
                         ("completed", PAYLOAD["opId"], WORKER))
        self.assertEqual(snapshot["result"]["proofId"], PROOF_ID)
        self.assertEqual(snapshot["result"]["manifestDigest"], DIGEST)
        self.assertIsNone(mock.state(root="/other/fixture"))
        self.assertIsNone(mock.state(worker="other-worker"))
        self.assertIsNone(mock.state(op_id="other-operation"))
        self.assertTrue(mock.threads[0].is_alive())

    def test_exact_operation_cannot_restart_while_wake_holds_the_completed_row(self):
        mock = MockRuntime(wake_blocks=True)
        self.addCleanup(mock.close)
        mock.start()
        self.assertTrue(mock.wake_entered.wait(1))
        duplicate = mock.start()
        self.assertEqual(duplicate["status"], "completed")
        self.assertEqual(duplicate["operationId"], PAYLOAD["opId"])
        self.assertNotIn("requestDigest", duplicate)
        with self.assertRaisesRegex(ValueError, "different input"):
            mock.start({**PAYLOAD, "projectId": "other-project"})
        with mock.scope["CODE_SYNC_REQUEST_LOCK"]:
            for n in range(127):
                mock.scope["CODE_SYNC_REQUESTS"][("/different/root", WORKER, str(n))] = {"status": "running"}
        with self.assertRaisesRegex(ValueError, "too many active"):
            mock.start({**PAYLOAD, "opId": "extra-operation"})
        self.assertEqual(mock.start()["result"]["proofId"], PROOF_ID)
        self.assertEqual(len(mock.store_calls), 1)
        self.assertEqual(mock.wake_calls, [(ROOT, WORKER)])
        self.assertEqual(len(mock.threads), 1)
        key = (os.path.abspath(ROOT), WORKER, PAYLOAD["opId"])
        with mock.scope["CODE_SYNC_REQUEST_LOCK"]:
            self.assertEqual(mock.scope["CODE_SYNC_REQUESTS"][key]["status"], "proof_committed")
        mock.close()
        with mock.scope["CODE_SYNC_REQUEST_LOCK"]:
            self.assertEqual(mock.scope["CODE_SYNC_REQUESTS"][key]["status"], "completed")

    def test_wake_error_is_logged_without_erasing_durable_completion(self):
        mock = MockRuntime(wake_error=RuntimeError("synthetic wake failure"))
        mock.start()
        self.assertTrue(mock.wake_entered.wait(1))
        mock.close()
        snapshot = mock.state()
        self.assertEqual(snapshot["status"], "completed")
        self.assertEqual(snapshot["result"]["proofId"], PROOF_ID)
        self.assertNotIn("error", snapshot)
        self.assertEqual(len(mock.store_calls), 1)
        self.assertEqual(mock.wake_calls, [(ROOT, WORKER)])
        self.assertEqual(len(mock.log), 1)
        self.assertIn(PAYLOAD["opId"], mock.log[0])
        self.assertIn("synthetic wake failure", mock.log[0])

    def test_failed_store_stays_failed_never_wakes_and_same_id_does_not_write_again(self):
        mock = MockRuntime(store_error=OSError("mock durable-write failure"))
        mock.start()
        self.assertTrue(mock.store_entered.wait(1))
        mock.close()
        snapshot = mock.state()
        self.assertEqual(snapshot["status"], "failed")
        self.assertIn("mock durable-write failure", snapshot["error"])
        self.assertNotIn("result", snapshot)
        self.assertEqual(mock.start()["status"], "failed")
        self.assertEqual(len(mock.store_calls), 1)
        self.assertEqual(mock.wake_calls, [])
        self.assertEqual(mock.log, [])

    def test_restart_recovers_only_the_exact_completed_operation_and_never_restarts_it(self):
        mock = MockRuntime()
        self.addCleanup(mock.close)
        mock.start()
        mock.close()
        mock.scope["CODE_SYNC_REQUESTS"].clear()
        state = mock.state()
        self.assertEqual((state["status"], state["projectId"], state["operationId"]),
                         ("completed", PAYLOAD["projectId"], PAYLOAD["opId"]))
        self.assertEqual(state["result"]["proofId"], PROOF_ID)
        self.assertNotIn("requestDigest", state)
        self.assertIsNone(mock.state(op_id="code-sync-proof-unregistered"))
        self.assertIsNone(mock.state(worker="wrong-worker"))
        self.assertIsNone(mock.state(root="/unrelated"))
        self.assertEqual(mock.start(), state)
        with self.assertRaisesRegex(ValueError, "different input"):
            mock.start({**PAYLOAD, "projectId": "other-project"})
        self.assertEqual(len(mock.threads), 1)

    def test_known_failure_survives_restart_but_an_unwritable_receipt_does_not_look_terminal(self):
        proven = MockRuntime(store_error=OSError("synthetic proof write rejected"))
        self.addCleanup(proven.close)
        proven.start()
        proven.close()
        proven.scope["CODE_SYNC_REQUESTS"].clear()
        self.assertEqual(proven.state()["status"], "failed")
        self.assertIn("synthetic proof write rejected", proven.state()["error"])
        self.assertEqual(proven.start()["status"], "failed")
        self.assertEqual(len(proven.threads), 1)
        unknown = MockRuntime(receipt_error=OSError("synthetic storage unavailable"))
        self.addCleanup(unknown.close)
        unknown.start()
        unknown.close()
        self.assertEqual(unknown.state()["status"], "unknown")
        self.assertEqual(unknown.state()["queryError"], "CODE_SYNC_RECEIPT_PERSISTENCE_UNCONFIRMED")
        unknown.scope["CODE_SYNC_REQUESTS"].clear()
        self.assertEqual(unknown.state()["status"], "unknown")
        self.assertEqual(unknown.start()["status"], "unknown")
        self.assertEqual(len(unknown.threads), 1)

    def test_ordinary_tasks_never_read_the_proof_file_and_bad_receipts_stay_local(self):
        mock = MockRuntime()
        self.addCleanup(mock.close)
        mock.start()
        mock.close()
        mock.scope["CODE_SYNC_REQUESTS"].clear()
        records = mock.documents[(ROOT, "code_sync_proofs.json")]["requestReceipts"]
        key, original = next(iter(records.items()))
        for invalid in (None, [], {**original, "status": "failed"}, {**original, "workerId": "other"},
                        {**original, "result": {**original["result"], "fileCount": 0}}):
            records[key] = invalid
            self.assertEqual(mock.state()["status"], "unknown")
            self.assertIsNone(mock.state(op_id="code-sync-proof-another"))
            with self.assertRaises(ValueError):
                mock.start()
        self.assertEqual(len(mock.threads), 1)
        def broken(*args, **kwargs):
            raise ValueError("broken document")
        mock.scope["code_sync_proof_document"] = broken
        self.assertIsNone(mock.state(op_id="recall-job-1"))
        self.assertEqual(mock.state()["status"], "unknown")

    def test_disk_fallback_is_read_only_and_corruption_is_scoped_to_the_original_registration(self):
        mock = MockRuntime()
        self.addCleanup(mock.close)
        mock.start()
        mock.close()
        mock.scope["CODE_SYNC_REQUESTS"].clear()
        document = mock.documents[(ROOT, "code_sync_proofs.json")]
        receipts = document["requestReceipts"]
        key, original = next(iter(receipts.items()))
        other = "code-sync-proof-other"
        receipts[mock.scope["_code_sync_receipt_key"](WORKER, other)] = None

        source = SOURCE.read_text(encoding="utf-8")
        start = source.index("def code_sync_proof_document(")
        exec(compile(source[start:source.index("\ndef ", start)], str(SOURCE), "exec"), mock.scope)
        root = Path(tempfile.mkdtemp(prefix="proof-read-"))
        file = root / "code_sync_proofs.json"
        reads = []
        mock.scope.update(path_for=lambda base, name: Path(base) / name,
                          open=lambda path, *a, **kw: reads.append(path) or open(path, *a, **kw))
        self.assertIsNone(mock.state(root=root))
        self.assertFalse(file.exists())
        for bad in ("{", "[]", '{"schemaVersion":2,"proofs":{}}', "[" * 2000 + "]" * 2000):
            file.write_text(bad, encoding="utf-8")
            reads.clear()
            for operation in ("recall-job", "task-17", "plan-code-scope-10"):
                self.assertIsNone(mock.state(root=root, op_id=operation))
            self.assertEqual(reads, [])
            self.assertEqual(mock.state(root=root)["status"], "unknown")
            self.assertEqual(reads, [file])
            self.assertEqual(file.read_text(encoding="utf-8"), bad)

        for changes in ({"totalFiles": True}, {"processedFiles": 1.0}, {"queryError": "partial"}):
            receipts[key] = {**original, **changes}
            file.write_text(json.dumps(document), encoding="utf-8")
            self.assertEqual(mock.state(root=root)["status"], "unknown")
        receipts[key] = original
        content = json.dumps(document)
        file.write_text(content, encoding="utf-8")
        self.assertEqual(mock.state(root=root, op_id=other)["status"], "unknown")
        self.assertEqual(mock.state(root=root)["status"], "completed")
        self.assertEqual(file.read_text(encoding="utf-8"), content)
        self.assertEqual(len(mock.threads), 1)

    def test_synchronous_registration_preserves_previous_wake_behavior(self):
        mock = MockRuntime()
        self.assertTrue(mock.scope["register_code_sync_proof"](ROOT, PAYLOAD, WORKER)["ok"])
        self.assertEqual(len(mock.store_calls), 1)
        self.assertEqual(mock.wake_calls, [(ROOT, WORKER)])
        self.assertEqual(mock.threads, [])

    def test_nonstandard_registration_id_is_reusable_only_by_its_exact_registration_request(self):
        mock = MockRuntime()
        self.addCleanup(mock.close)
        payload = {**PAYLOAD, "opId": "custom-registration"}
        mock.start(payload)
        mock.close()
        mock.scope["CODE_SYNC_REQUESTS"].clear()
        self.assertIsNone(mock.state(op_id=payload["opId"]))
        duplicate = mock.start(payload)
        self.assertEqual(duplicate["status"], "completed")
        self.assertNotIn("requestDigest", duplicate)
        self.assertEqual(len(mock.threads), 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
