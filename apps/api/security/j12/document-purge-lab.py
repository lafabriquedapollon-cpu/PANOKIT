"""SQLite synthetic private blob/metadata transaction model, not Supabase."""
import hashlib
import os
from pathlib import Path
import sqlite3
import tempfile

assert os.getuid()!=0
os.umask(0o077)
passed=0
def check(name, cond):
    global passed
    assert cond, name
    passed+=1
    print("PURGE_LAB_PASS",name,flush=True)

with tempfile.TemporaryDirectory(prefix="a3-private-",dir="/tmp") as directory:
    root=Path(directory)
    db=root/"fixture.sqlite"
    def connection():
        c=sqlite3.connect(db, timeout=.05, isolation_level=None)
        c.execute("PRAGMA foreign_keys=ON")
        return c
    a=connection()
    a.executescript("""
    CREATE TABLE objects(id TEXT PRIMARY KEY, digest TEXT NOT NULL, payload BLOB NOT NULL);
    CREATE TABLE documents(id TEXT PRIMARY KEY, object_id TEXT UNIQUE REFERENCES objects(id),
      state TEXT NOT NULL CHECK(state IN ('ready','quarantine','revoked','purged')),
      retain_until INTEGER NOT NULL, hold INTEGER NOT NULL CHECK(hold IN (0,1)),
      refs INTEGER NOT NULL CHECK(refs>=0), leases INTEGER NOT NULL CHECK(leases>=0),
      generation INTEGER NOT NULL CHECK(generation>0));
    CREATE TABLE queue(doc_id TEXT PRIMARY KEY REFERENCES documents(id), generation INTEGER NOT NULL,
      object_id TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','blocked','done')));
    CREATE TABLE audit(doc_id TEXT NOT NULL, generation INTEGER NOT NULL,
      event TEXT NOT NULL, PRIMARY KEY(doc_id,generation,event));
    """)
    b=connection()
    def seed(doc,until=100,hold=0,refs=0,leases=0,state="ready"):
        obj="fixture-"+doc
        payload=("synthetic "+doc).encode()
        a.execute("INSERT INTO objects VALUES(?,?,?)",(obj,hashlib.sha256(payload).hexdigest(),payload))
        a.execute("INSERT INTO documents VALUES(?,?,?,?,?,?,?,1)",(doc,obj,state,until,hold,refs,leases))
        return obj
    def get(c,doc):
        return c.execute("SELECT object_id,state,retain_until,hold,refs,leases,generation FROM documents WHERE id=?",(doc,)).fetchone()
    def eligible(row,now):
        return row is not None and row[0] is not None and row[1] in ("ready","quarantine","revoked") and row[2]<=now and row[3:6]==(0,0,0)
    def read(c,doc,now):
        row=get(c,doc)
        if row is None or row[1]!="ready" or row[2]<=now:
            return None
        return c.execute("SELECT payload FROM objects WHERE id=?",(row[0],)).fetchone()[0]
    def enqueue(c,doc,now):
        c.execute("BEGIN IMMEDIATE")
        try:
            row=get(c,doc)
            if not eligible(row,now):
                c.execute("ROLLBACK");return False
            c.execute("INSERT INTO queue VALUES(?,?,?,'pending') ON CONFLICT(doc_id) DO NOTHING",(doc,row[6],row[0]))
            c.execute("COMMIT");return True
        except BaseException:
            c.execute("ROLLBACK");raise
    def purge(c,doc,now,inject=False):
        c.execute("BEGIN IMMEDIATE")
        try:
            job=c.execute("SELECT generation,object_id,status FROM queue WHERE doc_id=?",(doc,)).fetchone()
            if job is None or job[2]!="pending":
                c.execute("COMMIT");return "no-op"
            row=get(c,doc)
            if not eligible(row,now) or (row[6],row[0])!=job[:2]:
                c.execute("UPDATE queue SET status='blocked' WHERE doc_id=?",(doc,))
                c.execute("COMMIT");return "blocked"
            c.execute("UPDATE documents SET object_id=NULL,state='purged' WHERE id=?",(doc,))
            c.execute("DELETE FROM objects WHERE id=?",(job[1],))
            if inject:
                raise RuntimeError("synthetic interruption")
            c.execute("INSERT INTO audit VALUES(?,?,'purged')",(doc,job[0]))
            c.execute("UPDATE queue SET status='done' WHERE doc_id=?",(doc,))
            c.execute("COMMIT");return "purged"
        except BaseException:
            c.execute("ROLLBACK");raise
    def exists(obj):
        return a.execute("SELECT count(*) FROM objects WHERE id=?",(obj,)).fetchone()[0]==1
    def status(doc):
        return a.execute("SELECT status FROM queue WHERE doc_id=?",(doc,)).fetchone()[0]
    try:
        check("private-directory-mode",root.stat().st_mode&0o777==0o700)
        check("private-db-mode",db.stat().st_mode&0o777==0o600)
        seed("fresh",until=200)
        check("ready-before-expiry",read(a,"fresh",100)==b"synthetic fresh")
        check("exact-expiry-denies-read",read(a,"fresh",200) is None)
        check("future-not-queued",not enqueue(a,"fresh",100))
        seed("quarantine",state="quarantine")
        check("quarantine-no-read",read(a,"quarantine",50) is None)
        for name,kwargs in [("held",{"hold":1}),("referenced",{"refs":1}),("leased",{"leases":1})]:
            obj=seed(name,**kwargs)
            check(name+"-not-queued",not enqueue(a,name,100) and exists(obj))
        obj=seed("latehold")
        assert enqueue(a,"latehold",100)
        b.execute("UPDATE documents SET hold=1 WHERE id='latehold'")
        check("hold-rechecked-under-lock",purge(a,"latehold",100)=="blocked" and exists(obj))
        for name,col in [("lateref","refs"),("latelease","leases")]:
            obj=seed(name);assert enqueue(a,name,100)
            b.execute("UPDATE documents SET "+col+"=1 WHERE id=?",(name,))
            check(name+"-rechecked-under-lock",purge(a,name,100)=="blocked" and exists(obj))
        obj=seed("stale")
        assert enqueue(a,"stale",100)
        b.execute("UPDATE documents SET generation=2 WHERE id='stale'")
        check("stale-generation-no-delete",purge(a,"stale",100)=="blocked" and exists(obj))
        obj=seed("rollback")
        assert enqueue(a,"rollback",100)
        try:
            purge(a,"rollback",100,inject=True)
        except RuntimeError:
            pass
        else:
            raise AssertionError("failure injection absent")
        check("rollback-restores-blob-and-metadata",exists(obj) and get(a,"rollback")[1]=="ready" and status("rollback")=="pending")
        check("retry-atomic-purge",purge(a,"rollback",100)=="purged" and not exists(obj) and get(a,"rollback")[1]=="purged" and status("rollback")=="done")
        check("replay-idempotent",purge(b,"rollback",100)=="no-op" and a.execute("SELECT count(*) FROM audit WHERE doc_id='rollback'").fetchone()[0]==1)
        obj=seed("race");assert enqueue(a,"race",100)
        b.execute("BEGIN IMMEDIATE");b.execute("UPDATE documents SET hold=1 WHERE id='race'")
        try:
            purge(a,"race",100)
        except sqlite3.OperationalError as e:
            assert "locked" in str(e)
        else:
            raise AssertionError("concurrent writer not excluded")
        b.execute("COMMIT")
        check("concurrent-hold-wins",purge(a,"race",100)=="blocked" and exists(obj))
        obj=seed("missing")
        check("no-job-no-delete",purge(a,"missing",100)=="no-op" and exists(obj))
        check("unrelated-object-preserved",exists("fixture-fresh"))
        assert passed==19,passed
        print("A3_PRIVATE_PURGE_SQLITE_LAB_PASS",passed,flush=True)
    finally:
        b.close();a.close()
