# PanAgenda v3.2 (by G. Tsakalos 2026)

import argparse, getpass, io, os, sqlite3, secrets, time
from pathlib import Path
from datetime import date, timedelta
from xml.sax.saxutils import escape
from flask import Flask, request, jsonify, session, send_file, send_from_directory, redirect
from werkzeug.security import generate_password_hash, check_password_hash
from model import BASE, Store, Invalid, VERSION, as_date


def create_app(config_path=None):
    store=Store(config_path or BASE/"panagenda_config.json")
    app=Flask(__name__,static_folder=str(BASE/"static"),static_url_path="/static")
    app.secret_key=store.cfg["secret"]
    app.config.update(SESSION_COOKIE_NAME="panagenda_session",SESSION_COOKIE_HTTPONLY=True,SESSION_COOKIE_SAMESITE="Strict",SESSION_COOKIE_SECURE=os.environ.get("PANAGENDA_SECURE_COOKIE")=="1",MAX_CONTENT_LENGTH=2*1024*1024,PERMANENT_SESSION_LIFETIME=timedelta(days=7))
    app.store=store
    attempts={}
    @app.before_request
    def gate():
        if request.path.startswith("/api/"):
            if request.method not in ("GET","HEAD","OPTIONS") and request.headers.get("X-PanAgenda")!="1":
                return jsonify(error="Invalid request header."),403
            if store.cfg["password_hash"] and not session.get("authenticated") and request.path not in ("/api/login","/api/auth"):
                return jsonify(error="Please sign in."),401
    @app.after_request
    def headers(resp):
        resp.headers["X-Content-Type-Options"]="nosniff"
        resp.headers["X-Frame-Options"]="DENY"
        resp.headers["Referrer-Policy"]="no-referrer"
        if request.path.startswith("/api/"):resp.headers["Cache-Control"]="no-store"
        return resp
    @app.errorhandler(Invalid)
    def invalid(e):return jsonify(error=str(e)),400
    @app.errorhandler(sqlite3.Error)
    def db_error(e):
        app.logger.exception("SQLite error")
        return jsonify(error="Database operation failed. Check the database path and permissions."),400
    @app.errorhandler(OSError)
    def os_error(e):
        app.logger.exception("File operation failed")
        return jsonify(error="File operation failed. Check the server path and permissions."),400
    def data():
        d=request.get_json(silent=True)
        if not isinstance(d,dict):raise Invalid("Expected a JSON object.")
        return d
    @app.get("/")
    def home():return send_from_directory(app.static_folder,"index.html")
    @app.get("/api/auth")
    def auth():return jsonify(required=bool(store.cfg["password_hash"]),authenticated=bool(session.get("authenticated")))
    @app.post("/api/login")
    def login():
        # Small process-local throttle; all requests behind a proxy may share a bucket.
        ip=request.remote_addr or "local"; now=time.monotonic()
        last=[t for t in attempts.get(ip,[]) if now-t<60]
        if len(last)>=8:return jsonify(error="Too many attempts. Try again in one minute."),429
        pw=str(data().get("password",""))
        if store.cfg["password_hash"] and not check_password_hash(store.cfg["password_hash"],pw):
            attempts[ip]=last+[now]; return jsonify(error="Incorrect password."),401
        attempts.pop(ip,None); session.clear();session["authenticated"]=True;session.permanent=True
        return jsonify(ok=True)
    @app.post("/api/logout")
    def logout():session.clear();return jsonify(ok=True)
    @app.get("/api/state")
    def state():return jsonify(store.state())
    @app.post("/api/nodes")
    def create():return jsonify(id=store.save_node(data())),201
    @app.put("/api/nodes/<int:i>")
    def update(i):return jsonify(id=store.save_node(data(),i))
    @app.post("/api/nodes/<int:i>/move")
    def move(i):store.move(i,data().get("parent_id"));return jsonify(ok=True)
    @app.post("/api/nodes/<int:i>/delete")
    def delete(i):return jsonify(count=store.delete_node(i,data()))
    @app.post("/api/dependency/remove")
    def remove():
        d=data();store.remove_edge(d.get("predecessor"),d.get("successor"));return jsonify(ok=True)
    @app.post("/api/relative/remove")
    def remove_relative():
        d=data();store.remove_relative(d.get("a"),d.get("b"));return jsonify(ok=True)
    @app.get("/api/trash")
    def trash():return jsonify(store.trash())
    @app.post("/api/trash/<int:i>/restore")
    def restore(i):return jsonify(store.restore(i,data().get("parent_id")))
    @app.post("/api/trash/empty")
    def empty():store.empty_trash();return jsonify(ok=True)
    @app.post("/api/week")
    def week_create():return jsonify(id=store.week_save(data())),201
    @app.put("/api/week/<int:i>")
    def week_update(i):return jsonify(id=store.week_save(data(),i))
    @app.post("/api/week/<int:i>/delete")
    def week_delete(i):store.week_trash(i);return jsonify(ok=True)
    @app.post("/api/week/<int:i>/restore")
    def week_restore(i):store.week_trash(i,True);return jsonify(ok=True)
    @app.post("/api/undo")
    def undo():return jsonify(store.undo(data().get("expected")))
    @app.post("/api/nodes/mass")
    def mass():return jsonify(store.bulk(data()))
    @app.post("/api/favorites")
    def favorite_create():return jsonify(id=store.favorite_save(data())),201
    @app.put("/api/favorites/<int:i>")
    def favorite_update(i):return jsonify(id=store.favorite_save(data(),i))
    @app.delete("/api/favorites/<int:i>")
    def favorite_delete(i):store.favorite_delete(i);return jsonify(ok=True)
    @app.put("/api/settings")
    def settings():return jsonify(store.settings(data()))
    @app.get("/api/calprint")
    def calprint():
        from calprint import calendar_data
        return jsonify(calendar_data(request.args.get("from"),request.args.get("to")))
    @app.post("/api/pdf")
    def pdf():
        d=data()
        if d.get("view")=="calprint":
            from calprint import calendar_pdf
            output=calendar_pdf(d.get("from"),d.get("to"))
        else:output=make_pdf(store.state(),d)
        return send_file(output,mimetype="application/pdf",download_name=f"PanAgenda_{d.get('view','infos')}.pdf",as_attachment=True)
    return app



