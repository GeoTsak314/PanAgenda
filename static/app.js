"use strict";
const $=(q,r=document)=>r.querySelector(q), $$=(q,r=document)=>Array.from(r.querySelectorAll(q));
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const K={target:"Target",project:"Project",work:"Work"}, icons={target:"◆",project:"■",work:"●"};
const days=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
const periods=[["Morning","07:00","14:00"],["Noon","14:00","17:00"],["Afternoon","17:00","20:00"],["Night","20:00","24:00"]];
const fields={project_priority:"Project priority",work_priority:"Work priority",priority:"Priority",name:"Name",parent:"Parent",status:"Status",initiate:"Initiate",deadline:"Deadline",kind:"Node type",active:"Active",finished:"Finished",chance:"Chance",finished_at:"Finished date"};
let S={nodes:[],edges:[],week:[],config:{statuses:[],chances:[],sort:[],shortcuts:{}}}, view="infos", selected=null, collapsed=new Set(), headerSort=null, results=[], search=defaultSearch(), initialized=false, toastTimer, lastDrag=null, favoriteId=null, searchRows=[], scrollToDate=null;
function defaultSearch(){return {term:"",from:"",to:"",status:"",kind:"",active:"global",priority:"",chance:"",finished:"global",mode:"tree"}}
let scale="month", from, to;
function monthRange(){let n=new Date();from=iso(new Date(n.getFullYear(),n.getMonth()-6,1));to=iso(new Date(n.getFullYear(),n.getMonth()+7,0));scrollToDate=iso(new Date(n.getFullYear(),n.getMonth(),1))}
monthRange();
function iso(d){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")}
function dateN(s){return Date.parse(s+"T00:00:00Z")/86400000}
function dateS(n){return new Date(n*86400000).toISOString().slice(0,10)}
function displayDate(s){return s?s.split("-").reverse().join("/"):"—"}
function today(){return iso(new Date())}
function node(i){return S.nodes.find(n=>n.id===Number(i))}
function path(n){let a=[];while(n){a.unshift(n.title);n=node(n.parent_id)}return a.join(" → ")}
function parentPath(n){return n.parent_id?path(node(n.parent_id)):"—"}
function descendants(i){let set=new Set([Number(i)]),q=[Number(i)];while(q.length){let x=q.pop();for(let n of S.nodes.filter(n=>n.parent_id===x)){set.add(n.id);q.push(n.id)}}return set}
function toast(msg,error=false){let t=$("#toast");t.textContent=msg;t.className="show"+(error?" error":"");clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.className="",3600)}
async function api(url,method="GET",body){let opts={method,headers:{"X-PanAgenda":"1"}};if(body!==undefined){opts.headers["Content-Type"]="application/json";opts.body=JSON.stringify(body)}let r=await fetch("/api/"+url,opts);if(!r.ok){let j=await r.json().catch(()=>({}));throw Error(j.error||"Request failed ("+r.status+").")}return r.json()}
function safe(fn){return async (...args)=>{try{await fn(...args)}catch(e){toast(e.message,true);console.error(e)}}}
async function reload(renderNow=true){S=await api("state");if(selected&&!visibleNodes().some(n=>n.id===selected))selected=null;if(!selected&&S.nodes.length)selected=visibleNodes()[0]?.id||null;$("#inactive").checked=S.config.show_inactive;$("#finished").checked=S.config.show_finished;if(favoriteId&&!S.favorites.some(f=>f.id===favoriteId))favoriteId=null;$("#undoMenu").disabled=!S.undo;$("#undoMenu").title=S.undo?"Undo: "+S.undo.label:"Nothing to undo";if(renderNow)render()}
function visibleNodes(){return S.nodes.filter(n=>(S.config.show_inactive||n.effective_active)&&(S.config.show_finished||!n.finished))}
function ancestorKind(n,kind){while(n){if(n.kind===kind)return n;n=node(n.parent_id)}return null}
function sortValue(n,key){
 switch(key){
  case "name":return n.title;
  case "parent":return parentPath(n);
  case "project_priority":return ancestorKind(n,"project")?.priority??(n.kind==="target"?n.priority:4);
  case "work_priority":return n.kind==="work"?n.priority:0;
  case "active":return n.active?0:1;
  default:return n[key]??"";
 }
}
function cmp(a,b,list=S.config.sort){for(let s of list){let x=sortValue(a,s.key), y=sortValue(b,s.key);let d=typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y),undefined,{numeric:true,sensitivity:"base"});if(d)return s.asc?d:-d}return a.id-b.id}
function flattened(ignoreCollapse=false){
 let arr=[], vis=visibleNodes(), children=new Map();for(let n of vis){let p=n.parent_id||0;if(!children.has(p))children.set(p,[]);children.get(p).push(n)}
 function visit(n,depth){arr.push({n,depth,has:(children.get(n.id)||[]).length>0});if(ignoreCollapse||!collapsed.has(n.id)){let kids=children.get(n.id)||[];kids.sort((a,b)=>((a.kind==="work")-(b.kind==="work"))||cmp(a,b)).forEach(k=>visit(k,depth+1))}}
 (children.get(0)||[]).sort((a,b)=>cmp(a,b)).forEach(n=>visit(n,0));return arr
}
function inlineEditing(){return view==="infos"&&$("#inlineSave")&&!$("#inlineSave").disabled}
function guardInline(next){
 if(!inlineEditing())return next();
 let f=$(".nodeform"),id=Number(f.dataset.id);
 return dialog("Unsaved edits",`<p>Save the changes to <strong>${esc(node(id)?.title||"this node")}</strong> before continuing?</p>`,[
 {label:"Stay here",action:(_,c)=>c()},
 {label:"Cancel edits",class:"danger",action:(_,c)=>{c();render();return next()}},
 {label:"Save and continue",class:"primary",action:async(_,c)=>{if(await saveForm(f,id)){c();await next()}}}]);
}
function select(i){i=Number(i);if(i===selected)return;return guardInline(()=>{selected=i;render()})}
function switchView(v){if(!["infos","gantt","search","week"].includes(v)||v===view)return;return guardInline(()=>{view=v;$$(".tab").forEach(b=>b.classList.toggle("active",b.dataset.view===v));render()})}
function treeRow({n,depth,has}){return `<div class="tree-row ${selected===n.id?"selected":""} ${n.effective_active?"":"inactive"} ${n.finished?"finished-node":""}" data-node="${n.id}" draggable="${n.kind!=="target"}" tabindex="0" style="padding-left:${6+Math.min(depth,20)*17}px" title="${esc(path(n))}"><button class="toggle" data-toggle="${n.id}" ${has?"":"disabled"} aria-label="${collapsed.has(n.id)?"Expand":"Collapse"}">${has?(collapsed.has(n.id)?"+":"−"):""}</button><span class="type-icon type-${n.kind}">${icons[n.kind]}</span><span class="tree-name">${esc(n.title)}${n.finished?' <span class="finish-mark" title="Finished">✓</span>':""}</span><span class="priority p${n.priority}">P${n.priority}</span></div>`}
function treeHTML(){return `<aside class="sidebar"><div class="sidehead"><h2>My organizer</h2><button class="small" data-tree="expand" title="Expand all">＋</button><button class="small" data-tree="collapse" title="Collapse all">−</button><button class="small primary" data-action="new-same" title="New ${K[node(selected)?.kind||"target"]}">New</button></div><div class="tree"><div class="rootline">▱ &nbsp; LIFE TARGETS</div>${flattened().map(treeRow).join("")||'<div class="tree-note">No visible targets. Create a target to begin organizing your projects.</div>'}</div></aside>`}
function option(value,label,sel){return `<option value="${esc(value)}" ${String(value)===String(sel)?"selected":""}>${esc(label)}</option>`}
function parentOptions(kind,id,sel){let excluded=id?descendants(id):new Set();return option("","Select parent",sel)+S.nodes.filter(n=>!excluded.has(n.id)&&(kind==="work"?n.kind==="project":n.kind!=="work")).sort((a,b)=>path(a).localeCompare(path(b))).map(n=>option(n.id,path(n)+(n.finished?" [Finished]":""),sel)).join("")}
function listedOptions(values,current){return [...new Set([...values,...(current&&!values.includes(current)?[current]:[])])].map(v=>option(v,v,current)).join("")}
function nodeForm(n,edit){let off=edit?"":"disabled";let preds=S.edges.filter(e=>e.successor===n.id).map(e=>e.predecessor),succs=S.edges.filter(e=>e.predecessor===n.id).map(e=>e.successor);return `<form class="nodeform" data-kind="${n.kind}" data-id="${n.id||""}" data-preds="${preds.join(",")}" data-succs="${succs.join(",")}">
<div class="fields">
<div class="field"><label>Title</label><input name="title" required ${off} value="${esc(n.title||"")}" maxlength="300" placeholder="${K[n.kind]} name"></div>
${n.kind!=="target"?`<div class="field"><label>Parent</label><select name="parent_id" required ${off}>${parentOptions(n.kind,n.id,n.parent_id)}</select></div>`:""}
<div class="twocols"><div class="field"><label>Initiate ${n.kind==="work"?"(actual)":"(official)"}</label><input type="date" name="initiate" value="${esc(n.initiate)}" ${off}></div><div class="field"><label>Deadline ${n.kind==="work"?"(actual)":"(official)"}</label><input type="date" name="deadline" value="${esc(n.deadline)}" ${off}></div></div>
<div class="twocols"><div class="field"><label>Priority</label><select name="priority" ${off}>${[0,1,2,3].map(p=>option(p,p===0?"0 — Highest":p===3?"3 — Lowest":p,n.priority??2)).join("")}</select></div><div class="field"><label>Status</label><select name="status" ${off}>${listedOptions(S.config.statuses,n.status)}</select></div></div>
${n.kind==="work"?`<div class="field"><label>Chance</label><select name="chance" ${off}>${option("","None",n.chance||"")}${listedOptions(S.config.chances,n.chance)}</select></div>`:""}
<div class="row node-flags"><label><input name="active" type="checkbox" ${n.active===false||n.active===0?"":"checked"} ${off}> Active</label>
${n.kind!=="target"?`<label><input name="finished" type="checkbox" ${n.finished?"checked":""} ${off}> Finished</label>${n.finished_at?`<span class="muted">Finished on ${displayDate(n.finished_at)}</span>`:""}`:""}</div>
${n.kind!=="target"?`<div class="relgroup"><button type="button" data-rel="preds" ${off}>Predecessors <span class="relcount">${preds.length}</span></button><button type="button" data-rel="succs" ${off}>Successors <span class="relcount">${succs.length}</span></button></div>`:""}
${n.kind!=="work"&&n.id?`<div class="actual"><strong>Child-derived timeline</strong><br>Actual: ${displayDate(n.actual_start)} → ${displayDate(n.actual_end)}<br>Effective: ${displayDate(n.effective_start)} → ${displayDate(n.effective_end)}</div>`:""}
</div><div class="field notes"><label>Notes</label><textarea name="notes" maxlength="20000" ${off} placeholder="Notes, goals and details…">${esc(n.notes)}</textarea></div></form>`}
function infoHTML(){let n=node(selected);if(n&&!visibleNodes().includes(n))n=null;return `<div class="workspace">${treeHTML()}<section class="content">${n?`<div class="detail-head"><div><div class="kind-label type-${n.kind}">${icons[n.kind]} ${K[n.kind]}</div><h1>${esc(n.title)}</h1><div class="crumb">${esc(parentPath(n))}</div></div><span class="status-pill">${esc(n.status)}</span></div><div class="detail-body">${nodeForm(n,false)}</div><div class="actions"><button id="inlineCancel" disabled>Cancel</button><button id="inlineEdit">Edit</button><button id="inlineSave" class="primary" disabled>Save</button><button data-action="delete" data-id="${n.id}" class="danger">Delete</button><button data-action="mmap" data-id="${n.id}" class="push">MMap</button></div>`:`<div class="empty"><div class="empty-icon">◆</div><h2>Your life, organized.</h2><p>Start with a life target, then add projects and all-day works. Select any node in the tree to view its information.</p><div class="empty-actions"><button class="primary" data-action="new-target">Create target</button>${S.nodes.length?'<button data-action="new-project">Create project</button>':""}</div></div>`}</section></div>`}
function formData(form){if(!form.reportValidity())return null;let f=new FormData(form),o=Object.fromEntries(f);o.kind=form.dataset.kind;o.parent_id=o.parent_id?Number(o.parent_id):null;o.active=!!form.elements.active.checked;o.finished=!!form.elements.finished?.checked;o.priority=Number(o.priority);o.predecessors=form.dataset.preds.split(",").filter(Boolean).map(Number);o.successors=form.dataset.succs.split(",").filter(Boolean).map(Number);return o}
function bindForm(form){$$("[data-rel]",form).forEach(b=>b.onclick=()=>relationsPicker(form,b.dataset.rel))}
function enableForm(form){$$("input,select,textarea,button",form).forEach(el=>el.disabled=false);bindForm(form)}
function dialog(title,body,buttons=[],size=""){let layer=document.createElement("div");layer.className="overlay";layer.innerHTML=`<section class="dialog ${size}" role="dialog" aria-modal="true"><div class="dialog-head"><h2>${esc(title)}</h2><button class="close" aria-label="Close">×</button></div><div class="dialog-body">${body}</div><div class="dialog-footer"></div></section>`;$("#dialogs").append(layer);let close=()=>layer.remove();$(".close",layer).onclick=close;buttons.forEach(b=>{let e=document.createElement("button");e.textContent=b.label;e.className=b.class||"";e.onclick=safe(()=>b.action(layer,close));$(".dialog-footer",layer).append(e)});return {layer,close}}
function confirmDialog(title,msg,action,label="Confirm"){return dialog(title,`<p style="line-height:1.6;margin:0">${esc(msg)}</p>`,[{label:"Cancel",action:(_,close)=>close()},{label,class:"danger",action:async(_,close)=>{await action();close()}}])}
function relationsPicker(form,key){
 let kind=form.dataset.kind,id=Number(form.dataset.id),picked=new Set(form.dataset[key].split(",").filter(Boolean).map(Number));
 let eligible=S.nodes.filter(n=>n.id!==id&&kind!=="target"&&n.kind!=="target"&&(!n.finished||picked.has(n.id))).sort((a,b)=>path(a).localeCompare(path(b)));
 let title=key==="preds"?"Select predecessors":"Select successors";
 let d=dialog(title,`<div class="stack"><p class="hint">Select multiple nodes. Invalid circular dependencies will be rejected on save.</p><div class="field"><input placeholder="Filter nodes…" id="relSearch"></div><div class="checklist">${eligible.map(n=>`<label data-label="${esc(path(n).toLowerCase())}"><input type="checkbox" value="${n.id}" ${picked.has(n.id)?"checked":""}><span><span class="type-icon type-${n.kind}">${icons[n.kind]}</span> ${esc(n.title)}<small>${esc(parentPath(n))}</small></span></label>`).join("")||'<p class="hint">There are no eligible nodes.</p>'}</div></div>`,[{label:"Cancel",action:(_,close)=>close()},{label:"Apply",class:"primary",action:(l,close)=>{let ids=$$('input[type=checkbox]:checked',l).map(x=>x.value);form.dataset[key]=ids.join(",");$('[data-rel="'+key+'"] .relcount',form).textContent=ids.length;close()}}]);
 $("#relSearch",d.layer).oninput=e=>$$("[data-label]",d.layer).forEach(l=>l.style.display=l.dataset.label.includes(e.target.value.toLowerCase())?"":"none")
}
async function saveForm(form,id,close){let v=formData(form);if(!v)return false;if(id&&v.kind==="project"&&v.finished){let sub=descendants(id),remaining=S.nodes.filter(n=>n.id!==Number(id)&&sub.has(n.id)&&!n.finished);if(remaining.length){if(!confirm("This project has "+remaining.length+" unfinished descendant(s). Mark the entire project subtree as Finished?"))return false;v.finish_descendants=true}}let r=await api(id?"nodes/"+id:"nodes",id?"PUT":"POST",v);selected=r.id;await reload();if(close)close();toast("Saved "+K[v.kind].toLowerCase()+".");return true}
function editor(kind,id=null,parentOverride=undefined){
 let n=id?node(id):{kind,priority:2,status:S.config.statuses[0],active:true,finished:false,chance:""};
 if(!n)return;
 if(!id&&kind!=="target"){let s=node(selected);n.parent_id=parentOverride!==undefined?parentOverride:kind==="work"?(s?.kind==="project"?s.id:s?.kind==="work"?s.parent_id:null):(s?.kind==="target"||s?.kind==="project"?s.id:s?.parent_id);if(!S.nodes.some(x=>kind==="work"?x.kind==="project":x.kind!=="work")){toast("Create a "+(kind==="work"?"project":"target")+" first.",true);return}}
 let buttons=[{label:"Cancel",action:(_,c)=>c()}];
 if(id){buttons.push({label:"Delete",class:"danger",action:(_,c)=>{c();deleteDialog(id)}},{label:"MMap",action:()=>mmap(id)})}
 buttons.push({label:"Save",class:"primary",action:(l,c)=>saveForm($("form",l),id,c)});
 let d=dialog((id?"Edit ":"New ")+K[kind],nodeForm(n,true),buttons,"wide");let form=$("form",d.layer);bindForm(form);form.onsubmit=safe(e=>{e.preventDefault();return saveForm(form,id,d.close)});form.elements.title.focus()
}
function deleteDialog(id){
 let n=node(id);if(!n)return;let kids=S.nodes.filter(x=>x.parent_id===id),excluded=descendants(id);let pred=S.edges.filter(e=>e.successor===id),succ=S.edges.filter(e=>e.predecessor===id);let promote=kids.every(k=>k.kind==="project"&&node(n.parent_id)?.kind!=="work"&&n.parent_id||k.kind==="work"&&node(n.parent_id)?.kind==="project");let destinations=S.nodes.filter(x=>!excluded.has(x.id)&&x.kind!=="work"&&kids.every(k=>k.kind==="project"||x.kind==="project"));
 let body=`<div class="stack delete-form"><p style="margin:0">Move <strong>${esc(n.title)}</strong> to App Trash?</p><div class="alert">${kids.length} direct children · ${pred.length} predecessors · ${succ.length} successors</div>${kids.length?`<div class="field"><label>Children after deletion</label><label><input type="radio" name="childmode" value="cascade" checked> Delete child subtree too</label>${promote?'<label><input type="radio" name="childmode" value="promote"> Create vertical chain (promote children)</label>':""}${destinations.length?`<label><input type="radio" name="childmode" value="reparent"> Reassign children to another parent</label><select id="dest">${destinations.map(x=>option(x.id,path(x),"")).join("")}</select>`:""}</div>`:'<p class="hint">Remove connections only: this node has no children, so its dependency links will be disconnected.</p>'}<div class="field"><label>Dependency connections</label><label><input type="radio" name="bridge" value="remove" checked> Remove connections only</label><label><input type="radio" name="bridge" value="bridge"> Create horizontal chain (connect predecessors to successors)</label></div><p class="hint">All deleted records remain recoverable until Trash is emptied. Invalid chains will be rejected.</p></div>`;
 dialog("Delete "+K[n.kind],body,[{label:"MMap",action:()=>mmap(id)},{label:"Cancel",action:(_,c)=>c()},{label:"Delete actions",class:"danger",action:(l,c)=>{let info={children:$('input[name=childmode]:checked',l)?.value||"none",destination:Number($("#dest",l)?.value)||null,bridge:$('input[name=bridge]:checked',l).value==="bridge"};confirmDialog("Confirm deletion","Are you sure? The selected record(s) will be moved to App Trash.",async()=>{let r=await api("nodes/"+id+"/delete","POST",info);c();await reload();toast(r.count+" record(s) moved to Trash.")},"Move to Trash")}}])
}
async function trashDialog(){
 let t=await api("trash");let d=dialog("App Trash",`<div class="stack"><p class="hint">Restore records individually. Restore parents first, or select a new valid parent. Previous dependencies are reconnected when possible; chain links and relocated children are not automatically undone.</p><div class="tablewrap"><table class="data-table"><thead><tr><th>Name</th><th>Type</th><th>Deleted</th><th></th></tr></thead><tbody>${[...t.nodes,...t.week.map(w=>({...w,kind:"week"}))].map(n=>`<tr><td>${esc(n.title)}</td><td>${esc(K[n.kind]||"Week item")}</td><td>${esc(n.deleted_at.slice(0,10))}</td><td><button class="small" data-restore="${n.id}" data-kind="${n.kind}">Restore</button></td></tr>`).join("")||'<tr><td colspan="4">Trash is empty.</td></tr>'}</tbody></table></div></div>`,[{label:"Close",action:(_,c)=>c()},{label:"Empty trash",class:"danger",action:()=>confirmDialog("Empty Trash","Permanently delete every item in Trash? This cannot be undone and clears the Undo history.",()=>confirmDialog("Final confirmation","Empty the entire App Trash permanently?",async()=>{await api("trash/empty","POST",{});d.close();await reload();toast("Trash emptied.")},"Empty Trash"),"Continue")}],"wide");
 $$("[data-restore]",d.layer).forEach(b=>b.onclick=safe(async()=>{let id=Number(b.dataset.restore),kind=b.dataset.kind;let finish=async(p)=>{let r=await api(kind==="week"?"week/"+id+"/restore":"trash/"+id+"/restore","POST",p==null?{}:{parent_id:p});d.close();await reload();toast("Restored."+(r.skipped?" "+r.skipped+" saved dependency link(s) unavailable or invalid.":""));await trashDialog()};if(kind==="week"||kind==="target")return finish();let n=t.nodes.find(x=>x.id===id);dialog("Restore "+K[kind],`<div class="field"><label>Parent</label><select id="restoreParent">${parentOptions(kind,id,n.parent_id)}</select></div>`,[{label:"Cancel",action:(_,c)=>c()},{label:"Restore",class:"primary",action:async(l,c)=>{let p=Number($("#restoreParent",l).value);if(!p)throw Error("Choose a live parent.");await finish(p);c()}}])}))
}
function mmap(id){
 let n=node(id);if(!n)return;
 let preds=S.edges.filter(e=>e.successor===id).map(e=>node(e.predecessor)).filter(Boolean),succs=S.edges.filter(e=>e.predecessor===id).map(e=>node(e.successor)).filter(Boolean),kids=S.nodes.filter(x=>x.parent_id===id),parent=node(n.parent_id);
 let height=Math.max(420,Math.max(preds.length,succs.length)*62+220,2*(Math.ceil(kids.length/4)*62+130)),cy=height/2;
 let svg=`<svg viewBox="0 0 1000 ${height}" xmlns="http://www.w3.org/2000/svg"><defs><marker id="arrow-${id}" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto"><path d="M0 0L7 3L0 6Z" fill="#698593"/></marker></defs>`;
 let lines="",boxes="";
 function box(x,y,w,h,m,center=false){let name=m.title.length>26?m.title.slice(0,25)+"…":m.title;boxes+=`<g data-mapnode="${m.id}" style="cursor:pointer"><title>${esc(path(m))}</title><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${center?22:7}" fill="${center?"#183347":"#ffffff"}" stroke="${center?"#183347":"#adbec7"}"/><text x="${x+w/2}" y="${y+16}" text-anchor="middle" font-size="10" fill="${center?"#a9d8da":"#62808e"}">${K[m.kind]}</text><text x="${x+w/2}" y="${y+33}" text-anchor="middle" fill="${center?"white":"#203a48"}" font-size="12" font-weight="600">${esc(name)}</text></g>`}
 function line(d,kind,a,b){lines+=`<path d="${d}" class="map-edge" marker-end="url(#arrow-${id})" ${kind==="parent"?'stroke-dasharray="5 3"':""}/><path d="${d}" class="map-edge-hit" data-link="${kind}" data-a="${a}" data-b="${b}"><title>Right-click for relation options</title></path>`}
 box(395,cy-23,210,46,n,true);
 preds.forEach((p,j)=>{let y=75+j*62;box(22,y,190,44,p);line(`M212 ${y+22} C300 ${y+22} 300 ${cy} 395 ${cy}`,"dependency",p.id,id)});
 succs.forEach((p,j)=>{let y=75+j*62;box(788,y,190,44,p);line(`M605 ${cy} C700 ${cy} 700 ${y+22} 788 ${y+22}`,"dependency",id,p.id)});
 if(parent){box(400,13,200,44,parent);line(`M500 57 L500 ${cy-23}`,"parent",parent.id,id)}
 kids.forEach((k,j)=>{let col=j%4,row=Math.floor(j/4),x=90+col*211,y=cy+100+row*61;box(x,y,190,44,k);line(`M500 ${cy+23} C500 ${cy+62} ${x+95} ${cy+62} ${x+95} ${y}`,"parent",id,k.id)});
 svg+=`${n.kind!=="target"?'<text x="25" y="48" font-size="13" fill="#526b79" font-weight="700">PREDECESSORS</text><text x="789" y="48" font-size="13" fill="#526b79" font-weight="700">SUCCESSORS</text>':""}${lines}${boxes}</svg>`;
 let d=dialog("MMap — "+n.title,`<div class="stack"><p class="hint">Right-click a connecting line (or tap it on mobile) to remove a dependency. Parent connections can be reassigned, not removed without a replacement.</p><div class="relation-map">${svg}</div></div>`,[{label:"Close",action:(_,c)=>c()}],"xwide");
 $$("[data-mapnode]",d.layer).forEach(g=>g.onclick=()=>{d.close();mmap(Number(g.dataset.mapnode))});
 $$("[data-link]",d.layer).forEach(e=>{let handler=ev=>{ev.preventDefault();ev.stopPropagation();let a=Number(e.dataset.a),b=Number(e.dataset.b);contextMenu(ev,[{label:e.dataset.link==="parent"?"Change parent…":"Delete relation",action:()=>{if(e.dataset.link==="parent"){let child=node(b);dialog("Reassign parent",`<div class="field"><label>New parent</label><select>${parentOptions(child.kind,b,child.parent_id)}</select></div>`,[{label:"Cancel",action:(_,c)=>c()},{label:"Move",class:"primary",action:async(l,c)=>{await api("nodes/"+b+"/move","POST",{parent_id:Number($("select",l).value)||null});c();d.close();await reload();mmap(id)}}])}else confirmDialog("Remove dependency","Remove this predecessor/successor relation?",async()=>{await api("dependency/remove","POST",{predecessor:a,successor:b});d.close();await reload();mmap(id)})}}])};e.oncontextmenu=handler;e.onclick=handler})
}
function contextMenu(e,items){let m=$("#context");m.innerHTML="";for(let x of items){let b=document.createElement("button");b.textContent=x.label;b.onclick=safe(()=>{m.hidden=true;return x.action()});m.append(b)}m.hidden=false;m.style.left=Math.min(e.clientX,innerWidth-m.offsetWidth-6)+"px";m.style.top=Math.min(e.clientY,innerHeight-m.offsetHeight-6)+"px"}
function nodeContext(e,id){e.preventDefault();e.stopPropagation();let n=node(id);contextMenu(e,[{label:"Edit",action:()=>editor(n.kind,id)},{label:"Delete",action:()=>deleteDialog(id)},{label:"MMap",action:()=>mmap(id)},...(n.kind!=="work"?[{label:"New project here",action:()=>{selected=id;editor("project")} }]:[]),...(n.kind==="project"?[{label:"New work here",action:()=>{selected=id;editor("work")}}]:[])].map(x=>({...x,action:()=>guardInline(x.action)})))}
function bindTree(){
 $$("[data-tree]").forEach(b=>b.onclick=()=>guardInline(()=>{if(b.dataset.tree==="collapse")S.nodes.filter(n=>n.kind!=="work").forEach(n=>collapsed.add(n.id));else collapsed.clear();render()}));
 $$("[data-toggle]").forEach(b=>b.onclick=e=>{e.stopPropagation();let i=Number(b.dataset.toggle);guardInline(()=>{collapsed.has(i)?collapsed.delete(i):collapsed.add(i);render()})});
 $$(".tree-row").forEach(r=>{let i=Number(r.dataset.node);r.onclick=()=>select(i);r.ondblclick=()=>{if(!inlineEditing())editor(node(i).kind,i)};r.onkeydown=e=>{if(e.key==="Enter")select(i);if(e.key==="ContextMenu"||e.shiftKey&&e.key==="F10"){let box=r.getBoundingClientRect();nodeContext({preventDefault:()=>{},stopPropagation:()=>{},clientX:box.left+20,clientY:box.bottom},i)}};
 r.oncontextmenu=e=>nodeContext(e,i);r.ondragstart=e=>{if(inlineEditing()){e.preventDefault();toast("Save or cancel the current edits before dragging.",true);return}lastDrag=i;e.dataTransfer.setData("text/plain",String(i));e.dataTransfer.effectAllowed="move"};r.ondragend=()=>{lastDrag=null;$$(".drop-target").forEach(x=>x.classList.remove("drop-target"))};
 r.ondragover=e=>{let k=node(lastDrag);if(k&&i!==lastDrag&&!descendants(lastDrag).has(i)&&(k.kind==="project"&&node(i).kind!=="work"||k.kind==="work"&&node(i).kind==="project")){e.preventDefault();e.dataTransfer.dropEffect="move";r.classList.add("drop-target")}};r.ondragleave=()=>r.classList.remove("drop-target");
 r.ondrop=safe(async e=>{e.preventDefault();r.classList.remove("drop-target");let a=lastDrag||Number(e.dataTransfer.getData("text/plain"));lastDrag=null;if(!node(a))return;await api("nodes/"+a+"/move","POST",{parent_id:i});selected=a;collapsed.delete(i);await reload();toast("Moved "+node(a).title+".")})
 })
}
function ganttHTML(){
 let a=dateN(from),b=dateN(to),count=b-a+1;
 if(!Number.isFinite(count)||count<=0){from=today();to=from;a=dateN(from);b=a;count=1}
 let unit=scale==="life"?3:scale==="day"?650:42,width=Math.max(innerWidth-(innerWidth<=650?180:300),650,count*unit);if(width>300000)width=300000;
 let pos=n=>(n-a)/count*100,span=(s,e)=>`left:${pos(s)}%;width:${(e-s+1)/count*100}%`;
 function chunks(key,label){let out=[],start=a,last=key(dateS(a));for(let d=a+1;d<=b+1;d++){let v=d<=b?key(dateS(d)):null;if(v!==last){out.push(`<div class="axis-label ${key===yearKey?"year":""}" style="${span(start,d-1)}">${esc(label(dateS(start)))}</div>`);start=d;last=v}}return out.join("")}
 function yearKey(s){return s.slice(0,4)}function monthKey(s){return s.slice(0,7)}
 const monthname=s=>new Date(s+"T12:00:00").toLocaleDateString(undefined,{month:"short"});
 let head=`<div class="axis-row">${chunks(yearKey,yearKey)}</div><div class="axis-row">${chunks(monthKey,s=>monthname(s)+" "+s.slice(0,4))}</div>${scale==="life"?"":`<div class="axis-row">${chunks(s=>s,s=>s.slice(8))}</div>`}`;
 function timeline(n,official){let st=official?n.initiate:n.effective_start,en=official?n.deadline:n.effective_end;if(!st&&!en)return "";let l=dateN(st||en),r=dateN(en||st);if(r<a||l>b||l>r)return "";let s=Math.max(l,a),e=Math.min(r,b);return official?`<div class="official" style="${span(s,e)}" title="Official dates"></div>`:`<div role="button" tabindex="0" data-bar="${n.id}" class="bar ${n.kind}" style="${span(s,e)}" title="${esc(n.title)}: ${displayDate(st)} – ${displayDate(en)}">${esc(n.title)}</div>`}
 let monthLines=scale==="life"?chunks(monthKey,()=> "").replaceAll('class="axis-label "','class="month-gridline"'):"";
 let todayN=dateN(today()),todayLine= todayN>=a&&todayN<=b?`<div class="todayline" style="left:${pos(todayN)}%"></div>`:"";
 let rows=flattened().map(r=>`<div class="gantt-left gantt-row">${treeRow(r)}</div><div class="timeline-row gantt-row ${scale==="life"?"macro":""}" data-ganttrow="${r.n.id}">${monthLines}${r.n.kind!=="work"?timeline(r.n,true):""}${timeline(r.n,false)}${todayLine}</div>`).join("");
 return `<div class="controls"><div class="view-title">Project timeline</div><div class="scale" aria-label="Planning levels">${["life","month","day"].map(s=>`<button data-scale="${s}" class="${s===scale?"active":""}">${s[0].toUpperCase()+s.slice(1)}</button>`).join("")}</div><div class="field"><label>From</label><input type="date" id="gFrom" value="${from}"></div><div class="field"><label>To</label><input type="date" id="gTo" value="${to}"></div><button id="rangeApply" class="primary">Apply</button><button id="fitRange">Fit all</button><button data-action="pdf" title="Export selected timeline date range">PDF</button></div>
 <div class="controls" style="padding:7px 18px"><div class="legend"><span><i style="background:#3a5268"></i>Target</span><span><i style="background:#3269ad"></i>Project</span><span><i style="background:#008c80"></i>Work</span><span><i style="border:1px dashed #8298a4"></i>Official dates</span><span><i style="width:2px;background:#d07865"></i>Today</span></div></div>
 <div class="gantt-scroll"><div class="gantt-grid" style="--timeline-width:${width}px;--unit:${width/count}px"><div class="gantt-left gantt-headers"><strong style="flex:1">My organizer</strong><button class="small" data-tree="expand">＋</button><button class="small" data-tree="collapse">−</button></div><div class="timeline-head gantt-headers ${scale==="life"?"macro-head":""}">${head}</div>${rows}</div>${rows?"":'<div class="empty"><h2>No visible nodes</h2><p>Add a target and its projects to start building a timeline.</p><button class="primary" data-action="new-target">Create target</button></div>'}</div>${scale==="month"?'<div class="timeline-nav"><button id="prevMonth" title="Previous month">‹</button><span id="monthAt" class="muted"></span><input type="range" id="monthScroll" min="0" max="0" value="0" aria-label="Scroll through months"><button id="nextMonth" title="Next month">›</button><button id="gToday">Today</button></div>':""}`
}
function bindGantt(){
 $$("[data-scale]").forEach(b=>b.onclick=()=>{scale=b.dataset.scale;let now=new Date();if(scale==="life"){from=now.getFullYear()+"-01-01";to=(now.getFullYear()+4)+"-12-31"}else if(scale==="month"){monthRange()}else from=to=today();render()});
 $("#rangeApply").onclick=safe(()=>{let f=$("#gFrom").value,t=$("#gTo").value;if(!f||!t||f>t)throw Error("Select a valid date range.");if(dateN(t)-dateN(f)>(scale==="life"?36525:730))throw Error(scale==="life"?"Maximum Life range is 100 years.":"Use Life for ranges over two years.");from=f;to=t;scrollToDate=f;render()});
 $("#fitRange").onclick=()=>{let n=visibleNodes(), ds=n.flatMap(n=>[n.initiate,n.deadline,n.effective_start,n.effective_end]).filter(Boolean).sort();if(ds.length){from=ds[0];to=ds.at(-1);if(dateN(to)-dateN(from)>90)scale="life";scrollToDate=from;render()}else toast("No dates have been entered.")};
 $$("[data-bar]").forEach(b=>{let i=Number(b.dataset.bar);b.onclick=()=>editor(node(i).kind,i);b.onkeydown=e=>{if(e.key==="Enter")editor(node(i).kind,i)};b.oncontextmenu=e=>nodeContext(e,i)});
 $$("[data-ganttrow]").forEach(r=>r.oncontextmenu=e=>nodeContext(e,Number(r.dataset.ganttrow)))
}
function bindMonthNav(){
 let scroll=$(".gantt-scroll"),input=$("#monthScroll");if(!scroll)return;
 let width=parseFloat($(".gantt-grid").style.getPropertyValue("--timeline-width")),unit=width/(dateN(to)-dateN(from)+1);
 const jump=d=>{scroll.scrollLeft=Math.round((dateN(d)-dateN(from))*unit)};
 if(scrollToDate){jump(scrollToDate);scrollToDate=null}
 if(!input)return;
 const leftDate=()=>dateS(dateN(from)+Math.floor(scroll.scrollLeft/unit));
 const sync=()=>{input.max=Math.max(0,scroll.scrollWidth-scroll.clientWidth);input.value=scroll.scrollLeft;input.disabled=Number(input.max)===0;$("#monthAt").textContent=new Date(leftDate()+"T12:00:00").toLocaleDateString(undefined,{month:"long",year:"numeric"})};
 input.oninput=()=>{scroll.scrollLeft=Number(input.value)};scroll.addEventListener("scroll",sync);sync();
 function step(delta){
  let d=new Date(leftDate()+"T12:00:00"),target=iso(new Date(d.getFullYear(),d.getMonth()+delta,1));
  if(target<from||target>to||delta>0&&scroll.scrollLeft>=Number(input.max)-2){
   let t=new Date(target+"T12:00:00");from=iso(new Date(t.getFullYear(),t.getMonth()-6,1));to=iso(new Date(t.getFullYear(),t.getMonth()+7,0));scrollToDate=target;render()
  }else{jump(target);sync()}
 }
 $("#prevMonth").onclick=()=>step(-1);$("#nextMonth").onclick=()=>step(1);
 $("#gToday").onclick=()=>{let n=new Date(),target=iso(new Date(n.getFullYear(),n.getMonth(),1));if(target<from||target>to){monthRange();render()}else{jump(target);sync()}};
}
function legacyValues(key){return [...new Set([...S.config[key==="status"?"statuses":"chances"],...S.nodes.map(n=>n[key]).filter(Boolean)])]}
function searchFields(q){
 return `<div class="field"><label>Search term</label><input name="term" value="${esc(q.term)}" placeholder="Name, path or notes…"></div>
 <div class="twocols"><div class="field"><label>Active</label><select name="active">${option("global","Global filter",q.active)}${option("active","Active only",q.active)}${option("inactive","Inactive only",q.active)}${option("all","All",q.active)}</select></div><div class="field"><label>Finished</label><select name="finished">${option("global","Global filter",q.finished)}${option("regular","Unfinished",q.finished)}${option("finished","Finished only",q.finished)}${option("all","Include finished",q.finished)}</select></div></div>
 <div class="twocols"><div class="field"><label>From</label><input type="date" name="from" value="${esc(q.from)}"></div><div class="field"><label>To</label><input type="date" name="to" value="${esc(q.to)}"></div></div>
 <div class="field"><label>Status</label><select name="status">${option("","All statuses",q.status)}${listedOptions(legacyValues("status"),q.status)}</select></div>
 <div class="twocols"><div class="field"><label>Priority</label><select name="priority">${option("","All priorities",q.priority)}${[0,1,2,3].map(x=>option(x,x,q.priority)).join("")}</select></div><div class="field"><label>Chance</label><select name="chance">${option("","All chances",q.chance)}${option("__none__","None (blank)",q.chance)}${listedOptions(legacyValues("chance"),q.chance==="__none__"?"":q.chance)}</select></div></div>
 <div class="field"><label>Nodes show</label><select name="kind">${option("","All node types",q.kind)}${Object.keys(K).map(k=>option(k,K[k]+"s",q.kind)).join("")}</select></div>`
}
function getSearchForm(form,mode=search.mode){
 let d={...defaultSearch(),...Object.fromEntries(new FormData(form)),mode};
 delete d.name;delete d.favorite;
 if(d.from&&d.to&&d.from>d.to)throw Error("From cannot be after To.");
 if(d.kind!=="work"&&d.mode==="works")d.mode="tree";
 return d
}
function calculateSearch(){
 let q=search,active=q.active==="global"?(S.config.show_inactive?"all":"active"):q.active,finished=q.finished==="global"?(S.config.show_finished?"all":"regular"):q.finished;
 let arr=S.nodes.filter(n=>{
  if(active==="active"&&!n.effective_active||active==="inactive"&&n.effective_active)return false;
  if(finished==="finished"&&!n.finished||finished==="regular"&&n.finished)return false;
  if(q.kind&&n.kind!==q.kind||q.mode==="works"&&n.kind!=="work")return false;
  if(q.status&&n.status!==q.status||q.priority!==""&&n.priority!==Number(q.priority))return false;
  if(q.chance&&(n.kind!=="work"||n.chance!==(q.chance==="__none__"?"":q.chance)))return false;
  let term=q.term.trim().toLowerCase();if(term&&!(path(n)+" "+n.notes).toLowerCase().includes(term))return false;
  if(q.from||q.to){let st=n.effective_start||n.effective_end,en=n.effective_end||n.effective_start;if(!st||!en||q.from&&en<q.from||q.to&&st>q.to)return false}
  return true
 });
 const sort=headerSort?[headerSort,...S.config.sort]:S.config.sort;
 if(q.mode==="tree"&&!q.kind){
  let wanted=new Set(arr.map(n=>n.id)),context=new Set(wanted),children=new Map();
  for(let n of arr){let p=node(n.parent_id);while(p){context.add(p.id);p=node(p.parent_id)}}
  for(let n of S.nodes.filter(n=>context.has(n.id))){let p=n.parent_id||0;if(!children.has(p))children.set(p,[]);children.get(p).push(n)}
  searchRows=[];
  function visit(parent,depth){let list=children.get(parent)||[];list.sort((a,b)=>((a.kind==="work")-(b.kind==="work"))||cmp(a,b,sort));for(let n of list){searchRows.push({n,depth,context:!wanted.has(n.id)});visit(n.id,depth+1)}}
  visit(0,0);results=searchRows.filter(r=>!r.context).map(r=>r.n)
 }else{
  results=arr.sort((a,b)=>cmp(a,b,sort));searchRows=results.map(n=>({n,depth:0,context:false}))
 }
 return results
}
function searchHTML(){
 calculateSearch();
 return `<div class="search-layout"><form id="searchForm" class="search-side"><h2>Global search</h2>
 <div class="field"><label>Favorite searches</label><select name="favorite" id="favoriteSelect">${option("","Select a favorite…",favoriteId||"")}${S.favorites.map(f=>option(f.id,f.name,favoriteId)).join("")}</select></div>
 ${searchFields(search)}
 <div class="row"><button type="button" id="resetSearch">Reset</button><button type="submit" class="primary push">Search</button></div><p class="hint">Date filters match overlapping effective timelines. Context ancestors in waterfall results are not included in matches or mass changes.</p></form>
 <section class="search-results"><div class="results-header"><div><h2>Search results</h2><span class="muted">${results.length} matching record${results.length===1?"":"s"}</span></div><div class="row search-actions"><button type="button" id="worksOnly" class="works-toggle" aria-pressed="${search.mode==="works"}" title="Toggle works-only results">Works only</button><button data-action="mass" ${results.length?"":"disabled"}>Mass changes</button><button data-action="pdf">PDF Export</button><button data-action="favorite-save">Save favorite</button></div></div>
 <div class="tablewrap"><table class="data-table search-table"><thead><tr>${[["name","Name"],["parent","Parent"],["priority","Priority"],["status","Status"]].map(([k,label])=>`<th><button data-sortheader="${k}">${label} ${headerSort?.key===k?(headerSort.asc?"↑":"↓"):"↕"}</button></th>`).join("")}<th>Open</th></tr></thead><tbody>${searchRows.map(({n,depth,context})=>`<tr data-result="${n.id}" class="${context?"context-row":""} ${n.finished?"finished-node":""}"><td><div class="search-node" style="padding-left:${Math.min(depth,20)*16}px">${depth?'<span class="tree-branch" aria-hidden="true"></span>':""}<span class="type-icon type-${n.kind}">${icons[n.kind]}</span><span>${esc(n.title)}${n.finished?' <span class="finish-mark" title="Finished">✓</span>':""}</span>${context?'<small class="context-label">Context</small>':""}</div></td><td>${esc(parentPath(n))}</td><td><span class="priority p${n.priority}">P${n.priority}</span></td><td><span class="status-pill">${esc(n.status)}</span></td><td><button class="small" data-open="${n.id}">Open</button></td></tr>`).join("")||'<tr><td colspan="5" style="padding:30px;text-align:center;color:var(--muted)">No records match your search.</td></tr>'}</tbody></table></div></section></div>`
}
function bindSearch(){
 let f=$("#searchForm");
 f.onsubmit=safe(e=>{e.preventDefault();search=getSearchForm(f);favoriteId=null;render()});
 $("#resetSearch").onclick=()=>{search=defaultSearch();headerSort=null;favoriteId=null;render()};
 $("#favoriteSelect").onchange=()=>{let id=Number($("#favoriteSelect").value),fav=S.favorites.find(x=>x.id===id);favoriteId=fav?.id||null;if(fav){search={...defaultSearch(),...fav.criteria};headerSort=null;render()}};
 $("#worksOnly").onclick=safe(()=>{let mode=search.mode==="works"?"tree":"works";search=getSearchForm(f,mode);search.mode=mode;search.kind=mode==="works"?"work":"";favoriteId=null;render();$("#worksOnly").focus()});
 $$("[data-sortheader]").forEach(b=>b.onclick=()=>{let key=b.dataset.sortheader;headerSort={key,asc:headerSort?.key===key?!headerSort.asc:true};render()});
 $$("[data-open]").forEach(b=>b.onclick=safe(async()=>{let id=Number(b.dataset.open),n=node(id),changes={};if(n.finished&&!S.config.show_finished)changes.show_finished=true;if(!n.effective_active&&!S.config.show_inactive)changes.show_inactive=true;if(Object.keys(changes).length){await api("settings","PUT",changes);await reload(false)}selected=id;let p=node(id);while(p){collapsed.delete(p.id);p=node(p.parent_id)}switchView("infos")}));
 $$("[data-result]").forEach(r=>r.oncontextmenu=e=>nodeContext(e,Number(r.dataset.result)))
}
function favoriteCriteria(q){
 return {...q, active:q.active==="global"?(S.config.show_inactive?"all":"active"):q.active,finished:q.finished==="global"?(S.config.show_finished?"all":"regular"):q.finished}
}
function favoriteEditor(id=null,reopen=false){
 let fav=id?S.favorites.find(x=>x.id===id):null,q=fav?{...defaultSearch(),...fav.criteria}:favoriteCriteria(search);
 let d=dialog(id?"Edit favorite search":"Save favorite search",`<form class="stack" id="favoriteForm"><div class="field"><label>Favorite name</label><input name="name" maxlength="100" required value="${esc(fav?.name||"")}" placeholder="e.g. Priority 0 works"></div><div class="field"><label>View mode</label><select name="mode">${option("tree","Tree waterfall / node-specific",q.mode)}${option("works","Works only",q.mode)}</select></div>${searchFields(q)}</form>`,[{label:"Cancel",action:(_,c)=>{c();if(reopen)favoritesManager()}},{label:"Save favorite",class:"primary",action:async(l,c)=>{
  let f=$("form",l);if(!f.reportValidity())return;let mode=f.elements.mode.value,criteria=getSearchForm(f,mode);criteria.mode=mode;if(mode==="works")criteria.kind="work";
  let r=await api(id?"favorites/"+id:"favorites",id?"PUT":"POST",{name:f.elements.name.value,criteria:favoriteCriteria(criteria)});
  c();if(view==="search"&&!reopen){search={...defaultSearch(),...favoriteCriteria(criteria)};favoriteId=r.id}await reload();toast("Favorite saved.");if(reopen)favoritesManager()
 }}]);
 $("input[name=name]",d.layer).focus()
}
function favoritesManager(){
 let d=dialog("Search favorites manage",`<div class="stack"><div class="tablewrap"><table class="data-table"><thead><tr><th>Favorite</th><th>Criteria</th><th>Actions</th></tr></thead><tbody>${S.favorites.map(f=>{let q=f.criteria;return `<tr><td>${esc(f.name)}</td><td>${esc([q.kind?K[q.kind]+"s":"All nodes",q.term?'“'+q.term+'”':"",q.priority!==""?"Priority "+q.priority:"",q.status,q.chance==="__none__"?"No chance":q.chance,q.finished==="finished"?"Finished only":"",q.from||q.to?[q.from,q.to].join(" → "):""].filter(Boolean).join(" · "))}</td><td><div class="row"><button class="small" data-edit-fav="${f.id}">Edit</button><button class="small danger" data-del-fav="${f.id}">Delete</button></div></td></tr>`}).join("")||'<tr><td colspan="3">No saved favorites.</td></tr>'}</tbody></table></div></div>`,[{label:"Close",action:(_,c)=>c()},{label:"New favorite",class:"primary",action:(_,c)=>{c();favoriteEditor(null,true)}}],"wide");
 $$("[data-edit-fav]",d.layer).forEach(b=>b.onclick=()=>{d.close();favoriteEditor(Number(b.dataset.editFav),true)});
 $$("[data-del-fav]",d.layer).forEach(b=>b.onclick=()=>{let id=Number(b.dataset.delFav);confirmDialog("Delete favorite","Delete this saved search? No organizer records will be changed.",async()=>{await api("favorites/"+id,"DELETE",{});d.close();await reload();favoritesManager();toast("Favorite deleted.")},"Delete")})
}
function massDialog(){
 if(!results.length)return;
 let blank=option("","No change","");
 let d=dialog("Mass changes",`<div class="stack"><p class="hint">Only checked matching records will be changed. Chance applies to works; Finished applies to projects and works. To finish a project, include any unfinished children in the same change or finish them first.</p>
 <div class="row"><button class="small" id="massAll">Select all</button><button class="small" id="massNone">Select none</button><span id="massCount" class="muted"></span></div>
 <div class="checklist mass-list">${results.map(n=>`<label><input data-mass-id="${n.id}" type="checkbox" checked><span><span class="type-icon type-${n.kind}">${icons[n.kind]}</span> ${esc(n.title)}<small>${esc(parentPath(n))}</small></span></label>`).join("")}</div>
 <div class="twocols"><div class="field"><label>Status</label><select data-change="status">${blank}${S.config.statuses.map(x=>option(x,x,"")).join("")}</select></div><div class="field"><label>Priority</label><select data-change="priority">${blank}${[0,1,2,3].map(x=>option(x,x,"")).join("")}</select></div>
 <div class="field"><label>Chance</label><select data-change="chance">${blank}${option("__none__","None (clear)","")}${S.config.chances.map(x=>option(x,x,"")).join("")}</select></div><div class="field"><label>Active</label><select data-change="active">${blank}${option("yes","Active","")}${option("no","Inactive","")}</select></div>
 <div class="field"><label>Finished</label><select data-change="finished">${blank}${option("yes","Finished","")}${option("no","Reopen","")}</select></div></div>
 <div class="twocols">${[["initiate","Initiate"],["deadline","Deadline"]].map(([key,title])=>`<div class="field"><label><input type="checkbox" data-datecheck="${key}"> Change ${title.toLowerCase()}</label><input type="date" data-datevalue="${key}" disabled><small class="muted">Leave blank to clear.</small></div>`).join("")}</div></div>`,[{label:"Cancel",action:(_,c)=>c()},{label:"Apply changes",class:"primary",action:(l,c)=>{
  let ids=$$("[data-mass-id]:checked",l).map(x=>Number(x.dataset.massId)),changes={};
  if(!ids.length)throw Error("Select at least one result.");
  for(let el of $$("[data-change]",l)){let k=el.dataset.change,v=el.value;if(v!=="")changes[k]=k==="active"||k==="finished"?v==="yes":k==="chance"&&v==="__none__"?"":v}
  for(let el of $$("[data-datecheck]:checked",l)){let k=el.dataset.datecheck;changes[k]=$('[data-datevalue="'+k+'"]',l).value}
  if(!Object.keys(changes).length)throw Error("Choose at least one change.");
  confirmDialog("Confirm mass changes",`Apply ${Object.keys(changes).length} field change(s) to ${ids.length} selected record(s)? This is one Undo step.`,async()=>{let r=await api("nodes/mass","POST",{ids,changes});c();await reload();toast(r.changed+" record(s) updated."+(r.skipped?" "+r.skipped+" had inapplicable fields.":""))},"Apply")
 }}],"wide");
 let count=()=>$("#massCount",d.layer).textContent=$$("[data-mass-id]:checked",d.layer).length+" selected";count();
 $("#massAll",d.layer).onclick=()=>{$$("[data-mass-id]",d.layer).forEach(b=>b.checked=true);count()};
 $("#massNone",d.layer).onclick=()=>{$$("[data-mass-id]",d.layer).forEach(b=>b.checked=false);count()};
 $$("[data-mass-id]",d.layer).forEach(b=>b.onchange=count);
 $$("[data-datecheck]",d.layer).forEach(b=>b.onchange=()=>{$('[data-datevalue="'+b.dataset.datecheck+'"]',d.layer).disabled=!b.checked})
}
function minute(s){let [h,m]=s.split(":").map(Number);return h*60+m}
function clock(m){return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0")}
function safeColor(value){return /^#[0-9a-f]{6}$/i.test(value||"")?value:"#b8ded8"}
function colorText(value){
 let n=parseInt(safeColor(value).slice(1),16),r=(n>>16)&255,g=(n>>8)&255,b=n&255;
 return (r*299+g*587+b*114)/1000>145?"#173644":"#ffffff"
}
function weekSegments(day,a,b){
 let start=minute(a),end=minute(b),segments=S.week.filter(w=>w.weekday===day&&w.start<b&&w.end>a).map(w=>({w,s:Math.max(start,minute(w.start)),e:Math.min(end,minute(w.end))})).sort((x,y)=>x.s-y.s||x.e-y.e||x.w.id-y.w.id);
 // Keep overlapping items readable in independent horizontal lanes.
 let group=[],groupEnd=-1,lanes=[];
 function flush(){for(let x of group)x.lanes=lanes.length;group=[];lanes=[];groupEnd=-1}
 for(let x of segments){if(x.s>=groupEnd&&group.length)flush();let lane=lanes.findIndex(e=>e<=x.s);if(lane<0)lane=lanes.length;lanes[lane]=x.e;x.lane=lane;group.push(x);groupEnd=Math.max(groupEnd,x.e)}
 if(group.length)flush();
 return segments.map(({w,s,e,lane,lanes})=>{
  let c=safeColor(w.color),top=(s-start)/(end-start)*100,h=(e-s)/(end-start)*100,left=lane/lanes*100,width=100/lanes;
  return `<div class="weekitem timed-item ${e-s<40?"short-item":""}" style="top:${top}%;height:${h}%;left:${left}%;width:${width}%;--item-color:${c};--item-text:${colorText(c)}" data-weekid="${w.id}" tabindex="0" role="button" title="${esc(w.start+"–"+w.end+" "+w.title+(w.notes?" · "+w.notes:""))}"><time>${w.start}–${w.end}${w.start<a?" · continued":""}</time><strong>${esc(w.title)}</strong></div>`
 }).join("")
}
function weekHTML(){
 return `<div class="controls"><div class="view-title">Weekly template</div><span class="muted">Independent recurring schedule · Monday to Sunday</span><button class="primary" data-action="new-week">＋ Week item</button><button data-action="pdf">PDF</button></div>
 <div class="week-wrap"><div class="week-grid timed-grid"><div class="week-colhead">Period / Time</div>${days.map(x=>`<div class="week-colhead">${x}</div>`).join("")}
 ${periods.map(([name,a,b])=>{
 let duration=(minute(b)-minute(a))/60,px=duration*56;
 return `<div class="period timed-period" style="height:${px}px"><strong>${name}</strong>${Array.from({length:duration},(_,i)=>`<span class="hour-label" style="top:${i*56+3}px">${clock(minute(a)+i*60)}</span>`).join("")}</div>
 ${days.map((day,i)=>`<div class="weekcell timed-cell" data-day="${i}" data-start="${a}" data-end="${b}" style="height:${px}px" title="Click a time to add an item">${weekSegments(i,a,b)}<button class="cellplus" aria-label="Add week item">＋</button></div>`).join("")}`
 }).join("")}</div></div>`
}
function weekEditor(id=null,day=0,start="09:00",end="10:00"){
 let w=id?S.week.find(x=>x.id===id):{title:"",notes:"",weekday:day,start,end,color:"#b8ded8"};if(!w)return;
 let colors=[...new Set(["#b8ded8","#acd4f3","#d9c6ed","#f6d4a4","#f2b9c1","#c8dea5","#e4dfe6","#87cbc0",...S.week.map(x=>safeColor(x.color))])];
 let d=dialog(id?"Edit week item":"New week item",`<form class="stack" id="weekform"><div class="field"><label>Title</label><input name="title" value="${esc(w.title)}" required maxlength="300"></div><div class="field"><label>Day</label><select name="weekday">${days.map((v,i)=>option(i,v,w.weekday)).join("")}</select></div><div class="twocols"><div class="field"><label>Start (HH:MM)</label><input name="start" value="${esc(w.start)}" required placeholder="09:00" pattern="[0-2][0-9]:[0-5][0-9]"></div><div class="field"><label>End (HH:MM, 24:00 allowed)</label><input name="end" value="${esc(w.end)}" required placeholder="10:00" pattern="[0-2][0-9]:[0-5][0-9]"></div></div>
 <div class="field"><label>Color</label><div class="row color-picker"><input type="color" name="color" value="${safeColor(w.color)}" aria-label="Custom color"><div class="row">${colors.map(c=>`<button type="button" class="color-swatch" aria-label="Use color ${c}" title="${c}" data-color="${c}" style="background:${c}"></button>`).join("")}</div></div></div>
 <div class="field"><label>Notes</label><textarea name="notes" rows="4">${esc(w.notes)}</textarea></div></form>`,[{label:"Cancel",action:(_,c)=>c()},...(id?[{label:"Delete",class:"danger",action:()=>weekDelete(id,d.close)}]:[]),{label:"Save",class:"primary",action:async(l,c)=>{let f=$("form",l);if(!f.reportValidity())return;await api(id?"week/"+id:"week",id?"PUT":"POST",Object.fromEntries(new FormData(f)));c();await reload();toast("Week item saved.")}}]);
 $$("[data-color]",d.layer).forEach(b=>b.onclick=()=>{$("input[name=color]",d.layer).value=b.dataset.color});
 $("form",d.layer).onsubmit=e=>{e.preventDefault();$(".dialog-footer button:last-child",d.layer).click()};$("input",d.layer).focus()
}
function weekDelete(id,close=()=>{}){confirmDialog("Delete week item","Move this weekly template item to Trash?",()=>confirmDialog("Confirm deletion","Are you sure you want to move the item to App Trash?",async()=>{await api("week/"+id+"/delete","POST",{});close();await reload();toast("Week item moved to Trash.")},"Move to Trash"),"Continue")}
function bindWeek(){
 $$(".weekcell").forEach(c=>c.onclick=e=>{let a=minute(c.dataset.start),b=minute(c.dataset.end),rect=c.getBoundingClientRect(),m=e.target.matches(".cellplus")?a:Math.min(b-15,Math.max(a,a+Math.floor((e.clientY-rect.top)/rect.height*(b-a)/15)*15));weekEditor(null,Number(c.dataset.day),clock(m),clock(Math.min(1440,m+60)))});
 $$("[data-weekid]").forEach(w=>{let id=Number(w.dataset.weekid);w.onclick=e=>{e.stopPropagation();weekEditor(id)};w.onkeydown=e=>{if(e.key==="Enter"){e.stopPropagation();weekEditor(id)}};w.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();contextMenu(e,[{label:"Edit",action:()=>weekEditor(id)},{label:"Delete",action:()=>weekDelete(id)}])}})
}
function sortDialog(){let levels=[...S.config.sort];while(levels.length<3)levels.push({key:"",asc:true});dialog("Global sorting",`<div class="stack"><p class="hint">Applied to the hierarchy, Gantt rows and search results. Projects remain above works within the same parent. Column header sorting temporarily overrides search ordering.</p>${levels.map((s,i)=>`<div class="twocols"><div class="field"><label>Level ${i+1}</label><select name="key">${i?option("","None",s.key):""}${Object.entries(fields).map(([k,v])=>option(k,v,s.key)).join("")}</select></div><div class="field"><label>Direction</label><select name="direction">${option("asc","Ascending",s.asc?"asc":"desc")}${option("desc","Descending",s.asc?"asc":"desc")}</select></div></div>`).join("")}</div>`,[{label:"Cancel",action:(_,c)=>c()},{label:"Apply",class:"primary",action:async(l,c)=>{let ds=$$('select[name="direction"]',l);let sort=$$('select[name="key"]',l).map((x,i)=>({key:x.value,asc:ds[i].value==="asc"})).filter(s=>s.key);await api("settings","PUT",{sort});headerSort=null;c();await reload();toast("Sorting updated.")}}])}
function optionsDialog(){let c=S.config;dialog("Options",`<div class="stack"><div class="field"><label>SQLite database file (server-side path)</label><input id="dbpath" value="${esc(c.database)}" placeholder="/path/to/panagenda.sqlite3"><p class="hint">Enter the local path on the machine running PanAgenda. An existing PanAgenda database will open; a missing file will be created in an existing directory. This does not move data.</p></div><div class="twocols"><div class="field"><label>Status list (one per line)</label><textarea id="statuses" rows="6">${esc(c.statuses.join("\n"))}</textarea></div><div class="field"><label>Chances list (one per line)</label><textarea id="chances" rows="6">${esc(c.chances.join("\n"))}</textarea></div></div><p class="hint">Parent and dependency lists are generated live from the database. Priority is always 0–3. Existing records retain their former status/chance values if you remove them from these lists.</p><div class="field"><label>Keyboard shortcuts</label><div class="twocols">${Object.entries(c.shortcuts).map(([k,v])=>`<div class="field"><label>${esc({target:"New target",project:"New project",work:"New work",search:"Search view",gantt:"Gantt view",week:"Week view"}[k])}</label><input data-shortcut="${k}" value="${esc(v)}" placeholder="Alt+Shift+T"></div>`).join("")}</div><p class="hint">Use Ctrl, Alt, Shift and a letter, separated by +. Clear a shortcut to disable it.</p></div></div>`,[{label:"Cancel",action:(_,c)=>c()},{label:"Save settings",class:"primary",action:async(l,close)=>{let database=$("#dbpath",l).value.trim();if(database!==c.database&&!confirm("Switch database? The existing database will not be copied or moved."))return;let shortcuts=Object.fromEntries($$("[data-shortcut]",l).map(x=>[x.dataset.shortcut,x.value.trim()]));await api("settings","PUT",{database,statuses:$("#statuses",l).value.split("\n").map(x=>x.trim()).filter(Boolean),chances:$("#chances",l).value.split("\n").map(x=>x.trim()).filter(Boolean),shortcuts});if(database!==c.database){selected=null;collapsed.clear()}close();await reload();toast("Settings saved.")}}],"wide")}
async function exportPdf(){let ids=view==="search"?results.map(n=>n.id):view==="infos"?(selected&&visibleNodes().some(n=>n.id===selected)?[selected]:flattened().map(r=>r.n.id)):flattened().map(r=>r.n.id);let r=await fetch("/api/pdf",{method:"POST",headers:{"Content-Type":"application/json","X-PanAgenda":"1"},body:JSON.stringify({view,ids,from,to})});if(!r.ok){let d=await r.json().catch(()=>({}));throw Error(d.error||"PDF export failed.")}let url=URL.createObjectURL(await r.blob()),a=document.createElement("a");a.href=url;a.download="PanAgenda_"+view+".pdf";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);toast("PDF exported.")}
function action(name,id){switch(name){case"new-same":{let n=node(selected);return editor(n?.kind||"target",null,n?.parent_id??null)}case"undo":return undo();case"favorites":return favoritesManager();case"favorite-save":return favoriteEditor();case"mass":return massDialog();case"new-target":return editor("target");case"new-project":return editor("project");case"new-work":return editor("work");case"new-week":return weekEditor();case"sort":return sortDialog();case"options":return optionsDialog();case"trash":return trashDialog();case"pdf":return exportPdf();case"delete":return deleteDialog(Number(id));case"mmap":return mmap(Number(id));case"about":return dialog("About PanAgenda",'<div class="stack"><h2 style="margin:0">PanAgenda v1.1.1</h2><p>by Georgios Tsakalos (2026)</p><p>Personal Targets, Projects &amp; Works organizer.</p><p class="hint">Python · Flask · SQLite<br>Life, Month and Day planning with an independent weekly schedule.</p></div>',[{label:"Close",action:(_,c)=>c()}])}}
function render(){if(!initialized)return;let previous=$(".tree")?.scrollTop||0,ganttTop=$(".gantt-scroll")?.scrollTop||0,ganttLeft=$(".gantt-scroll")?.scrollLeft||0;$("#main").innerHTML=view==="infos"?infoHTML():view==="gantt"?ganttHTML():view==="search"?searchHTML():weekHTML();$("#globalfilter").style.display=view==="week"?"none":"";$("#finishedfilter").style.display=view==="week"?"none":"";let n=visibleNodes(), totals=Object.keys(K).map(k=>n.filter(x=>x.kind===k).length+" "+K[k].toLowerCase()+(n.filter(x=>x.kind===k).length===1?"":"s"));$("#status").textContent=view==="week"?S.week.length+" template item"+(S.week.length===1?"":"s"):totals.join("  ·  ")+(selected&&node(selected)?"  |  "+node(selected).title:"");if(view==="infos"||view==="gantt")bindTree();if(view==="infos"){let f=$(".nodeform");if(f){$(".detail-head").oncontextmenu=e=>nodeContext(e,selected);bindForm(f);$("#inlineEdit").onclick=()=>{enableForm(f);$("#inlineSave").disabled=false;$("#inlineCancel").disabled=false;$("#inlineEdit").disabled=true;f.elements.title.focus()};$("#inlineCancel").onclick=()=>render();$("#inlineSave").onclick=safe(()=>saveForm(f,selected));f.onsubmit=safe(e=>{e.preventDefault();if(!$("#inlineSave").disabled)return saveForm(f,selected)})}}if(view==="gantt"){bindGantt();$(".gantt-scroll").scrollTop=ganttTop;$(".gantt-scroll").scrollLeft=ganttLeft;bindMonthNav()}if(view==="search")bindSearch();if(view==="week")bindWeek();if($(".tree"))$(".tree").scrollTop=previous}
document.addEventListener("click",safe(async e=>{let b=e.target.closest("[data-action],[data-view],.menu-trigger");if(!e.target.closest(".context"))$("#context").hidden=true;if(b?.classList.contains("menu-trigger")&&b.parentElement.classList.contains("menu")){let m=b.parentElement,was=m.classList.contains("open");$$(".menu.open").forEach(x=>x.classList.remove("open"));m.classList.toggle("open",!was);return}$$(".menu.open").forEach(x=>x.classList.remove("open"));if(!initialized)return;if(b?.dataset.view)switchView(b.dataset.view);else if(b?.dataset.action)await guardInline(()=>action(b.dataset.action,b.dataset.id))}));
document.addEventListener("keydown",safe(e=>{if(e.key==="Escape"){let d=$$(".overlay").at(-1);if(d)d.remove();else $("#context").hidden=true;return}if(!initialized||e.repeat||e.target.matches("input,textarea,select,[contenteditable]")||$(".overlay"))return;if(e.ctrlKey&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==="z"){e.preventDefault();return guardInline(undo)}let combo=[e.ctrlKey?"Ctrl":"",e.altKey?"Alt":"",e.shiftKey?"Shift":"",""+e.key.toUpperCase()].filter(Boolean).join("+").toLowerCase();for(let[k,v]of Object.entries(S.config.shortcuts)){if(v&&combo===v.toLowerCase()){e.preventDefault();if(["target","project","work"].includes(k))guardInline(()=>editor(k));else switchView(k);break}}}));
for(let [id,key] of [["inactive","show_inactive"],["finished","show_finished"]]){
 $("#"+id).onchange=safe(e=>{let checked=e.target.checked;if(inlineEditing())e.target.checked=!!S.config[key];return guardInline(async()=>{try{await api("settings","PUT",{[key]:checked});await reload()}catch(err){$("#"+id).checked=!!S.config[key];throw err}})})
}
window.addEventListener("beforeunload",e=>{if(inlineEditing()){e.preventDefault();e.returnValue=""}});
async function undo(){if(!S.undo){toast("Nothing to undo.");return}let r=await api("undo","POST",{expected:S.undo.id});await reload();toast("Undone: "+r.label+".")}

$("#logout").onclick=safe(async()=>{await api("logout","POST",{});location.reload()});
async function boot(){let auth=await api("auth");if(auth.required&&!auth.authenticated){$("#main").innerHTML='<form class="login stack"><h1>Sign in to PanAgenda</h1><div class="field"><label>Password</label><input type="password" name="password" required autofocus autocomplete="current-password"></div><button class="primary">Sign in</button></form>';$("#status").textContent="Authentication required";$(".login").onsubmit=safe(async e=>{e.preventDefault();await api("login","POST",{password:e.target.elements.password.value});location.reload()});return}$("#logout").hidden=!auth.required;initialized=true;await reload()}
safe(boot)();
