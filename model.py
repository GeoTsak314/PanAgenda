# PanAgenda v3.2 (by G. Tsakalos 2026)
# Persistent model & invariants

import json, sqlite3, re
from pathlib import Path
from datetime import date, datetime, timezone
from contextlib import contextmanager
from threading import RLock
from uuid import uuid4




VERSION = "3.2"
SCHEMA_VERSION = 5
BASE = Path(__file__).resolve().parent
DEFAULTS = {
    "database": "panagenda.sqlite3", "statuses": ["Planning", "Waiting/Hold", "Ongoing"],
    "chances": ["v-area", "S out"],
    "sort": [{"key":"priority","asc":True},{"key":"name","asc":True}],
    "shortcuts":{"master":"Alt+Shift+T","project":"Alt+Shift+P","search":"Alt+Shift+F","gantt":"Alt+Shift+G","eagle":"Alt+Shift+E","week":"Alt+Shift+S"},
    "show_inactive":False, "show_finished":False, "password_hash":"","secret": ""
}
TYPES = ("master","project")
SORT_KEYS = ("priority","name","parent","child_load","status","initiate","deadline","kind","active","finished","chance","finished_at")
RELATIVE_SCHEMA = """
CREATE TABLE IF NOT EXISTS relatives (
 a INTEGER NOT NULL REFERENCES nodes(id), b INTEGER NOT NULL REFERENCES nodes(id),
 PRIMARY KEY(a,b), CHECK(a<b)
);
CREATE INDEX IF NOT EXISTS idx_relative_b ON relatives(b);
"""
SCHEMA = """
CREATE TABLE IF NOT EXISTS nodes (
 id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL CHECK(kind IN ('master','project')),
 title TEXT NOT NULL, parent_id INTEGER REFERENCES nodes(id), initiate TEXT, deadline TEXT,
 priority INTEGER NOT NULL CHECK(priority BETWEEN 0 AND 3), status TEXT NOT NULL, chance TEXT NOT NULL DEFAULT '',
 notes TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 deleted_at TEXT, trash_batch TEXT,
 finished INTEGER NOT NULL DEFAULT 0 CHECK(finished IN (0,1)), finished_at TEXT
);
CREATE TABLE IF NOT EXISTS dependencies (
 predecessor INTEGER NOT NULL REFERENCES nodes(id), successor INTEGER NOT NULL REFERENCES nodes(id),
 PRIMARY KEY(predecessor,successor), CHECK(predecessor<>successor)
);
CREATE TABLE IF NOT EXISTS trash_events (
 id TEXT PRIMARY KEY, created TEXT NOT NULL, edges TEXT NOT NULL DEFAULT '[]',
 reparents TEXT NOT NULL DEFAULT '[]', bridged TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS week_items (
 id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, weekday INTEGER NOT NULL CHECK(weekday BETWEEN 0 AND 6),
 start TEXT NOT NULL, end TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '',
 deleted_at TEXT, color TEXT NOT NULL DEFAULT '#b8ded8'
);
CREATE TABLE IF NOT EXISTS favorites (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL COLLATE NOCASE UNIQUE, criteria TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS undo_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT, created TEXT NOT NULL, label TEXT NOT NULL, changes TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_parent ON nodes(parent_id);
CREATE INDEX IF NOT EXISTS idx_trash ON nodes(deleted_at);
CREATE INDEX IF NOT EXISTS idx_finished ON nodes(finished,deleted_at);

""" + RELATIVE_SCHEMA


class Invalid(ValueError): pass

def merged_status(value):
    return "Waiting/Hold" if value in ("Waiting","Hold") else value

def stamp(): return datetime.now(timezone.utc).isoformat(timespec="seconds")
def rows(c, sql, params=()): return [dict(r) for r in c.execute(sql, params)]
def as_date(val):
    if not val: return None
    try: return date.fromisoformat(str(val)).isoformat()
    except ValueError: raise Invalid("Use a valid calendar date.")
def required(val, name, limit=300):
    val = str(val or "").strip()
    if not val: raise Invalid(f"{name} is required.")
    if len(val)>limit: raise Invalid(f"{name} is too long.")
    return val
def string(val, limit=20000):
    val = str(val or "")
    if len(val)>limit: raise Invalid("Text is too long.")
    return val
def idval(v):
    if v in (None,""): return None
    try: return int(v)
    except (ValueError,TypeError): raise Invalid("Invalid record ID.")