def gantt_dates(n):
    """Same planned-bar selection as the browser's ganttDates()."""
    def date_range(st,en):
        return (st or en or "",en or st or "")
    official=bool(n.get("initiate") or n.get("deadline"))
    if official:
        primary=date_range(n.get("initiate"),n.get("deadline"))
    else:
        primary=date_range(n.get("effective_start") or n.get("initiate") or n.get("actual_start"),
                           n.get("effective_end") or n.get("deadline") or n.get("actual_end"))
    actual=date_range(n.get("actual_start"),n.get("actual_end"))
    reference=actual if official and actual[0] and actual!=primary else None
    return primary,reference


def make_pdf(s,d):
    from reportlab.pdfgen import canvas
    from reportlab.lib.pagesizes import A4,landscape
    from reportlab.lib.colors import HexColor, white
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.enums import TA_LEFT
    font="Helvetica"
    for p in (BASE/"fonts/DejaVuSans.ttf",Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),Path("C:/Windows/Fonts/arial.ttf")):
        if p.exists():
            pdfmetrics.registerFont(TTFont("AgendaFont",str(p)));font="AgendaFont";break
    navy=HexColor("#183347"); teal=HexColor("#007f82"); gray=HexColor("#e1e7e9")
    buf=io.BytesIO();view=d.get("view","infos")
    if view not in ("infos","gantt","search","week"):raise Invalid("Unknown export view.")
    idx={n["id"]:n for n in s["nodes"]}
    ids=d.get("ids",list(idx))
    nodes=[idx[i] for i in dict.fromkeys(ids) if i in idx]
    def parent(n):
        titles=[];p=n["parent_id"]
        while p in idx:
            titles.insert(0,idx[p]["title"]);p=idx[p]["parent_id"]
        return " → ".join(titles) or "—"
    def display_date(value):return date.fromisoformat(value).strftime("%d/%m/%Y") if value else "—"
    def clean(text):return escape(str("—" if text is None or text=="" else text)).replace("\n","<br/>")
    def trunc(text,max_width,size=9):
        x=str("—" if text is None or text=="" else text).replace("\n"," ")
        while len(x)>1 and pdfmetrics.stringWidth(x,font,size)>max_width:x=x[:-2]+"…"
        return x
    if view=="gantt":
        start=as_date(d.get("from")); end=as_date(d.get("to"))
        if not start or not end or start>end:raise Invalid("Select a valid Gantt date range.")
        a,b=date.fromisoformat(start),date.fromisoformat(end); days=(b-a).days+1
        w,h=landscape(A4); c=canvas.Canvas(buf,pagesize=(w,h));c.setTitle("PanAgenda Gantt")
        x0=242; x1=w-30; span=x1-x0
        group=nodes or [None]
        for off in range(0,len(group),24):
            c.setFont(font,17);c.setFillColor(navy);c.drawString(30,h-40,"PanAgenda  •  Gantt")
            c.setFont(font,9);c.drawString(30,h-60,f"{display_date(start)}  —  {display_date(end)}    |    page {off//24+1}")
            c.drawRightString(w-30,h-60,"Solid: official if set, otherwise actual   /   Outline: child-derived actual")
            top=h-93
            ticks=min(7,days)
            for k in range(ticks+1):
                frac=k/ticks; x=x0+frac*span
                c.setStrokeColor(gray);c.line(x,top,x,top-24*18)
                if k<ticks:
                    label=a+timedelta(days=int(frac*days))
                    c.setFont(font,8);c.setFillColor(navy);c.drawString(x+2,top+7,label.strftime("%d/%m/%Y"))
            if not nodes:c.drawString(30,top-24,"No matching nodes.")
            barcoords={}
            for j,n in enumerate(group[off:off+24]):
                if n is None:continue
                y=top-18*(j+1)
                c.setStrokeColor(gray);c.line(30,y-4,x1,y-4)
                depth=0;p=n["parent_id"]
                while p in idx:depth+=1;p=idx[p]["parent_id"]
                c.setFillColor(navy);c.setFont(font,8);x=30+min(depth,6)*10
                c.drawString(x,y+1,trunc(n["title"],x0-x-8,8))
                def drawbar(start,end,color,outline=False):
                    if not(start or end):return
                    st=date.fromisoformat(start or end);en=date.fromisoformat(end or start)
                    if st>b or en<a or en<st:return
                    left=x0+max(0,(st-a).days)/days*span
                    right=x0+min(days,(en-a).days+1)/days*span
                    # Keep precise endpoints on the printed date axis too.
                    bar_width=right-left
                    c.setStrokeColor(color);c.setFillColor(color);c.roundRect(left,y+1,bar_width,9 if not outline else 13,min(2,bar_width/2),stroke=1,fill=0 if outline else 1)
                    if not outline:barcoords[n["id"]]=(left,right,y+5.5)
                primary,reference=gantt_dates(n)
                if reference:
                    c.setDash(2,2)
                    drawbar(*reference,HexColor("#889aa4"),True)
                    c.setDash()
                drawbar(*primary,{"master":navy,"project":HexColor("#3269ad")}[n["kind"]])
            # Connect visible planning bars within each printed page.
            c.setStrokeColor(HexColor("#526f83"));c.setFillColor(HexColor("#526f83"));c.setLineWidth(.8)
            for edge in s["edges"]:
                pred=barcoords.get(edge["predecessor"]);succ=barcoords.get(edge["successor"])
                if not pred or not succ:continue
                _,end,py=pred;start,_,sy=succ
                # Match the browser's end-to-start routing at all chart scales.
                direction=1 if sy>py else -1
                if start>end:
                    mid=(end+start)/2;points=[(end,py),(mid,py),(mid,sy),(start,sy)]
                else:
                    out=min(x1,end+6);entry=max(x0,start-6);gap=py+direction*9
                    points=[(end,py),(out,py),(out,gap),(entry,gap),(entry,sy),(start,sy)]
                points=[point for i,point in enumerate(points) if i==0 or point!=points[i-1]]
                path=c.beginPath();path.moveTo(*points[0])
                for point in points[1:]:path.lineTo(*point)
                c.drawPath(path)
                # Scale the arrowhead to the final segment so narrow positive
                # gaps never produce an arrowhead that doubles back over the elbow.
                ex,ey=points[-1];px,py=points[-2]
                dx,dy=ex-px,ey-py;length=(dx*dx+dy*dy)**.5
                if length:
                    dx/=length;dy/=length
                    head=min(4,length);half=min(2,max(.65,head/2))
                    arrow=c.beginPath();arrow.moveTo(ex,ey);arrow.lineTo(ex-head*dx+half*dy,ey-head*dy-half*dx);arrow.lineTo(ex-head*dx-half*dy,ey-head*dy+half*dx);arrow.close()
                    c.drawPath(arrow,stroke=0,fill=1)
            c.setLineWidth(1)
            c.showPage()
        c.save()
    else:
        doc=SimpleDocTemplate(buf,pagesize=landscape(A4),leftMargin=28,rightMargin=28,topMargin=30,bottomMargin=30,title=f"PanAgenda v{VERSION}")
        style=ParagraphStyle("body",fontName=font,fontSize=9,leading=12,textColor=navy,wordWrap="CJK")
        heading=ParagraphStyle("heading",parent=style,fontSize=17,leading=22)
        hs=ParagraphStyle("header",parent=style,textColor=white)
        def para(x,st=style):return Paragraph(clean(x),st)
        story=[para("PanAgenda  •  "+{"infos":"Tree & Infos","search":"Search results","week":"Weekly template"}[view],heading),Spacer(1,12)]
        def table(header,body,widths):
            tab=Table([[para(v,hs) for v in header]]+[[para(v) for v in row] for row in body],colWidths=widths,repeatRows=1)
            tab.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,0),navy),("ROWBACKGROUNDS",(0,1),(-1,-1),[white,HexColor("#f2f6f7")]),("VALIGN",(0,0),(-1,-1),"TOP"),("BOTTOMPADDING",(0,0),(-1,-1),7),("TOPPADDING",(0,0),(-1,-1),7),("LINEBELOW",(0,0),(-1,0),1,teal)]))
            return tab
        if view=="week":
            days=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"]
            story.append(table(["Period"]+days,[[name]+["\n".join(f"{w['start']}–{w['end']} {w['title']}" for w in s["week"] if w["weekday"]==k and w["start"]<end and w["end"]>start) for k in range(7)] for name,start,end in [("Morning","07:00","14:00"),("Noon","14:00","17:00"),("Afternoon","17:00","20:00"),("Night","20:00","24:00")]], [72]+[101]*7))
        elif view=="search":
            if d.get("search_mode")=="tree" and d.get("search_kind")!="project":
                def tree_title(n):
                    if d.get("search_kind"):return n["title"]
                    depth=0;p=n["parent_id"]
                    while p in idx:depth+=1;p=idx[p]["parent_id"]
                    return ("\u00a0"*min(depth,20)*3+"↳ " if depth else "")+n["title"]
                story.append(table(["Name","Priority","Status"],[[tree_title(n),n["priority"],n["status"]] for n in nodes],[480,90,210]))
            else:
                story.append(table(["Name","Parent","Priority","Status"],[[n["title"],parent(n),n["priority"],n["status"]] for n in nodes],[275,270,65,170]))
        else:
            for n in nodes:
                story.extend([para(f"{'Master project' if n['kind']=='master' else 'Project'}  •  {n['title']}",heading),Spacer(1,4),table(["Parent","Priority","Status","Official dates","Actual dates"],[[parent(n),n["priority"],n["status"],f"{display_date(n['initiate'])} → {display_date(n['deadline'])}",f"{display_date(n['actual_start'])} → {display_date(n['actual_end'])}"]],[200,55,150,187,188]),Spacer(1,5)])
                preds=[idx[e["predecessor"]]["title"] for e in s["edges"] if e["successor"]==n["id"] and e["predecessor"] in idx]
                succs=[idx[e["successor"]]["title"] for e in s["edges"] if e["predecessor"]==n["id"] and e["successor"] in idx]
                if n["kind"]!="master":
                    story.append(para("Active: "+("Yes" if n["active"] else "No")+" | Finished: "+("Yes ("+(display_date(n["finished_at"]) if n["finished_at"] else "date unknown")+")" if n["finished"] else "No")+(" | Chance: "+(n["chance"] or "None") if n["kind"]=="project" else "")))
                    story.append(para("Predecessors: "+(", ".join(preds) or "None")))
                    story.append(para("Successors: "+(", ".join(succs) or "None")))
                if n["notes"]:story.extend([para("Notes: "+n["notes"]),Spacer(1,6)])
                story.append(Spacer(1,12))
        if view!="week" and not nodes:story.append(para("No matching nodes."))
        doc.build(story)
    buf.seek(0);return buf



