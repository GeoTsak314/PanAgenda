"""Independent Greek holiday calendar, shared by preview and A4 PDF."""
from datetime import date, timedelta
from calendar import Calendar
from math import ceil
import io
import re
from model import BASE, Invalid

MONTHS = ("Ιανουάριος","Φεβρουάριος","Μάρτιος","Απρίλιος","Μάιος","Ιούνιος","Ιούλιος","Αύγουστος","Σεπτέμβριος","Οκτώβριος","Νοέμβριος","Δεκέμβριος")
WEEKDAYS = ("Δε","Τρ","Τε","Πε","Πα","Σα","Κυ")

def orthodox_easter(year):
    # Julian computus, converted to Gregorian (valid range below).
    a,b,c=year%4,year%7,year%19
    d=(19*c+15)%30
    e=(2*a+4*b-d+34)%7
    n=d+e+114
    return date(year,n//31,n%31+1)+timedelta(days=year//100-year//400-2)

def holidays(year):
    easter=orthodox_easter(year)
    fixed=[(1,1,"Πρωτοχρονιά"),(1,6,"Θεοφάνεια"),(3,25,"25η Μαρτίου"),(5,1,"Πρωτομαγιά"),(8,15,"Κοίμηση της Θεοτόκου"),(10,28,"28η Οκτωβρίου"),(12,25,"Χριστούγεννα"),(12,26,"Σύναξη της Θεοτόκου")]
    out={}
    def add(day,name,kind="holiday"):
        out.setdefault(day,[]).append({"name":name,"kind":kind})
    for m,d,label in fixed:add(date(year,m,d),label)
    for offset,label,kind in [(-48,"Καθαρά Δευτέρα","customary"),(-2,"Μεγάλη Παρασκευή","customary"),(0,"Κυριακή του Πάσχα","holiday"),(1,"Δευτέρα του Πάσχα","holiday"),(50,"Αγίου Πνεύματος","customary")]:
        add(easter+timedelta(days=offset),label,kind)
    # May Day's date is subject to ministerial decisions; nominal date is
    # explicitly marked in the calendar rather than guessing future transfers.
    return out

def month_index(value):
    if not isinstance(value,str) or not re.fullmatch(r"\d{4}-(0?[1-9]|1[0-2])",value):raise Invalid("Select valid From and To months.")
    y,m=map(int,value.split("-"))
    if not 1900<=y<=2199:raise Invalid("Calendar years must be 1900–2199.")
    return y*12+m-1

def calendar_data(start,end):
    a,b=month_index(start),month_index(end)
    if a>b:raise Invalid("From month cannot be after To month.")
    if b-a+1>120:raise Invalid("Select a range of up to 120 months.")
    months=[]
    cache={}
    for i in range(a,b+1):
        y,m=divmod(i,12);m+=1
        if y not in cache:cache[y]=holidays(y)
        items=[{"day":d.day,**v} for d,values in sorted(cache[y].items()) if d.month==m for v in values]
        months.append({"month":f"{y:04d}-{m:02d}","title":f"{MONTHS[m-1]} {y}","weeks":Calendar(0).monthdayscalendar(y,m),"holidays":items})
    return {"from":months[0]["month"],"to":months[-1]["month"],"weekdays":WEEKDAYS,"months":months}

def layout(n):
    if n==1:return (1,1)
    if n<=2:return (2,1)
    if n<=4:return (2,ceil(n/2))
    if n<=6:return (3,ceil(n/3))
    return (3,ceil(n/3)) if n<=9 else (4,ceil(n/4))

def calendar_pdf(start,end):
    from reportlab.pdfgen import canvas
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.colors import HexColor
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    data=calendar_data(start,end)
    font="CalPrintGreek"
    pdfmetrics.registerFont(TTFont(font,str(BASE/"fonts/DejaVuSans.ttf")))
    buf=io.BytesIO()
    w,h=landscape(A4); c=canvas.Canvas(buf,pagesize=(w,h))
    c.setTitle("PanAgenda CalPrint")
    ink=HexColor("#243847"); accent=HexColor("#ac2838"); mild=HexColor("#ad6411"); line=HexColor("#d0d8dd")
    pages=ceil(len(data["months"])/12)
    def write(x,y,txt,size=9,color=ink,center=False):
        c.setFillColor(color);c.setFont(font,size)
        (c.drawCentredString if center else c.drawString)(x,y,txt)
    for pi in range(pages):
        chunk=data["months"][pi*12:(pi+1)*12];cols,rr=layout(len(chunk))
        margin=23;gap=10;top=h-39;bottom=29
        cw=(w-2*margin-(cols-1)*gap)/cols
        ch=(top-bottom-(rr-1)*gap)/rr
        write(margin,h-23,"Ημερολόγιο Ελλάδας",16)
        write(w-118,h-23,f"{pi+1} / {pages}",9)
        for k,month in enumerate(chunk):
            x=margin+(k%cols)*(cw+gap); y=top-(k//cols)*(ch+gap)
            c.setStrokeColor(line);c.setLineWidth(.55);c.roundRect(x,y-ch,cw,ch,5,fill=0)
            title_size=min(16,12 if len(chunk)>6 else 16)
            write(x+8,y-16,month["title"],title_size)
            byday={}
            for item in month["holidays"]:byday.setdefault(item["day"],[]).append(item)
            # Reserve enough room for names (up to 5 in a month), even in a 12-month grid.
            legend_size=7.1 if len(chunk)>6 else 9
            legend_h=max(1,len(month["holidays"]))*(legend_size+3)+8
            header=25
            cellh=min(35,(ch-header-legend_h-6)/7)
            cellw=(cw-12)/7
            date_size=min(13,cellh*.69)
            for j,label in enumerate(WEEKDAYS):write(x+6+(j+.5)*cellw,y-header-cellh*.73,label,min(10,date_size),center=True)
            for r,week in enumerate(month["weeks"]):
                for j,d in enumerate(week):
                    if not d:continue
                    bx=x+6+j*cellw; yy=y-header-(r+1)*cellh
                    tags=byday.get(d,[]);color=accent if any(t["kind"]=="holiday" for t in tags) else mild if tags else accent if j==6 else ink
                    if tags:
                        c.setFillColor(HexColor("#fae9e9") if color==accent else HexColor("#fcf1dc"));c.roundRect(bx+1,yy-cellh+1,cellw-2,cellh-2,2,fill=1,stroke=0)
                    write(bx+cellw/2,yy-cellh*.72,str(d),date_size,color,True)
            for j,t in enumerate(month["holidays"]):
                txt=f"{t['day']:02d}  {t['name']}"
                size=legend_size
                while pdfmetrics.stringWidth(txt,font,size)>cw-16 and size>5.5:size-=.25
                write(x+8,y-ch+legend_h-13-j*(legend_size+3),txt,size,accent if t["kind"]=="holiday" else mild)
        write(margin,17,"Κόκκινο: αργία/Κυριακή · Πορτοκαλί: κατ’ έθιμον / ειδική αργία · Πρωτομαγιά: ονομαστική ημερομηνία (τυχόν μεταφορά με απόφαση)",7.2)
        c.showPage()
    c.save();buf.seek(0)
    return buf
