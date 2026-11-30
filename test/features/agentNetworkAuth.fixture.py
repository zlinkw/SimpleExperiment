import ast
import hmac
import os
import sys
from pathlib import Path
from urllib.parse import urlparse, unquote

source = Path(sys.argv[1]).read_text(encoding="utf-8")
def method(name, next_name):
    start = source.index("        def " + name + "(")
    end = source.index("        def " + next_name + "(", start)
    return "\n".join(line[4:] for line in source[start:end].splitlines())

namespace = {"hmac": hmac, "os": os, "urlparse": urlparse, "unquote": unquote, "token": "secret", "root": "/project",
             "TENSORBOARD_PROJECT_PREFIX": "/tb-project", "TENSORBOARD_BROWSER_PREFIX": "/tb-browser"}
exec("class Fake:\n" + method("localhost_only", "authorized") + "\n" + method("authorized", "send_json")
     + "\n" + method("reject_if_needed", "do_GET"), namespace)
Fake = namespace["Fake"]
def check(host, configured, headers, expected):
    namespace["token"] = configured
    obj = Fake()
    obj.client_address = (host, 42)
    obj.headers = headers
    obj.path = "/api/health"
    sent = []
    obj.send_json = lambda value, status=200: sent.append((value, status))
    assert obj.reject_if_needed() is expected
    if expected: assert sent and sent[0][1] in (401, 403)

check("127.0.0.1", "", {}, False)
check("127.0.0.1", "secret", {}, True)
check("10.0.0.5", "", {}, True)
check("10.0.0.5", "secret", {}, True)
check("10.0.0.5", "secret", {"Authorization": "Bearer wrong"}, True)
check("10.0.0.5", "secret", {"X-Simple-Agent-Token": "secret"}, False)
check("10.0.0.5", "secret", {"Authorization": "Bearer secret"}, False)
obj = Fake()
namespace["token"] = "secret"
obj.client_address = ("10.0.0.5", 42)
obj.headers = {"X-Simple-Agent-Token": "secret", "X-Simple-Project-Root": "/other"}
obj.path = "/api/tasks"
sent = []
obj.send_json = lambda value, status=200: sent.append((value, status))
assert obj.reject_if_needed() is True and sent[0][1] == 403
tree = ast.parse("class Capture:\n" + method("do_GET", "do_POST"))
guard = tree.body[0].body[0]
guard.body = guard.body[:3] + [ast.Return(value=ast.Constant(True))]
exec(compile(ast.fix_missing_locations(tree), "fake-handler", "exec"), namespace)
Fake.do_GET = namespace["Capture"].do_GET
for host, configured, headers, allowed in [
        ("127.0.0.1", "secret", {}, True), ("10.0.0.5", "", {}, False),
        ("10.0.0.5", "secret", {}, False), ("10.0.0.5", "secret", {"Authorization": "Bearer secret"}, True)]:
    namespace["token"] = configured
    obj = Fake(); obj.client_address = (host, 42); obj.headers = headers; obj.path = "/api/worker/availability"
    sent = []; obj.send_json = lambda value, status=200: sent.append((value, status))
    assert bool(obj.do_GET()) is allowed
    if not allowed: assert sent and sent[0][1] == 403
print("ok")