if __name__=="__main__":
    p=argparse.ArgumentParser(description="PanAgenda master projects & nested projects organizer")
    p.add_argument("--host",default="127.0.0.1")
    p.add_argument("--port",type=int,default=8008)
    p.add_argument("--open-browser",action="store_true",help="Open a local browser after launch")
    p.add_argument("--set-password",action="store_true",help="Set/change local login password and exit")
    p.add_argument("--config",type=Path,default=BASE/"panagenda_config.json")
    args=p.parse_args()
    try: app=create_app(args.config)
    except Invalid as exc: p.error(str(exc))
    if args.set_password:
        a=getpass.getpass("New password (at least 10 characters): ");b=getpass.getpass("Repeat password: ")
        if len(a)<10 or a!=b:p.error("Passwords must match and have at least 10 characters.")
        app.store.cfg["password_hash"]=generate_password_hash(a)
        app.store.cfg["secret"]=secrets.token_hex(32)
        app.store.save_config()
        print("Password saved. Restart PanAgenda to apply.");raise SystemExit(0)
    if args.host not in ("127.0.0.1","::1","localhost") and not app.store.cfg["password_hash"]:
        p.error("Set a password using --set-password before exposing PanAgenda to a network.")
    from waitress import serve
    print(f"PanAgenda v{VERSION} — http://{args.host}:{args.port}",flush=True)
    if args.open_browser and args.host in ("127.0.0.1","localhost","::1"):
        import webbrowser
        from threading import Timer
        Timer(0.8,lambda:webbrowser.open(f"http://localhost:{args.port}")).start()
    serve(app,host=args.host,port=args.port)
