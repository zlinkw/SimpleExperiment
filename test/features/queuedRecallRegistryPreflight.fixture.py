"""Run this isolated Agent mock as one process: python -B -X utf8 <this file>."""
import builtins
import errno
from pathlib import Path
from types import SimpleNamespace
import unittest

SOURCE = Path(__file__).resolve().parents[2] / "src" / "runtime" / "TmuxTaskLifecycle.ts"
ROOT = "/isolated/project"
WORKER = "test-worker"
SOCKET = "/fixture/tmux/selected"
OTHER = "/fixture/tmux/other"
COMMAND = {"targetCommandId": "original", "projectId": "test-project", "workerId": WORKER,
           "workflowId": "test-flow", "experimentIndex": 0, "operationId": "recall-test",
           "socketPath": SOCKET, "queuedRecallOnly": True}


def busy(number=errno.EAGAIN):
    return BlockingIOError(number, "mock contention")


def load_runtime(scope):
    source = SOURCE.read_text(encoding="utf-8")
    for name in ("task_related_sockets", "task_stop"):
        first = source.index("\ndef " + name + "(") + 1
        end = source.index("\ndef ", first + 4)
        exec(compile("\n" * source.count("\n", 0, first) + source[first:end], str(SOURCE), "exec"), scope)


class MockRuntime:
    def __init__(self, locks=(), reads=(), opens=(), rows=(), controllers=(SOCKET,), rpc_error=None):
        self.locks, self.reads, self.opens = list(locks), list(reads), list(opens)
        self.events, self.rpcs, self.descriptors = [], [], set()

        def next_value(values, default=None):
            value = values.pop(0) if values else default
            if isinstance(value, BaseException):
                raise value
            return value

        def open_registry(_path, flags):
            self.events.append("open")
            assert flags == 1024
            next_value(self.opens)
            fd = len(self.events)
            self.descriptors.add(fd)
            return fd

        def flock(fd, flags):
            assert fd in self.descriptors and flags == 3
            self.events.append("flock")
            next_value(self.locks)

        def entries(fd):
            assert fd in self.descriptors
            self.events.append("read")
            return next_value(self.reads, [])

        def close(fd):
            self.events.append("close")
            self.descriptors.remove(fd)

        def sleep(delay):
            assert not self.descriptors
            self.events.append(delay)

        def rpc(root, worker, action, payload, ensure, socket):
            assert root == ROOT and worker == WORKER and ensure is False and socket == SOCKET
            self.events.append("rpc")
            self.rpcs.append((action, payload))
            if rpc_error:
                raise rpc_error
            return {"cancelled": True, "queuedRecallExact": 1, "targetCommandId": "original"}

        fake_fcntl = SimpleNamespace(LOCK_SH=1, LOCK_NB=2, flock=flock)
        real_import = builtins.__import__

        def fake_import(name, *args, **kwargs):
            return fake_fcntl if name == "fcntl" else real_import(name, *args, **kwargs)

        self.scope = {
            "__builtins__": {**vars(builtins), "__import__": fake_import},
            "os": SimpleNamespace(O_RDONLY=0, O_NOFOLLOW=1024, open=open_registry, close=close,
                                  path=SimpleNamespace(join=lambda *parts: "/".join(parts), realpath=lambda path: path,
                                                       expanduser=lambda _: "/fixture/home")),
            "time": SimpleNamespace(sleep=sleep),
            "task_read_socket_entries": entries, "task_explicit_socket": lambda commands: commands[0]["socketPath"],
            "task_observation_inventory": lambda *_args, **_kwargs: list(rows),
            "task_legacy_inventory": lambda *_args, **_kwargs: [],
            "task_controller_sockets": lambda *_args: list(controllers), "task_queue_rpc": rpc,
        }
        load_runtime(self.scope)

    def stop(self, command=COMMAND):
        try:
            return self.scope["task_stop"](ROOT, command, WORKER)
        finally:
            assert not self.descriptors

    def lock_count(self):
        return self.events.count("flock")