def check_dates(d):
    a,b=as_date(d.get("initiate")),as_date(d.get("deadline"))
    if a and b and a>b: raise Invalid("Initiate must not be later than deadline.")
    return a,b



class Store:
    def __init__(self, config_path=BASE/"panagenda_config.json"):
        self.config_path=Path(config_path)
        self.lock=RLock()
        self.cfg={**DEFAULTS}
        if self.config_path.exists():
            stored=json.loads(self.config_path.read_text(encoding="utf8"))
            self.cfg.update({k:v for k,v in stored.items() if k in DEFAULTS})
            self.cfg["shortcuts"]={k:self.cfg["shortcuts"].get(k,v) for k,v in DEFAULTS["shortcuts"].items()}
            self.cfg["sort"]=[item for item in self.cfg["sort"] if item.get("key") in SORT_KEYS][:3] or list(DEFAULTS["sort"])
        self.cfg["statuses"]=list(dict.fromkeys(merged_status(v) for v in self.cfg["statuses"]))
        if not self.cfg["secret"]:
            from secrets import token_hex
            self.cfg["secret"]=token_hex(32)
        self.init_db(self.path)
        self.save_config()
    @property
    def path(self):
        p=Path(self.cfg["database"]).expanduser()
        return p if p.is_absolute() else self.config_path.parent/p
    def init_db(self,p):
        p=Path(p)
        if not p.parent.exists(): raise Invalid("Database directory does not exist on the server.")
        if p.exists() and not p.is_file(): raise Invalid("Database path must be a file.")
        c=sqlite3.connect(p, timeout=10)
        try:
            tables={r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")}
            version=c.execute("PRAGMA user_version").fetchone()[0]
            if tables or version:
                if version not in (4,SCHEMA_VERSION):
                    raise Invalid("This database is not compatible with PanAgenda v3.2. Select a new, empty database file; the old database will not be changed.")
                if not {"nodes","dependencies","week_items","trash_events","favorites","undo_log"}.issubset(tables):
                    raise Invalid("The selected file is not a valid PanAgenda database.")
                if version==4:
                    # Additive migration from v3.0/v3.1: existing tables and Undo snapshots stay unchanged.
                    c.executescript(f"BEGIN IMMEDIATE;\n{RELATIVE_SCHEMA}\nPRAGMA user_version={SCHEMA_VERSION};\nCOMMIT;")
                elif "relatives" not in tables:
                    raise Invalid("The selected file is missing the PanAgenda relatives table.")
                self.merge_waiting_hold(c)
                return
            # Initialize new/empty files; only schema 4 supports the additive upgrade.
            c.execute("PRAGMA journal_mode=WAL")
            c.executescript(f"BEGIN IMMEDIATE;\n{SCHEMA}\nPRAGMA user_version={SCHEMA_VERSION};\nCOMMIT;")
        finally: c.close()
    @staticmethod
    def merge_waiting_hold(c):
        """One targeted status vocabulary update, without changing DB structure."""
        def criteria(raw):
            q=json.loads(raw)
            status=merged_status(q.get("status",""))
            if status==q.get("status",""):return raw
            q["status"]=status
            return json.dumps(q,ensure_ascii=False)
        # Normalize the entire persisted journal as well, so older Undo
        # operations cannot resurrect obsolete statuses or fail validation.
        with c:
            c.execute("BEGIN IMMEDIATE")
            c.execute("UPDATE nodes SET status='Waiting/Hold' WHERE status IN ('Waiting','Hold')")
            for i,raw in c.execute("SELECT id,criteria FROM favorites").fetchall():
                new=criteria(raw)
                if new!=raw:c.execute("UPDATE favorites SET criteria=? WHERE id=?",(new,i))
            for i,raw in c.execute("SELECT id,changes FROM undo_log").fetchall():
                changes=json.loads(raw)
                for table in ("nodes","favorites"):
                    if table not in changes:continue
                    for item in changes[table]:
                        for side in ("old","new"):
                            row=item[side]
                            if row is not None:
                                if table=="nodes":row["status"]=merged_status(row["status"])
                                else:row["criteria"]=criteria(row["criteria"])
                    changes[table]=[item for item in changes[table] if item["old"]!=item["new"]]
                    if not changes[table]:del changes[table]
                if not changes:c.execute("DELETE FROM undo_log WHERE id=?",(i,))
                elif changes!=json.loads(raw):c.execute("UPDATE undo_log SET changes=? WHERE id=?",(json.dumps(changes,ensure_ascii=False),i))
    def save_config(self):
        temp=self.config_path.with_suffix(".tmp")
        temp.write_text(json.dumps(self.cfg,indent=2,ensure_ascii=False)+"\n",encoding="utf8")
        try: temp.chmod(0o600)
        except OSError: pass
        temp.replace(self.config_path)
    # A compact persistent journal: only changed rows are saved, not whole databases.
    JOURNALED={"nodes":("id",),"dependencies":("predecessor","successor"),"relatives":("a","b"),"trash_events":("id",),"week_items":("id",),"favorites":("id",)}
    def snapshot(self,c):
        return {t:{tuple(r[k] for k in keys):r for r in rows(c,f"SELECT * FROM {t}")} for t,keys in self.JOURNALED.items()}
    def record_undo(self,c,before,label):
        after=self.snapshot(c); changes={}
        for table in self.JOURNALED:
            a,b=before[table],after[table]
            diff=[{"old":a.get(k),"new":b.get(k)} for k in a.keys()|b.keys() if a.get(k)!=b.get(k)]
            if diff:changes[table]=diff
        if changes:
            c.execute("INSERT INTO undo_log(created,label,changes) VALUES (?,?,?)",(stamp(),label,json.dumps(changes,ensure_ascii=False)))
            c.execute("DELETE FROM undo_log WHERE id NOT IN (SELECT id FROM undo_log ORDER BY id DESC LIMIT 100)")
    @contextmanager
    def db(self,write=False,label=None):
        with self.lock:
            c=sqlite3.connect(self.path,timeout=10)
            c.row_factory=sqlite3.Row
            c.execute("PRAGMA foreign_keys=ON")
            try:
                c.execute("BEGIN IMMEDIATE" if write else "BEGIN")
                before=self.snapshot(c) if label else None
                yield c
                if label:self.record_undo(c,before,label)
                c.commit()
            except:
                c.rollback()
                raise
            finally: c.close()
    def undo(self,expected=None):
        with self.db(True) as c:
            event=c.execute("SELECT * FROM undo_log ORDER BY id DESC LIMIT 1").fetchone()
            if not event:raise Invalid("Nothing to undo.")
            if expected is not None and int(expected)!=event["id"]:raise Invalid("The last change has changed on another device. Refresh before undoing.")
            changes=json.loads(event["changes"])
            c.execute("PRAGMA defer_foreign_keys=ON")
            # Validate exact post-action values before changing anything.
            for t,items in changes.items():
                keys=self.JOURNALED[t]
                for change in items:
                    row=change["new"] or change["old"]
                    cur=c.execute(f"SELECT * FROM {t} WHERE "+" AND ".join(k+"=?" for k in keys),[row[k] for k in keys]).fetchone()
                    if (dict(cur) if cur else None)!=change["new"]:raise Invalid("The data changed outside PanAgenda. Undo cannot safely restore it.")
            # Delete rows created by the action first; then recreate or update original rows.
            for t,items in changes.items():
                keys=self.JOURNALED[t]
                for change in items:
                    if change["old"] is None:
                        c.execute(f"DELETE FROM {t} WHERE "+" AND ".join(k+"=?" for k in keys),[change["new"][k] for k in keys])
            for t,items in changes.items():
                keys=self.JOURNALED[t]
                for change in items:
                    old=change["old"]
                    if old is None:continue
                    cols=list(old)
                    if change["new"] is None:
                        c.execute(f"INSERT INTO {t}("+",".join(cols)+") VALUES ("+",".join("?" for _ in cols)+")",[old[k] for k in cols])
                    else:
                        nonkeys=[k for k in cols if k not in keys]
                        if nonkeys:c.execute(f"UPDATE {t} SET "+",".join(k+"=?" for k in nonkeys)+" WHERE "+" AND ".join(k+"=?" for k in keys),[old[k] for k in nonkeys]+[old[k] for k in keys])
            self.finished_ok(c)
            c.execute("DELETE FROM undo_log WHERE id=?",(event["id"],))
            return {"label":event["label"]}
    def public_config(self):
        return {k:v for k,v in self.cfg.items() if k not in ("secret","password_hash")}
    def settings(self,d):
        with self.lock:
            new={**self.cfg}
            for key in ("statuses","chances"):
                if key in d:
                    vals=list(dict.fromkeys(required(v,key,100) for v in d[key]))
                    if key=="statuses":vals=list(dict.fromkeys(merged_status(v) for v in vals))
                    if not vals: raise Invalid(f"{key.capitalize()} must contain at least one value.")
                    new[key]=vals
            if "sort" in d:
                if not isinstance(d["sort"],list) or not 1<=len(d["sort"])<=3: raise Invalid("Choose one to three sorting levels.")
                for s in d["sort"]:
                    if s.get("key") not in SORT_KEYS: raise Invalid("Invalid sort field.")
                new["sort"]=[{"key":s["key"],"asc":bool(s.get("asc",True))} for s in d["sort"]]
            if "show_inactive" in d: new["show_inactive"]=bool(d["show_inactive"])
            if "show_finished" in d: new["show_finished"]=bool(d["show_finished"])
            if "shortcuts" in d:
                new["shortcuts"]={k:string(d["shortcuts"].get(k,""),40) for k in DEFAULTS["shortcuts"]}
            if "database" in d:
                new["database"]=required(d["database"],"Database path",4096)
                p=Path(new["database"]).expanduser()
                self.init_db(p if p.is_absolute() else self.config_path.parent/p)
            old=self.cfg
            self.cfg=new
            try:self.save_config()
            except: self.cfg=old; raise
            return self.public_config()
    def state(self):
        with self.db() as c:
            n=rows(c,"SELECT * FROM nodes WHERE deleted_at IS NULL ORDER BY id")
            edges=rows(c,"SELECT * FROM dependencies ORDER BY predecessor,successor")
            relatives=rows(c,"""SELECT r.a,r.b FROM relatives r
                JOIN nodes a ON a.id=r.a JOIN nodes b ON b.id=r.b
                WHERE a.deleted_at IS NULL AND b.deleted_at IS NULL ORDER BY r.a,r.b""")
            week=rows(c,"SELECT * FROM week_items WHERE deleted_at IS NULL ORDER BY weekday,start,id")
            config=self.public_config()
            favs=rows(c,"SELECT * FROM favorites ORDER BY name COLLATE NOCASE,id")
            for f in favs:f["criteria"]=json.loads(f["criteria"])
            history=c.execute("SELECT id,label FROM undo_log ORDER BY id DESC LIMIT 1").fetchone()
            undo=dict(history) if history else None
        rollup(n)
        return {"nodes":n,"edges":edges,"relatives":relatives,"week":week,"config":config,"favorites":favs,"undo":undo}
    def live(self,c,i):
        row=c.execute("SELECT * FROM nodes WHERE id=? AND deleted_at IS NULL",(i,)).fetchone()
        if row is None: raise Invalid("Node no longer exists or is in Trash.")
        return dict(row)
    def parent_ok(self,c,kind,p,node_id=None):
        if kind=="master":
            if p is not None: raise Invalid("Master projects cannot have parents.")
            return
        if p is None: raise Invalid("Choose a parent.")
        parent=self.live(c,p)
        if kind!="project" or parent["kind"] not in ("master","project"):
            raise Invalid("Invalid parent type.")
        seen=set()
        while parent:
            if parent["id"]==node_id or parent["id"] in seen: raise Invalid("This move would create a hierarchy cycle.")
            seen.add(parent["id"])
            parent=self.live(c,parent["parent_id"]) if parent["parent_id"] else None
    def node_values(self,c,d,kind,i=None):
        p=idval(d.get("parent_id")); self.parent_ok(c,kind,p,i)
        a,b=check_dates(d)
        try: priority=int(d.get("priority",2))
        except (TypeError,ValueError): raise Invalid("Invalid priority.")
        if priority not in range(4): raise Invalid("Priority must be 0–3.")
        status=merged_status(required(d.get("status") or self.cfg["statuses"][0],"Status",100))
        chance=string(d.get("chance"),100) if kind=="project" else ""
        old=self.live(c,i) if i else {}
        if status not in self.cfg["statuses"] and status!=old.get("status"): raise Invalid("Select a valid status.")
        if chance and chance not in self.cfg["chances"] and chance!=old.get("chance"): raise Invalid("Select a valid chance.")
        finished=int(kind!="master" and bool(d.get("finished",old.get("finished",False))))
        finished_at=(old.get("finished_at") or date.today().isoformat()) if finished else None
        return (required(d.get("title"),"Title"),p,a,b,priority,status,chance,string(d.get("notes")),int(kind=="master" or bool(d.get("active",old.get("active",True)))),finished,finished_at)
    def edge_ok(self,c,a,b):
        if a==b: raise Invalid("A node cannot depend on itself.")
        ka,kb=self.live(c,a)["kind"],self.live(c,b)["kind"]
        if ka!="project" or kb!="project":
            raise Invalid("Master projects cannot have predecessors or successors.")
        # Adding a→b is invalid if a is already reachable from b.
        q=[b]; seen=set()
        while q:
            x=q.pop()
            if x==a: raise Invalid("This dependency would create a cycle.")
            if x not in seen:
                seen.add(x); q.extend(r[0] for r in c.execute("SELECT successor FROM dependencies WHERE predecessor=?",(x,)))
    def add_edge(self,c,a,b):
        self.edge_ok(c,a,b)
        c.execute("INSERT OR IGNORE INTO dependencies VALUES (?,?)",(a,b))
    def relative_ok(self,c,a,b):
        if a==b: raise Invalid("A project cannot be relative to itself.")
        if self.live(c,a)["kind"]!="project" or self.live(c,b)["kind"]!="project":
            raise Invalid("Relative links are between Projects only.")
    def add_relative(self,c,a,b):
        self.relative_ok(c,a,b)
        c.execute("INSERT OR IGNORE INTO relatives(a,b) VALUES (?,?)",tuple(sorted((a,b))))
    def set_relatives(self,c,i,requested):
        # A symmetric pair is stored once; either endpoint sees the same link.
        if not isinstance(requested,list): raise Invalid("Select a list of relative projects.")
        desired=set(idval(x) for x in requested)
        for j in desired:self.relative_ok(c,i,j)
        # Ignore links to Trash while editing; they become visible again on restore.
        current={r[0] for r in c.execute("""SELECT CASE WHEN r.a=? THEN r.b ELSE r.a END
             FROM relatives r JOIN nodes n ON n.id=CASE WHEN r.a=? THEN r.b ELSE r.a END
             WHERE (r.a=? OR r.b=?) AND n.deleted_at IS NULL""",(i,i,i,i))}
        for j in current-desired:
            c.execute("DELETE FROM relatives WHERE a=? AND b=?",tuple(sorted((i,j))))
        for j in desired-current:self.add_relative(c,i,j)
    def remove_relative(self,a,b):
        a,b=idval(a),idval(b)
        with self.db(True,"Remove relative link") as c:
            self.relative_ok(c,a,b)
            c.execute("DELETE FROM relatives WHERE a=? AND b=?",tuple(sorted((a,b))))
    def save_node(self,d,i=None):
        with self.db(True,"Edit node" if i else "Create node") as c:
            kind=self.live(c,i)["kind"] if i else d.get("kind")
            if kind not in TYPES: raise Invalid("Invalid node type.")
            vals=self.node_values(c,d,kind,i)
            columns="title,parent_id,initiate,deadline,priority,status,chance,notes,active,finished,finished_at"
            if i:
                c.execute("UPDATE nodes SET "+",".join(k+"=?" for k in columns.split(","))+" WHERE id=?",vals+(i,))
            else:
                i=c.execute("INSERT INTO nodes(kind,"+columns+") VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",(kind,)+vals).lastrowid
            if "predecessors" in d or "successors" in d:
                preds=d.get("predecessors")
                succs=d.get("successors")
                if preds is not None: c.execute("DELETE FROM dependencies WHERE successor=?",(i,))
                if succs is not None: c.execute("DELETE FROM dependencies WHERE predecessor=?",(i,))
                for a in (preds or []): self.add_edge(c,idval(a),i)
                for b in (succs or []): self.add_edge(c,i,idval(b))
            if "relatives" in d:self.set_relatives(c,i,d["relatives"])
            if d.get("finish_descendants") and kind=="project" and vals[-2]:
                # Explicitly confirmed project completion; keep prior completion dates.
                c.execute("""WITH RECURSIVE descendants(id) AS (
                  SELECT id FROM nodes WHERE parent_id=? AND deleted_at IS NULL
                  UNION ALL SELECT n.id FROM nodes n JOIN descendants x ON n.parent_id=x.id WHERE n.deleted_at IS NULL
                ) UPDATE nodes SET finished=1,finished_at=?
                  WHERE id IN (SELECT id FROM descendants) AND finished=0""",(i,date.today().isoformat()))
            self.finished_ok(c)
            return i
    def move(self,i,p):
        with self.db(True,"Move node") as c:
            n=self.live(c,i); self.parent_ok(c,n["kind"],p,i)
            c.execute("UPDATE nodes SET parent_id=? WHERE id=?",(p,i))
            self.finished_ok(c)
    def remove_edge(self,a,b):
        with self.db(True,"Remove dependency") as c:
            self.live(c,a); self.live(c,b)
            c.execute("DELETE FROM dependencies WHERE predecessor=? AND successor=?",(a,b))
    def delete_node(self,i,d):
        with self.db(True,"Delete node") as c:
            n=self.live(c,i)
            kids=rows(c,"SELECT * FROM nodes WHERE parent_id=? AND deleted_at IS NULL",(i,))
            mode=d.get("children","none")
            if mode not in ("none","cascade","promote","reparent"): raise Invalid("Invalid deletion option.")
            deleted={i}; reparents=[]
            if kids:
                if mode=="cascade":
                    q=[r["id"] for r in kids]
                    while q:
                        x=q.pop(); deleted.add(x)
                        q.extend(r[0] for r in c.execute("SELECT id FROM nodes WHERE parent_id=? AND deleted_at IS NULL",(x,)))
                else:
                    if mode not in ("promote","reparent"): raise Invalid("Choose what happens to the children.")
                    destination=n["parent_id"] if mode=="promote" else idval(d.get("destination"))
                    if destination==i: raise Invalid("Cannot move children to the deleted node.")
                    for k in kids:
                        self.parent_ok(c,k["kind"],destination,k["id"])
                        reparents.append({"id":k["id"],"from":i,"to":destination})
                    for k in kids: c.execute("UPDATE nodes SET parent_id=? WHERE id=?",(destination,k["id"]))
            # Ensure every promoted/reparented child's final ancestor is live.
            for r in reparents:
                p=r["to"]
                while p:
                    if p in deleted: raise Invalid("Choose a destination outside the deleted hierarchy.")
                    p=self.live(c,p)["parent_id"]
            all_edges=rows(c,"SELECT * FROM dependencies")
            removed=[e for e in all_edges if e["predecessor"] in deleted or e["successor"] in deleted]
            c.executemany("DELETE FROM dependencies WHERE predecessor=? AND successor=?",[(e["predecessor"],e["successor"]) for e in removed])
            bridged=[]
            if d.get("bridge"):
                adj={}
                for e in removed: adj.setdefault(e["predecessor"],[]).append(e["successor"])
                for a in adj:
                    if a in deleted: continue
                    q=[x for x in adj[a] if x in deleted]; visited=set()
                    while q:
                        x=q.pop()
                        if x in visited: continue
                        visited.add(x)
                        for b in adj.get(x,[]):
                            if b in deleted: q.append(b)
                            else:
                                if not c.execute("SELECT 1 FROM dependencies WHERE predecessor=? AND successor=?",(a,b)).fetchone():
                                    self.add_edge(c,a,b); bridged.append({"predecessor":a,"successor":b})
            batch=uuid4().hex; t=stamp()
            c.execute("INSERT INTO trash_events VALUES (?,?,?,?,?)",(batch,t,json.dumps(removed),json.dumps(reparents),json.dumps(bridged)))
            c.executemany("UPDATE nodes SET deleted_at=?,trash_batch=? WHERE id=?",[(t,batch,x) for x in deleted])
            self.finished_ok(c)
            return len(deleted)
    def trash(self):
        with self.db() as c:
            return {"nodes":rows(c,"SELECT * FROM nodes WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC,id"),"week":rows(c,"SELECT * FROM week_items WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC,id")}
    def restore(self,i,override=None):
        with self.db(True,"Restore node") as c:
            n=c.execute("SELECT * FROM nodes WHERE id=? AND deleted_at IS NOT NULL",(i,)).fetchone()
            if not n: raise Invalid("Record is not in Trash.")
            p=idval(override) if override is not None else n["parent_id"]
            self.parent_ok(c,n["kind"],p,i)
            c.execute("UPDATE nodes SET deleted_at=NULL,trash_batch=NULL,parent_id=? WHERE id=?",(p,i))
            # Reconnect saved dependencies when both endpoints exist and rule checks pass.
            skipped=0; restored=0
            for event in rows(c,"SELECT id,edges FROM trash_events"):
                remaining=[]
                for e in json.loads(event["edges"]):
                    a,b=e["predecessor"],e["successor"]
                    if i not in (a,b):
                        remaining.append(e); continue
                    try:
                        self.live(c,a); self.live(c,b)
                    except Invalid:
                        remaining.append(e); skipped+=1; continue
                    try:
                        self.add_edge(c,a,b); restored+=1
                    except Invalid: skipped+=1
                    # Consume this snapshot when both endpoints are live, so a
                    # later intentional deletion of a link cannot resurrect it.
                c.execute("UPDATE trash_events SET edges=? WHERE id=?",(json.dumps(remaining),event["id"]))
            self.finished_ok(c)
            return {"restored":restored,"skipped":skipped}
    def empty_trash(self):
        with self.db(True) as c:
            c.execute("UPDATE nodes SET parent_id=NULL WHERE deleted_at IS NOT NULL")
            c.execute("DELETE FROM relatives WHERE a IN (SELECT id FROM nodes WHERE deleted_at IS NOT NULL) OR b IN (SELECT id FROM nodes WHERE deleted_at IS NOT NULL)")
            c.execute("DELETE FROM nodes WHERE deleted_at IS NOT NULL")
            c.execute("DELETE FROM week_items WHERE deleted_at IS NOT NULL")
            c.execute("DELETE FROM trash_events")
            c.execute("DELETE FROM undo_log")
    def week_save(self,d,i=None):
        def minute(s):
            try:
                h,m=map(int,str(s).split(":"))
                if not (0<=m<=59 and 0<=h<=24 and (h<24 or m==0)): raise ValueError()
                return h*60+m
            except (ValueError,TypeError): raise Invalid("Use HH:MM time format.")
        a,b=minute(d.get("start")),minute(d.get("end"))
        if not 420<=a<b<=1440: raise Invalid("Week item must be between 07:00 and 24:00, with end after start.")
        try:day=int(d.get("weekday"))
        except (ValueError,TypeError):raise Invalid("Invalid weekday.")
        if day not in range(7):raise Invalid("Invalid weekday.")
        color=str(d.get("color") or "#b8ded8").lower()
        if not re.fullmatch(r"#[0-9a-f]{6}",color):raise Invalid("Choose a valid color.")
        vals=(required(d.get("title"),"Title"),day,f"{a//60:02}:{a%60:02}",f"{b//60:02}:{b%60:02}",string(d.get("notes")),color)
        with self.db(True,"Edit week item" if i else "Create week item") as c:
            if i:
                r=c.execute("UPDATE week_items SET title=?,weekday=?,start=?,end=?,notes=?,color=? WHERE id=? AND deleted_at IS NULL",vals+(i,))
                if not r.rowcount:raise Invalid("Week item no longer exists.")
            else:i=c.execute("INSERT INTO week_items(title,weekday,start,end,notes,color) VALUES (?,?,?,?,?,?)",vals).lastrowid
            return i
    def week_trash(self,i,restore=False):
        with self.db(True,"Restore week item" if restore else "Delete week item") as c:
            q="UPDATE week_items SET deleted_at=? WHERE id=? AND deleted_at IS "+("NOT NULL" if restore else "NULL")
            if not c.execute(q,(None if restore else stamp(),i)).rowcount:raise Invalid("Week item not found.")

    def finished_ok(self,c):
        wrong=c.execute("""SELECT p.title AS parent, n.title AS child FROM nodes n
            JOIN nodes p ON n.parent_id=p.id
            WHERE n.deleted_at IS NULL AND p.deleted_at IS NULL AND p.finished=1 AND n.finished=0 LIMIT 1""").fetchone()
        if wrong:
            raise Invalid(f"Finished project '{wrong['parent']}' still has unfinished child '{wrong['child']}'. Finish its children first (or include them in Mass changes), or reopen the parent.")
    def bulk(self,d):
        raw=d.get("ids")
        if not isinstance(raw,list) or not raw:raise Invalid("Select at least one search result.")
        ids=list(dict.fromkeys(idval(i) for i in raw))
        changes=d.get("changes")
        if not isinstance(changes,dict) or not changes:raise Invalid("Choose at least one change.")
        allowed={"status","priority","chance","active","finished","initiate","deadline"}
        if set(changes)-allowed:raise Invalid("Unsupported mass change.")
        if "status" in changes:changes["status"]=merged_status(changes["status"])
        if "status" in changes and changes["status"] not in self.cfg["statuses"]:raise Invalid("Select a valid status.")
        if "chance" in changes and changes["chance"] and changes["chance"] not in self.cfg["chances"]:raise Invalid("Select a valid chance.")
        if "priority" in changes:
            try:changes["priority"]=int(changes["priority"])
            except (ValueError,TypeError):raise Invalid("Invalid priority.")
            if changes["priority"] not in range(4):raise Invalid("Priority must be 0–3.")
        for k in ("active","finished"):
            if k in changes and not isinstance(changes[k],bool):raise Invalid("Choose a valid "+k+" value.")
        for k in ("initiate","deadline"):
            if k in changes:changes[k]=as_date(changes[k])
        changed=0; skipped=0
        with self.db(True,"Mass changes") as c:
            for i in ids:
                n=self.live(c,i)
                updates={k:v for k,v in changes.items() if not(k=="chance" and n["kind"]!="project") and not(k in ("active","finished") and n["kind"]=="master")}
                if len(updates)<len(changes):skipped+=1
                check_dates({**n,**updates})
                if "finished" in updates:
                    updates["finished"]=int(updates["finished"])
                    updates["finished_at"]=(n["finished_at"] or date.today().isoformat()) if updates["finished"] else None
                if "active" in updates:updates["active"]=int(updates["active"])
                updates={k:v for k,v in updates.items() if n[k]!=v}
                if updates:
                    c.execute("UPDATE nodes SET "+",".join(k+"=?" for k in updates)+" WHERE id=?",[*updates.values(),i])
                    changed+=1
            self.finished_ok(c)
        return {"changed":changed,"skipped":skipped}
    def favorite_save(self,d,i=None):
        name=required(d.get("name"),"Favorite name",100)
        criteria=d.get("criteria")
        if not isinstance(criteria,dict):raise Invalid("Missing search criteria.")
        clean={k:string(criteria.get(k),300) for k in ("term","from","to","status","kind","active","priority","chance","finished","mode")}
        clean["status"]=merged_status(clean["status"])
        if clean["kind"] not in ("",*TYPES) or clean["active"] not in ("global","active","inactive","all") or clean["finished"] not in ("global","regular","finished","all") or clean["priority"] not in ("","0","1","2","3") or clean["mode"] not in ("tree","projects"):raise Invalid("Invalid search criteria.")
        for k in ("from","to"):clean[k]=as_date(clean[k]) or ""
        if clean["from"] and clean["to"] and clean["from"]>clean["to"]:raise Invalid("From cannot be after To.")
        with self.db(True,"Edit search favorite" if i else "Save search favorite") as c:
            if c.execute("SELECT 1 FROM favorites WHERE name=? COLLATE NOCASE AND id<>?",(name,i or 0)).fetchone():raise Invalid("A favorite with this name already exists.")
            raw=json.dumps(clean,ensure_ascii=False)
            if i:
                if not c.execute("UPDATE favorites SET name=?,criteria=? WHERE id=?",(name,raw,i)).rowcount:raise Invalid("Favorite not found.")
            else:i=c.execute("INSERT INTO favorites(name,criteria) VALUES (?,?)",(name,raw)).lastrowid
        return i
    def favorite_delete(self,i):
        with self.db(True,"Delete search favorite") as c:
            if not c.execute("DELETE FROM favorites WHERE id=?",(i,)).rowcount:raise Invalid("Favorite not found.")



def rollup(nodes):
    children={}
    for n in nodes: children.setdefault(n["parent_id"],[]).append(n)
    # Iterative postorder supports arbitrary hierarchy depth without recursion limits.
    stack=[(n,True,False) for n in reversed(children.get(None,[]))]
    while stack:
        n,ancestor_active,visited=stack.pop()
        kids=children.get(n["id"],[])
        if not visited:
            n["effective_active"]=bool(n["kind"]=="master" or (n["active"] and ancestor_active))
            stack.append((n,ancestor_active,True))
            stack.extend((k,n["effective_active"],False) for k in reversed(kids))
            continue
        if not kids and n["kind"]=="project":
            n["actual_start"],n["actual_end"]=n["initiate"],n["deadline"]
        else:
            starts=[k["actual_start"] for k in kids if k["actual_start"]]
            ends=[k["actual_end"] for k in kids if k["actual_end"]]
            n["actual_start"]=min(starts) if starts else None
            n["actual_end"]=max(ends) if ends else None
        # Internal display/search fallback only. Never feed these values back
        # into the child-derived timing calculations.
        n["effective_start"]=n["actual_start"] or n["initiate"]
        n["effective_end"]=n["actual_end"] or n["deadline"]
        if n["effective_start"] and n["effective_end"] and n["effective_start"]>n["effective_end"]:
            n["effective_start"]=n["actual_start"] or n["actual_end"]
            n["effective_end"]=n["actual_end"] or n["actual_start"]
