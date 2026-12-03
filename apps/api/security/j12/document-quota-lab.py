"""Synthetic runner-only cgroup v2 and bounded scratch filesystem checks."""
import errno
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

assert os.getuid() != 0
entry = next(x.split(":", 2)[2] for x in Path("/proc/self/cgroup").read_text().splitlines() if x.startswith("0::"))
assert entry != "/"
cg = Path("/sys/fs/cgroup") / entry.lstrip("/")
def read(name):
    return (cg / name).read_text().strip()
def counters(name):
    return {k: int(v) for k, v in (line.split() for line in read(name).splitlines())}
assert int(read("memory.max")) == 128 * 1024 * 1024
assert read("memory.swap.max") == "0"
assert int(read("pids.max")) == 16
quota, period = map(int, read("cpu.max").split())
assert quota * 2 == period
print("CGROUP_LIMITS_PASS memory=128MiB swap=0 pids=16 cpu=50%", flush=True)

children = []
def spawn(code):
    p = subprocess.Popen([sys.executable, "-c", code], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    children.append(p)
    return p
def cleanup():
    for p in children:
        if p.poll() is None:
            p.terminate()
    for p in children:
        try:
            p.wait(timeout=2)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait(timeout=2)
    children.clear()

try:
    before = counters("pids.events").get("max", 0)
    rejected = False
    for _ in range(24):
        try:
            spawn("import time; time.sleep(10)")
        except OSError as e:
            assert e.errno == errno.EAGAIN, e
            rejected = True
            break
    assert rejected and counters("pids.events")["max"] > before
    assert int(read("pids.current")) <= 16
    print("CGROUP_TASK_PRESSURE_PASS", len(children), flush=True)
finally:
    cleanup()

try:
    before = counters("cpu.stat")["nr_throttled"]
    for _ in range(2):
        spawn("import time; end=time.monotonic()+2; exec('while time.monotonic()<end: pass')")
    for p in children:
        assert p.wait(timeout=8) == 0
    after = counters("cpu.stat")["nr_throttled"]
    assert after > before, (before, after)
    print("CGROUP_CPU_THROTTLE_PASS", after - before, flush=True)
finally:
    cleanup()

# Two bounded allocations individually smaller than the group budget.
# Kernel pressure is confined to this disposable service.
try:
    before = counters("memory.events")["oom_kill"]
    code = "import time; x=bytearray(80*1024*1024); x[::4096]=b'x'*(len(x)//4096); time.sleep(8)"
    spawn(code)
    deadline = time.monotonic() + 4
    while int(read("memory.current")) < 75*1024*1024 and time.monotonic() < deadline:
        time.sleep(.05)
    assert int(read("memory.current")) >= 75*1024*1024
    spawn(code)
    deadline = time.monotonic()+5
    while counters("memory.events")["oom_kill"] == before and time.monotonic()<deadline:
        time.sleep(.05)
    assert counters("memory.events")["oom_kill"] > before
    print("CGROUP_AGGREGATE_MEMORY_PRESSURE_PASS", flush=True)
finally:
    cleanup()

with tempfile.TemporaryDirectory(dir="/tmp") as d:
    v = os.statvfs(d)
    assert v.f_blocks*v.f_frsize <= 1024*1024
    first = Path(d)/"first"
    second = Path(d)/"second"
    first.write_bytes(b"x"*(700*1024))
    try:
        second.write_bytes(b"x"*(700*1024))
    except OSError as e:
        assert e.errno == errno.ENOSPC, e
    else:
        raise AssertionError("scratch quota did not reject combined writes")
    assert first.stat().st_size == 700*1024
    print("TMPFS_AGGREGATE_DISK_PRESSURE_PASS", flush=True)
print("A3_SYSTEM_QUOTA_LAB_PASS", flush=True)
