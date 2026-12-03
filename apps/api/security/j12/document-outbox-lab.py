"""Disposable synthetic object-store/outbox model; not an actual Storage adapter."""
import hashlib
import sqlite3
import tempfile
import os
from pathlib import Path
assert os.getuid()!=0
os.umask(0o077)
with tempfile.TemporaryDirectory(prefix="panokit-outbox-",dir="/tmp") as tmp:
    root=Path(tmp)
    store=root/"objects"
    store.mkdir(mode=0o700)
    db=root/"metadata.sqlite"
    c=sqlite3.connect(db,isolation_level=None)
    c.executescript("""
    CREATE TABLE docs(id TEXT PRIMARY KEY, object_key TEXT UNIQUE NOT NULL,
      digest TEXT NOT NULL, generation INTEGER NOT NULL, expires INTEGER NOT NULL,
      state TEXT NOT NULL CHECK(state IN ('ready','deleting','purged')),
      hold INTEGER NOT NULL DEFAULT 0, refs INTEGER NOT NULL DEFAULT 0, leases INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE outbox(id TEXT PRIMARY KEY, generation INTEGER NOT NULL, object_key TEXT NOT NULL,
      digest TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','claimed','blocked','done')));
    CREATE TABLE audit(id TEXT NOT NULL, generation INTEGER NOT NULL, event TEXT NOT NULL,
      PRIMARY KEY(id,generation,event));
    """)
    def digest(b): return hashlib.sha256(b).hexdigest()
    def seed(id,expires=100):
        assert id.isalnum()
        key="fixture-"+id
        b=("synthetic "+id).encode()
        (store/key).write_bytes(b)
        c.execute("INSERT INTO docs(id,object_key,digest,generation,expires,state) VALUES(?,?,?,1,?,'ready')",(id,key,digest(b),expires))
        return store/key
    def doc(id): return c.execute("SELECT object_key,digest,generation,expires,state,hold,refs,leases FROM docs WHERE id=?",(id,)).fetchone()
    def job(id): return c.execute("SELECT generation,object_key,digest,status FROM outbox WHERE id=?",(id,)).fetchone()
    def eligible(d,now): return d and d[3]<=now and d[4]=="ready" and d[5:]==(0,0,0)
    def enqueue(id,now):
        c.execute("BEGIN IMMEDIATE")
        try:
            d=doc(id)
            if not eligible(d,now):
                c.execute("COMMIT");return False
            c.execute("INSERT INTO outbox VALUES(?,?,?,?,'pending') ON CONFLICT(id) DO NOTHING",(id,d[2],d[0],d[1]))
            c.execute("COMMIT");return True
        except BaseException:
            c.execute("ROLLBACK");raise
    def protect(id,col):
        assert col in ("hold","refs","leases")
        return c.execute("UPDATE docs SET "+col+"=1 WHERE id=? AND state='ready'",(id,)).rowcount==1
    def claim(id,now):
        c.execute("BEGIN IMMEDIATE")
        try:
            j=job(id);d=doc(id)
            if j is None or j[3] in ("done","blocked"):
                c.execute("COMMIT");return False
            identity=(d[2],d[0],d[1])
            if j[:3]!=identity or (j[3]=="pending" and not eligible(d,now)):
                c.execute("UPDATE outbox SET status='blocked' WHERE id=?",(id,))
                c.execute("COMMIT");return False
            if j[3]=="pending":
                c.execute("UPDATE docs SET state='deleting' WHERE id=?",(id,))
                c.execute("UPDATE outbox SET status='claimed' WHERE id=?",(id,))
            else: assert d[4]=="deleting"
            c.execute("COMMIT");return True
        except BaseException:
            c.execute("ROLLBACK");raise
    def execute(id,now,crash=False):
        if not claim(id,now): return "no-op"
        j=job(id)
        key=j[1]
        assert key=="fixture-"+id and id.isalnum()
        obj=store/key
        if obj.exists():
            if digest(obj.read_bytes())!=j[2]: return "mismatch"
            obj.unlink()
        if crash: return "interrupted"
        c.execute("BEGIN IMMEDIATE")
        try:
            assert job(id)==j and doc(id)[4]=="deleting"
            c.execute("UPDATE docs SET state='purged' WHERE id=?",(id,))
            c.execute("UPDATE outbox SET status='done' WHERE id=?",(id,))
            c.execute("INSERT INTO audit VALUES(?,?,'purged')",(id,j[0]))
            c.execute("COMMIT");return "purged"
        except BaseException:
            c.execute("ROLLBACK");raise
    def read(id,now):
        d=doc(id)
        return d[4]=="ready" and now<d[3]
    n=0
    def check(name,condition):
        global n
        assert condition,name
        n+=1
        print("OUTBOX_LAB_PASS",name,flush=True)
    check("private-fixture-directory",store.stat().st_mode&0o777==0o700)
    fresh=seed("fresh",200)
    check("future-not-enqueued",not enqueue("fresh",100) and read("fresh",100))
    check("expiry-refuses-read",not read("fresh",200))
    for name,col in [("latehold","hold"),("lateref","refs"),("latelease","leases")]:
        p=seed(name);assert enqueue(name,100) and protect(name,col)
        check(name+"-before-claim-blocks",execute(name,100)=="no-op" and p.exists() and job(name)[3]=="blocked")
    p=seed("stale");assert enqueue("stale",100)
    c.execute("UPDATE docs SET generation=2 WHERE id='stale'")
    check("generation-fence",execute("stale",100)=="no-op" and p.exists())
    p=seed("crash");assert enqueue("crash",100)
    check("crash-after-object-removal",execute("crash",100,True)=="interrupted" and not p.exists() and doc("crash")[4]=="deleting" and job("crash")[3]=="claimed")
    check("no-new-lease-after-fence",not protect("crash","leases") and not read("crash",1))
    check("no-new-hold-after-fence",not protect("crash","hold"))
    check("retry-missing-object-finalizes",execute("crash",100)=="purged" and job("crash")[3]=="done")
    check("replay-no-duplicate-audit",execute("crash",100)=="no-op" and c.execute("SELECT count(*) FROM audit WHERE id='crash'").fetchone()[0]==1)
    p=seed("changed");assert enqueue("changed",100);p.write_bytes(b"replacement fixture")
    check("unexpected-object-digest-fails-closed",execute("changed",100)=="mismatch" and p.read_bytes()==b"replacement fixture" and doc("changed")[4]=="deleting")
    check("unrelated-object-preserved",fresh.read_bytes()==b"synthetic fresh")
    assert n==14,n
    print("A3_OUTBOX_FIXTURE_LAB_PASS",n,flush=True)
    c.close()