class RecallPreflightTests(unittest.TestCase):
    def test_both_preflight_reads_can_wait_but_exact_rpc_is_sent_once(self):
        mock = MockRuntime(locks=[busy(), None, busy(errno.EWOULDBLOCK), None, None])
        self.assertEqual(mock.stop(), {"status": "completed", "queuedRecallExact": 1, "targetCommandId": "original"})
        self.assertEqual(mock.rpcs, [("recall_queued", {
            "targetCommandId": "original", "projectId": "test-project", "workflowId": "test-flow",
            "experimentIndex": 0, "recallOperationId": "recall-test",
        })])
        self.assertEqual(mock.lock_count(), 5)
        self.assertEqual([item for item in mock.events if isinstance(item, float)], [0.025, 0.025])
        self.assertEqual(mock.events[mock.events.index("rpc") + 1:], ["open", "flock", "read", "close"])

    def test_persistent_preflight_contention_reports_not_sent_at_either_read(self):
        for prefix in ([], [None]):
            with self.subTest(prefix=prefix):
                mock = MockRuntime(locks=prefix + [busy(), busy(), busy()])
                with self.assertRaisesRegex(RuntimeError, "TASK_RECALL_REGISTRY_BUSY: queued recall not sent"):
                    mock.stop()
                self.assertEqual(mock.rpcs, [])
                self.assertEqual(mock.lock_count(), len(prefix) + 3)
                self.assertEqual([item for item in mock.events if isinstance(item, float)], [0.025, 0.05])

    def test_open_flock_and_registry_read_failures_do_not_retry_other_steps(self):
        for kwargs, expected, lock_count in (
            ({"opens": [PermissionError(errno.EACCES, "denied")]}, PermissionError, 0),
            ({"opens": [busy()]}, BlockingIOError, 0),
            ({"locks": [PermissionError(errno.EACCES, "denied")]}, PermissionError, 1),
            ({"locks": [busy(errno.EIO)]}, BlockingIOError, 1),
            ({"reads": [busy()]}, BlockingIOError, 1),
            ({"reads": [ValueError("invalid registry")]}, ValueError, 1),
        ):
            with self.subTest(kwargs=kwargs):
                mock = MockRuntime(**kwargs)
                with self.assertRaises(expected):
                    mock.stop()
                self.assertEqual(mock.rpcs, [])
                self.assertEqual(mock.lock_count(), lock_count)
                self.assertFalse(any(isinstance(item, float) for item in mock.events))

    def test_registry_or_owner_drift_is_not_a_send(self):
        mock = MockRuntime(locks=[None, busy(), None], reads=[[], [{"root": ROOT, "workerId": WORKER, "socket": OTHER}]])
        with self.assertRaisesRegex(RuntimeError, "TASK_SOCKET_REGISTRY_CHANGED"):
            mock.stop()
        self.assertEqual(mock.rpcs, [])

        mock = MockRuntime(locks=[busy()], opens=[None, FileNotFoundError(errno.ENOENT, "gone")])
        with self.assertRaisesRegex(RuntimeError, "TASK_SOCKET_REGISTRY_CHANGED: queued recall not sent"):
            mock.stop()
        self.assertEqual(mock.rpcs, [])

        mock = MockRuntime(locks=[busy(), None], rows=[{"commandId": "original", "projectId": "other",
                                                        "workerId": WORKER, "socketPath": SOCKET}])
        with self.assertRaisesRegex(ValueError, "TASK_OWNER_MISMATCH"):
            mock.stop()
        self.assertEqual(mock.rpcs, [])

        mock = MockRuntime(controllers=[OTHER])
        with self.assertRaisesRegex(ValueError, "TASK_SOCKET_OWNER_MISMATCH"):
            mock.stop()
        self.assertEqual(mock.rpcs, [])

    def test_post_send_contention_and_lost_rpc_response_never_repeat_the_write(self):
        for mock in (MockRuntime(locks=[None, None, busy()]), MockRuntime(rpc_error=busy())):
            with self.subTest(mock=mock):
                with self.assertRaises(BlockingIOError):
                    mock.stop()
                self.assertEqual([action for action, _ in mock.rpcs], ["recall_queued"])
                self.assertFalse(any(isinstance(item, float) for item in mock.events))

    def test_ordinary_stop_still_has_single_read_attempt_and_existing_cancel_path(self):
        ordinary = {**COMMAND, "queuedRecallOnly": False}
        mock = MockRuntime(locks=[busy()])
        with self.assertRaises(BlockingIOError):
            mock.stop(ordinary)
        self.assertEqual(mock.lock_count(), 1)
        self.assertEqual(mock.rpcs, [])

        mock = MockRuntime()
        self.assertEqual(mock.stop(ordinary)["status"], "completed")
        self.assertEqual([action for action, _ in mock.rpcs], ["cancel"])
        self.assertFalse(any(isinstance(item, float) for item in mock.events))


if __name__ == "__main__":
    unittest.main(verbosity=2)
