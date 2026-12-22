"use strict";
const $=(q,r=document)=>r.querySelector(q), $$=(q,r=document)=>Array.from(r.querySelectorAll(q));
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const K={master:"Master project",project:"Project"}, icons={master:"◆",project:"■"};
const days=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
const periods=[["Morning","07:00","14:00"],["Noon","14:00","17:00"],["Afternoon","17:00","20:00"],["Night","20:00","24:00"]];
const fields={priority:"Priority",name:"Name",parent:"Parent",child_load:"Childs' load",status:"Status",initiate:"Initiate",deadline:"Deadline",kind:"Node type",active:"Active",finished:"Finished",chance:"Chance",finished_at:"Finished date"};
let S={nodes:[],edges:[],relatives:[],week:[],config:{statuses:[],chances:[],sort:[],shortcuts:{}}}, view="infos", selected=null, collapsed=new Set(), headerSort=null, results=[], search=defaultSearch(), initialized=false, toastTimer, lastDrag=null, favoriteId=null, searchRows=[], scrollToDate=null;
// Media queries are the only device test: no device-specific routes or APIs.
const MOBILE_QUERY="(max-width: 760px), (max-width: 1000px) and (pointer: coarse)";
function isMobile(){return typeof matchMedia==="function"?matchMedia(MOBILE_QUERY).matches:innerWidth<=760}
let mobileFiltersOpen=false, mobileOpening=false;
function defaultSearch(){return {term:"",from:"",to:"",status:"",kind:"",active:"global",priority:"",chance:"",finished:"global",mode:"tree"}}
let scale="month", from, to;
function monthRange(){let n=new Date();from=iso(new Date(n.getFullYear(),n.getMonth()-6,1));to=iso(new Date(n.getFullYear(),n.getMonth()+7,0));scrollToDate=iso(new Date(n.getFullYear(),n.getMonth(),1))}
monthRange();
function iso(d){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")}
function dateN(s){return Date.parse(s+"T00:00:00Z")/86400000}
function dateS(n){return new Date(n*86400000).toISOString().slice(0,10)}
function displayDate(s){return s?s.split("-").reverse().join("/"):"—"}
function today(){return iso(new Date())}
// Visible date fields are locale-independent; API values remain ISO YYYY-MM-DD.
function parseDisplayDate(value){
 let raw=String(value??"").trim();if(!raw)return "";
 let m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw);
 if(!m||m[3]==="0000")throw Error("Use a valid date in dd/mm/yyyy format.");
 let v=m[3]+"-"+m[2]+"-"+m[1],d=new Date(v+"T00:00:00Z");
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==v)throw Error("Use a valid date in dd/mm/yyyy format.");
 return v
}
function dateControl(attrs,value,off="",label="Date"){
 return `<div class="date-control"><input type="text" class="date-text" data-agenda-date ${attrs} value="${esc(value?displayDate(value):"")}" placeholder="dd/mm/yyyy" title="dd/mm/yyyy" aria-label="${esc(label)} (dd/mm/yyyy)" maxlength="10" autocomplete="off" ${off}><button type="button" class="date-open" title="Open calendar" aria-label="Open ${esc(label)} calendar" ${off}><span class="calendar-icon" aria-hidden="true"></span></button><input type="date" class="date-native" tabindex="-1" aria-hidden="true" ${off}></div>`
}
function bindDateControls(root){
 $$(".date-control",root).forEach(box=>{
  let text=$("[data-agenda-date]",box),native=$(".date-native",box),button=$(".date-open",box);
  function sync(){try{native.value=parseDisplayDate(text.value)}catch{native.value=""}}
  native.onchange=()=>{text.value=native.value?displayDate(native.value):"";text.dispatchEvent(new Event("input",{bubbles:true}))};
  text.oninput=sync;
  button.onclick=()=>{sync();try{if(typeof native.showPicker==="function")native.showPicker();else native.focus()}catch{native.focus()}};
  sync()
 })
}
function currentDateRange(period,now=new Date()){
 let y=now.getFullYear(),m=now.getMonth(),d=now.getDate();
 if(period==="month")return {from:iso(new Date(y,m,1)),to:iso(new Date(y,m+1,0))};
 let monday=d-(now.getDay()+6)%7;
 return {from:iso(new Date(y,m,monday)),to:iso(new Date(y,m,monday+6))}
}
function lifeRange(){
 let now=new Date().getFullYear(),ds=visibleNodes().flatMap(n=>[n.initiate,n.deadline,n.effective_start,n.effective_end]).filter(Boolean).sort();
 from=(ds.length?Math.min(now,Number(ds[0].slice(0,4))):now).toString().padStart(4,"0")+"-01-01";
 to=(ds.length?Math.max(now,Number(ds.at(-1).slice(0,4))):now+4).toString().padStart(4,"0")+"-12-31";scrollToDate=from
}
function node(i){return S.nodes.find(n=>n.id===Number(i))}
function path(n){let a=[];while(n){a.unshift(n.title);n=node(n.parent_id)}return a.join(" → ")}
function parentPath(n){return n.parent_id?path(node(n.parent_id)):"—"}
function descendants(i){let set=new Set([Number(i)]),q=[Number(i)];while(q.length){let x=q.pop();for(let n of S.nodes.filter(n=>n.parent_id===x)){set.add(n.id);q.push(n.id)}}return set}
function toast(msg,error=false){let t=$("#toast");t.textContent=msg;t.className="show"+(error?" error":"");clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.className="",3600)}
async function api(url,method="GET",body){let opts={method,headers:{"X-PanAgenda":"1"}};if(body!==undefined){opts.headers["Content-Type"]="application/json";opts.body=JSON.stringify(body)}let r=await fetch("/api/"+url,opts);if(!r.ok){let j=await r.json().catch(()=>({}));throw Error(j.error||"Request failed ("+r.status+").")}return r.json()}
function safe(fn){return async (...args)=>{try{await fn(...args)}catch(e){toast(e.message,true);console.error(e)}}}
let stateRequest=0;
function applyState(fresh,renderNow=true){
 S=fresh;
 if(selected&&!visibleNodes().some(n=>n.id===selected))selected=null;
 if(!selected&&S.nodes.length)selected=visibleNodes().find(n=>n.kind==="master")?.id||visibleNodes()[0]?.id||null;
 $("#inactive").checked=S.config.show_inactive;$("#finished").checked=S.config.show_finished;
 if(favoriteId){let fav=S.favorites.find(f=>f.id===favoriteId);if(fav)search={...defaultSearch(),...fav.criteria};else favoriteId=null}
 $("#undoMenu").disabled=!S.undo;$("#undoMenu").title=S.undo?"Undo: "+S.undo.label:"Nothing to undo";
 if(renderNow)render()
}
async function reload(renderNow=true){
 let ticket=++stateRequest,fresh=await api("state");
 if(ticket===stateRequest)applyState(fresh,renderNow);
}
let favoriteRefreshRunning=false;
function favoriteCanRefresh(){
 if(!initialized||view!=="search"||!favoriteId||document.hidden||$(".overlay")||mobileOpening)return false;
 try{return JSON.stringify(getSearchForm($("#searchForm")))===JSON.stringify(search)}catch{return false}
}
async function refreshFavorite(){
 if(favoriteRefreshRunning||!favoriteCanRefresh())return;
 favoriteRefreshRunning=true;
 let ticket=stateRequest,id=favoriteId;
 try{
  let fresh=await api("state");
  if(ticket!==stateRequest||favoriteId!==id||!favoriteCanRefresh())return;
  if(JSON.stringify(fresh)!==JSON.stringify(S))applyState(fresh)
 }catch(e){console.debug("Favorite refresh deferred:",e.message)}finally{favoriteRefreshRunning=false}
}
function visibleNodes(){return S.nodes.filter(n=>(S.config.show_inactive||n.effective_active)&&(S.config.show_finished||!n.finished))}
function ancestorKind(n,kind){while(n){if(n.kind===kind)return n;n=node(n.parent_id)}return null}
// Build master membership and descendant priority counts once per loaded state.
let sortCacheNodes=null,sortCache=null;
function masterSortContext(){
 if(sortCacheNodes===S.nodes)return sortCache;
 let idx=new Map(S.nodes.map(n=>[n.id,n])),master=new Map(),load=new Map();
 for(let n of S.nodes){
  let root=n,trail=[];
  while(root&&root.kind!=="master"&&!master.has(root.id)){trail.push(root.id);root=idx.get(root.parent_id)}
  let m=root?.kind==="master"?root:root?master.get(root.id):null;
  master.set(n.id,m);trail.forEach(i=>master.set(i,m));
  if(n.kind==="project"&&m){let counts=load.get(m.id)||[0,0];if(n.priority===0||n.priority===1)counts[n.priority]++;load.set(m.id,counts)}
 }
 sortCacheNodes=S.nodes;sortCache={master,load};return sortCache
}
function sortValue(n,key,local=false){
 switch(key){
  case "name":return n.title;
  case "parent":{if(local)return parentPath(n);let m=masterSortContext().master.get(n.id);return [m?.priority??4,m?.title??""]}
  case "child_load":{let c=masterSortContext(),m=c.master.get(n.id),counts=c.load.get(m?.id)||[0,0];return [-counts[0],-counts[1]]}
  case "active":return n.active?0:1;
  default:return n[key]??"";
 }
}
function compareValue(x,y){
 if(Array.isArray(x)&&Array.isArray(y)){for(let i=0;i<x.length;i++){let d=compareValue(x[i],y[i]);if(d)return d}return 0}
 return typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y),undefined,{numeric:true,sensitivity:"base"})
}
function cmp(a,b,list=S.config.sort){for(let s of list){let d=compareValue(sortValue(a,s.key,s.local),sortValue(b,s.key,s.local));if(d)return s.asc?d:-d}return a.id-b.id}
function flattened(ignoreCollapse=false){
 let arr=[], vis=visibleNodes(), children=new Map();for(let n of vis){let p=n.parent_id||0;if(!children.has(p))children.set(p,[]);children.get(p).push(n)}
 function visit(n,depth){arr.push({n,depth,has:(children.get(n.id)||[]).length>0});if(ignoreCollapse||!collapsed.has(n.id)){let kids=children.get(n.id)||[];kids.sort((a,b)=>cmp(a,b)).forEach(k=>visit(k,depth+1))}}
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
function switchView(v){if(!["infos","gantt","search","week","eagle","calprint"].includes(v))return;if(v===view){if(v==="search")return refreshFavorite();return}return guardInline(async()=>{view=v;if(v==="eagle"){eagleZoom=null;eagleScroll={x:0,y:0}};$$(".tab").forEach(b=>b.classList.toggle("active",b.dataset.view===v));if(v==="search")await reload();else render();if(isMobile())$("#main").scrollTop=0})}
function treeRow({n,depth,has}){return `<div class="tree-row ${selected===n.id?"selected":""} ${n.effective_active?"":"inactive"} ${n.finished?"finished-node":""}" data-node="${n.id}" draggable="${n.kind!=="master"}" tabindex="0" style="--depth:${Math.min(depth,20)};padding-left:${6+Math.min(depth,20)*17}px" title="${esc(path(n))}"><button class="toggle" data-toggle="${n.id}" ${has?"":"disabled"} aria-label="${collapsed.has(n.id)?"Expand":"Collapse"}">${has?(collapsed.has(n.id)?"+":"−"):""}</button><span class="type-icon type-${n.kind}">${icons[n.kind]}</span><span class="tree-name">${esc(n.title)}${n.finished?' <span class="finish-mark" title="Finished">✓</span>':""}</span><span class="priority p${n.priority}">P${n.priority}</span></div>`}
function treeHTML(){return `<aside class="sidebar"><div class="sidehead"><h2>My organizer</h2><button class="small" data-tree="expand" title="Expand all">＋</button><button class="small" data-tree="collapse" title="Collapse all">−</button><button class="small mobile-refresh" data-action="refresh" title="Refresh organizer" aria-label="Refresh organizer">↻</button><button class="small primary desktop-only" data-action="new-same" title="New ${K[node(selected)?.kind||"master"]}">New</button></div><div class="tree"><div class="rootline">▱ &nbsp; MASTER PROJECTS</div>${flattened().map(treeRow).join("")||'<div class="tree-note">No visible master projects. Create a master project to begin organizing.</div>'}</div></aside>`}
function option(value,label,sel){return `<option value="${esc(value)}" ${String(value)===String(sel)?"selected":""}>${esc(label)}</option>`}
function eligibleParents(id){let excluded=id?descendants(id):new Set();return S.nodes.filter(n=>!excluded.has(n.id)).sort((a,b)=>path(a).localeCompare(path(b)))}
function parentOptions(kind,id,sel){return option("","Select parent",sel)+eligibleParents(id).map(n=>option(n.id,path(n)+(n.finished?" [Finished]":""),sel)).join("")}
function listedOptions(values,current){return [...new Set([...values,...(current&&!values.includes(current)?[current]:[])])].map(v=>option(v,v,current)).join("")}
function relativeIds(id){return (S.relatives||[]).filter(r=>r.a===id||r.b===id).map(r=>r.a===id?r.b:r.a)}
function nodeForm(n,edit,inline=false){
 let off=edit?"":"disabled",project=n.kind==="project";
 let preds=S.edges.filter(e=>e.successor===n.id).map(e=>e.predecessor),succs=S.edges.filter(e=>e.predecessor===n.id).map(e=>e.successor),relatives=relativeIds(n.id);
 let kids=S.nodes.filter(x=>x.parent_id===n.id),parent=node(n.parent_id);
 let priority=`<div class="field compact-field"><label>Priority</label><select name="priority" ${off}>${[0,1,2,3].map(p=>option(p,p===0?"0 — Highest":p===3?"3 — Lowest":p,n.priority??2)).join("")}</select></div>`;
 let status=`<div class="field compact-field"><label>Status</label><select name="status" ${off}>${listedOptions(S.config.statuses,n.status)}</select></div>`;
 let timeline=`<div class="actual"><strong>${project&&!kids.length?"Project timeline":"Child-derived timeline"}</strong><br>Actual: ${displayDate(n.actual_start)} → ${displayDate(n.actual_end)}</div>`;
 let childButton=`<button type="button" class="relation-button" data-children="${n.id||""}" ${n.id?"":"disabled"}>Child projects <span class="relcount">${kids.length}</span></button>`;
 let relButton=(key,title,ids)=>`<button type="button" class="relation-button" data-rel="${key}" ${off}>${title}<span class="relcount">${ids.length}</span></button>`;
 return `<form class="nodeform ${project?"project-form":"master-form"}" data-kind="${n.kind}" data-id="${n.id||""}" data-preds="${preds.join(",")}" data-succs="${succs.join(",")}" data-relatives="${relatives.join(",")}">
 <div class="fields">
 <div class="field compact-field title-field"><label>Title</label><input name="title" required ${off} value="${esc(n.title||"")}" maxlength="300" placeholder="${K[n.kind]} name"></div>
 ${project?`<div class="twocols priority-flags">${priority}<div class="row node-flags"><label><input name="active" type="checkbox" ${n.active===false||n.active===0?"":"checked"} ${off}> Active</label><label><input name="finished" type="checkbox" ${n.finished?"checked":""} ${off}> Finished</label>${n.finished_at?`<span class="muted finished-on">Finished on ${displayDate(n.finished_at)}</span>`:""}</div></div>
 <div class="twocols">${status}<div class="field compact-field"><label>Chance</label><select name="chance" ${off}>${option("","None",n.chance||"")}${listedOptions(S.config.chances,n.chance)}</select></div></div>`:`<div class="twocols">${priority}${status}</div>`}
 <div class="twocols"><div class="field compact-field date-field"><label>Initiate</label>${dateControl('name="initiate"',n.initiate,off,"Initiate")}</div><div class="field compact-field date-field"><label>Deadline</label>${dateControl('name="deadline"',n.deadline,off,"Deadline")}</div></div>
 ${project?`<input type="hidden" name="parent_id" value="${n.parent_id||""}" ${off}><div class="relgroup project-relations">
 <button type="button" class="relation-button parent-button" data-parent ${off}>Parent<span class="parent-choice" title="${esc(parent?path(parent):"Choose a parent")}">${esc(parent?.title||"Select…")}</span></button>
 ${relButton("preds","Predecessors",preds)}
 ${relButton("relatives","Relatives",relatives)}
 ${relButton("succs","Successors",succs)}
 ${timeline}${childButton}
 </div>`:`<div class="relgroup project-relations">${timeline}${childButton}</div>`}
 ${inline?`<div class="actions project-inline-actions"><button type="button" id="inlineCancel" disabled>Cancel</button><button type="button" id="inlineEdit">Edit</button><button type="button" id="inlineSave" class="primary" disabled>Save</button><button type="button" data-action="delete" data-id="${n.id}" class="danger">Delete</button><button type="button" data-action="mmap" data-id="${n.id}">MMap</button></div>`:""}
 </div><div class="field notes"><label>Notes</label><textarea name="notes" maxlength="20000" ${off} placeholder="Notes, goals and details…">${esc(n.notes)}</textarea></div></form>`
}
function infoHTML(){let n=node(selected);if(n&&!visibleNodes().includes(n))n=null;return `<div class="workspace">${treeHTML()}<section class="content">${n?`<div class="detail-head"><div><div class="kind-label type-${n.kind}">${icons[n.kind]} ${K[n.kind]}</div><h1>${esc(n.title)}</h1><div class="crumb">${esc(parentPath(n))}</div></div><span class="status-pill">${esc(n.status)}</span></div><div class="detail-body">${nodeForm(n,false,true)}</div>`:`<div class="empty"><div class="empty-icon">◆</div><h2>Your life, organized.</h2><p>Start with a master project, then add projects at any level. Select any node in the tree to view its information.</p><div class="empty-actions"><button class="primary" data-action="new-master">Create master project</button>${S.nodes.length?'<button data-action="new-project">Create project</button>':""}</div></div>`}</section></div>`}
function formData(form){
 if(!form.reportValidity())return null;
 let f=new FormData(form),o=Object.fromEntries(f);o.kind=form.dataset.kind;o.parent_id=o.parent_id?Number(o.parent_id):null;
 if(o.kind==="project"&&!o.parent_id){toast("Choose a parent.",true);$("[data-parent]",form).focus();return null}
 o.active=o.kind==="master"||!!form.elements.active?.checked;o.initiate=parseDisplayDate(o.initiate);o.deadline=parseDisplayDate(o.deadline);o.finished=!!form.elements.finished?.checked;o.priority=Number(o.priority);
 o.predecessors=form.dataset.preds.split(",").filter(Boolean).map(Number);o.successors=form.dataset.succs.split(",").filter(Boolean).map(Number);
 // Submitting other fields must not overwrite reciprocal links changed on another device.
 if(form.dataset.relativesDirty==="1")o.relatives=form.dataset.relatives.split(",").filter(Boolean).map(Number);
 return o
}
function bindForm(form){
 form.oninput=()=>form.dataset.dirty="1";form.onchange=()=>form.dataset.dirty="1";
 $$("[data-rel]",form).forEach(b=>b.onclick=()=>relationsPicker(form,b.dataset.rel));
 $$("[data-children]",form).forEach(b=>b.onclick=()=>childrenDialog(Number(b.dataset.children)));
 let parent=$("[data-parent]",form);
 if(parent)parent.onclick=()=>pickParent(Number(form.dataset.id),Number(form.elements.parent_id.value),p=>{
  form.elements.parent_id.value=p.id;
  let label=$(".parent-choice",parent);label.textContent=p.title;label.title=path(p);form.dataset.dirty="1"
 });
}
function enableForm(form){$$("input,select,textarea,button",form).filter(el=>!el.closest(".project-inline-actions")).forEach(el=>el.disabled=el.hasAttribute("data-children")&&!el.dataset.children);bindForm(form)}
function dialog(title,body,buttons=[],size=""){let layer=document.createElement("div");layer.className="overlay";layer.innerHTML=`<section class="dialog ${size}" role="dialog" aria-modal="true"><div class="dialog-head"><h2>${esc(title)}</h2><button class="close" aria-label="Close">×</button></div><div class="dialog-body">${body}</div><div class="dialog-footer"></div></section>`;$("#dialogs").append(layer);bindDateControls(layer);let close=()=>layer.remove();$(".close",layer).onclick=close;buttons.forEach(b=>{let e=document.createElement("button");e.textContent=b.label;e.className=b.class||"";e.onclick=safe(()=>b.action(layer,close));$(".dialog-footer",layer).append(e)});return {layer,close}}
function confirmDialog(title,msg,action,label="Confirm"){return dialog(title,`<p style="line-height:1.6;margin:0">${esc(msg)}</p>`,[{label:"Cancel",action:(_,close)=>close()},{label,class:"danger",action:async(_,close)=>{await action();close()}}])}
function bindChoiceSearch(d){
 $("#relSearch",d.layer).oninput=e=>$$("[data-label]",d.layer).forEach(l=>l.style.display=l.dataset.label.includes(e.target.value.trim().toLowerCase())?"":"none")
}
function choiceLabel(n,type,checked){
 return `<label data-label="${esc(path(n).toLowerCase())}"><input type="${type}" name="relationChoice" value="${n.id}" ${checked?"checked":""}><span><span class="type-icon type-${n.kind}">${icons[n.kind]}</span> ${esc(n.title)}${n.finished?" · Finished":""}<small>${esc(parentPath(n))}</small></span></label>`
}
function pickParent(id,current,apply,title="Select parent",label="Apply"){
 let eligible=eligibleParents(id);
 let d=dialog(title,`<div class="stack"><p class="hint">Select exactly one parent outside this project's own subtree.</p><div class="field"><input type="search" placeholder="Find parent…" id="relSearch" aria-label="Filter parent choices"></div><div class="checklist">${eligible.map(n=>choiceLabel(n,"radio",n.id===current)).join("")||'<p class="hint">No eligible parent projects.</p>'}</div></div>`,[{label:"Cancel",action:(_,c)=>c()},{label,class:"primary",action:async(l,c)=>{let selected=$('input[name=relationChoice]:checked',l);if(!selected){toast("Choose one parent.",true);return}let p=node(Number(selected.value));if(!p)throw Error("Parent no longer exists.");await apply(p);c()}}]);
 bindChoiceSearch(d);return d
}
function relationsPicker(form,key){
 let kind=form.dataset.kind,id=Number(form.dataset.id),picked=new Set((form.dataset[key]||"").split(",").filter(Boolean).map(Number)),relative=key==="relatives";
 let eligible=S.nodes.filter(n=>n.id!==id&&kind==="project"&&n.kind==="project"&&(relative||!n.finished||picked.has(n.id))).sort((a,b)=>path(a).localeCompare(path(b)));
 let title=relative?"Select relatives":key==="preds"?"Select predecessors":"Select successors";
 let hint=relative?"Select related projects. Each link is reciprocal and direct only; no links are inferred between selected projects. Relative links do not affect timing or hierarchy.":"Select multiple nodes. Invalid circular dependencies will be rejected on save.";
 let d=dialog(title,`<div class="stack"><p class="hint">${hint}</p><div class="field"><input type="search" placeholder="Filter nodes…" id="relSearch" aria-label="Filter projects"></div><div class="checklist">${eligible.map(n=>choiceLabel(n,"checkbox",picked.has(n.id))).join("")||'<p class="hint">There are no eligible nodes.</p>'}</div></div>`,[{label:"Cancel",action:(_,close)=>close()},{label:"Apply",class:"primary",action:(l,close)=>{let ids=$$('input[type=checkbox]:checked',l).map(x=>x.value);form.dataset[key]=ids.join(",");form.dataset.dirty="1";if(relative)form.dataset.relativesDirty="1";$('[data-rel="'+key+'"] .relcount',form).textContent=ids.length;close()}}]);
 bindChoiceSearch(d)
}
async function saveForm(form,id,close){if(form.dataset.saving==="1")return false;let v=formData(form);if(!v)return false;if(id&&v.kind==="project"&&v.finished){let sub=descendants(id),remaining=S.nodes.filter(n=>n.id!==Number(id)&&sub.has(n.id)&&!n.finished);if(remaining.length){if(!confirm("This project has "+remaining.length+" unfinished descendant(s). Mark the entire project subtree as Finished?"))return false;v.finish_descendants=true}}form.dataset.saving="1";let locked=Array.from(form.closest(".dialog")?.querySelectorAll(".dialog-footer button,.dialog-head .close")||[]).filter(b=>!b.disabled);locked.forEach(b=>b.disabled=true);try{let r=await api(id?"nodes/"+id:"nodes",id?"PUT":"POST",v);selected=r.id;if(close)close();await reload(false);expandAncestors(r.id);render();toast("Saved "+K[v.kind].toLowerCase()+".");return true}finally{delete form.dataset.saving;locked.forEach(b=>b.disabled=false)}}
function editor(kind,id=null,parentOverride=undefined){
 let n=id?node(id):{kind,priority:2,status:S.config.statuses[0],active:true,finished:false,chance:""};
 if(!n)return;
 if(!id&&kind==="project"){
  let parent=node(selected);n.parent_id=parentOverride!==undefined?parentOverride:parent?.id??null;
  if(!S.nodes.some(x=>x.kind==="master")){toast("Create a master project first.",true);return}
 }
 let buttons=[{label:"Cancel",action:(_,c)=>c()},{label:"Save",class:"primary",action:(l,c)=>saveForm($("form",l),id,c)}];
 if(id){buttons.push({label:"Delete",class:"danger",action:(_,c)=>{c();deleteDialog(id)}},{label:"MMap",action:(l,c)=>{if($("form",l).dataset.dirty==="1"&&!confirm("Discard unsaved edits and open MMap?"))return;c();mmap(id)}})}
 let d=dialog((id?"Edit ":"New ")+K[kind],nodeForm(n,true),buttons,"wide project-editor");let form=$("form",d.layer);bindForm(form);form.onsubmit=safe(e=>{e.preventDefault();return saveForm(form,id,d.close)});if(!isMobile())form.elements.title.focus()
}
function deleteDialog(id){
 let n=node(id);if(!n)return;let kids=S.nodes.filter(x=>x.parent_id===id),excluded=descendants(id);let pred=S.edges.filter(e=>e.successor===id),succ=S.edges.filter(e=>e.predecessor===id);let promote=Boolean(n.parent_id);let destinations=S.nodes.filter(x=>!excluded.has(x.id));
 let body=`<div class="stack delete-form"><p style="margin:0">Move <strong>${esc(n.title)}</strong> to App Trash?</p><div class="alert">${kids.length} direct children · ${pred.length} predecessors · ${succ.length} successors · ${relativeIds(id).length} relatives</div>${kids.length?`<div class="field"><label>Children after deletion</label><label><input type="radio" name="childmode" value="cascade" checked> Delete child subtree too</label>${promote?'<label><input type="radio" name="childmode" value="promote"> Create vertical chain (promote children)</label>':""}${destinations.length?`<label><input type="radio" name="childmode" value="reparent"> Reassign children to another parent</label><select id="dest">${destinations.map(x=>option(x.id,path(x),"")).join("")}</select>`:""}</div>`:'<p class="hint">Remove connections only: this node has no children, so its dependency links will be disconnected.</p>'}<div class="field"><label>Dependency connections</label><label><input type="radio" name="bridge" value="remove" checked> Remove connections only</label><label><input type="radio" name="bridge" value="bridge"> Create horizontal chain (connect predecessors to successors)</label></div><p class="hint">All deleted records remain recoverable until Trash is emptied. Invalid chains will be rejected.</p></div>`;
 dialog("Delete "+K[n.kind],body,[{label:"MMap",action:()=>mmap(id)},{label:"Cancel",action:(_,c)=>c()},{label:"Delete actions",class:"danger",action:(l,c)=>{let info={children:$('input[name=childmode]:checked',l)?.value||"none",destination:Number($("#dest",l)?.value)||null,bridge:$('input[name=bridge]:checked',l).value==="bridge"};confirmDialog("Confirm deletion","Are you sure? The selected record(s) will be moved to App Trash.",async()=>{let r=await api("nodes/"+id+"/delete","POST",info);c();await reload();toast(r.count+" record(s) moved to Trash.")},"Move to Trash")}}])
}
async function trashDialog(){
 let t=await api("trash");let d=dialog("App Trash",`<div class="stack"><p class="hint">Restore records individually. Restore parents first, or select a new valid parent. Previous dependencies are reconnected when possible; chain links and relocated children are not automatically undone.</p><div class="tablewrap"><table class="data-table"><thead><tr><th>Name</th><th>Type</th><th>Deleted</th><th></th></tr></thead><tbody>${[...t.nodes,...t.week.map(w=>({...w,kind:"week"}))].map(n=>`<tr><td>${esc(n.title)}</td><td>${esc(K[n.kind]||"Week item")}</td><td>${esc(displayDate(n.deleted_at.slice(0,10)))}</td><td><button class="small" data-restore="${n.id}" data-kind="${n.kind}">Restore</button></td></tr>`).join("")||'<tr><td colspan="4">Trash is empty.</td></tr>'}</tbody></table></div></div>`,[{label:"Close",action:(_,c)=>c()},{label:"Empty trash",class:"danger",action:()=>confirmDialog("Empty Trash","Permanently delete every item in Trash? This cannot be undone and clears the Undo history.",()=>confirmDialog("Final confirmation","Empty the entire App Trash permanently?",async()=>{await api("trash/empty","POST",{});d.close();await reload();toast("Trash emptied.")},"Empty Trash"),"Continue")}],"wide");
 $$("[data-restore]",d.layer).forEach(b=>b.onclick=safe(async()=>{let id=Number(b.dataset.restore),kind=b.dataset.kind;let finish=async(p)=>{let r=await api(kind==="week"?"week/"+id+"/restore":"trash/"+id+"/restore","POST",p==null?{}:{parent_id:p});d.close();await reload();toast("Restored."+(r.skipped?" "+r.skipped+" saved dependency link(s) unavailable or invalid.":""));await trashDialog()};if(kind==="week"||kind==="master")return finish();let n=t.nodes.find(x=>x.id===id);dialog("Restore "+K[kind],`<div class="field"><label>Parent</label><select id="restoreParent">${parentOptions(kind,id,n.parent_id)}</select></div>`,[{label:"Cancel",action:(_,c)=>c()},{label:"Restore",class:"primary",action:async(l,c)=>{let p=Number($("#restoreParent",l).value);if(!p)throw Error("Choose a live parent.");await finish(p);c()}}])}))
}
function mmap(id){
 let n=node(id);if(!n)return;
 let preds=S.edges.filter(e=>e.successor===id).map(e=>node(e.predecessor)).filter(Boolean);
 let succs=S.edges.filter(e=>e.predecessor===id).map(e=>node(e.successor)).filter(Boolean);
 let rels=relativeIds(id).map(node).filter(Boolean),kids=S.nodes.filter(x=>x.parent_id===id),parent=node(n.parent_id);
 let sideCount=Math.max(preds.length,succs.length,1),sideY=114,step=61;
 let cy=sideY+(sideCount-1)*step/2+23;
 let lowerY=Math.max(cy+125,sideY+sideCount*step+50);
 let height=Math.max(425,lowerY+Math.max(rels.length,kids.length,1)*64+30);
 let svg=`<svg viewBox="0 0 1100 ${height}" xmlns="http://www.w3.org/2000/svg"><defs><marker id="arrow-${id}" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto"><path d="M0 0L7 3L0 6Z" fill="#698593"/></marker></defs>`;
 let lines="",boxes="",labels="";
 function box(x,y,w,h,m,center=false){
  let name=m.title.length>26?m.title.slice(0,25)+"…":m.title;
  boxes+=`<g data-mapnode="${m.id}" role="button" tabindex="0" style="cursor:pointer"><title>${esc(path(m))}</title><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${center?9:22}" fill="${center?"#183347":"#ffffff"}" stroke="${center?"#183347":"#adbec7"}"/><text x="${x+w/2}" y="${y+16}" text-anchor="middle" font-size="10" fill="${center?"#a9d8da":"#62808e"}">${K[m.kind]}</text><text x="${x+w/2}" y="${y+33}" text-anchor="middle" fill="${center?"white":"#203a48"}" font-size="12" font-weight="600">${esc(name)}</text></g>`
 }
 function line(d,kind,a,b){
  let dashed=kind==="relative",label=dashed?"Relative link":kind==="parent"?"Parent / child link":"Predecessor / successor link";
  lines+=`<path d="${d}" class="map-edge${dashed?" map-relative":""}" ${dashed?'stroke-dasharray="7 5"':'marker-end="url(#arrow-'+id+')"'} /><path d="${d}" class="map-edge-hit" data-link="${kind}" data-a="${a}" data-b="${b}"><title>${label} — click for options</title></path>`
 }
 function heading(x,y,text){labels+=`<text x="${x}" y="${y}" text-anchor="middle" font-size="12" fill="#526b79" font-weight="700">${text}</text>`}
 box(435,cy-23,230,46,n,true);
 if(parent){heading(550,15,"PARENT");box(445,24,210,44,parent);line(`M550 68 L550 ${cy-23}`,"parent",parent.id,id)}
 if(n.kind==="project"){
  heading(117,sideY-16,"PREDECESSORS");heading(983,sideY-16,"SUCCESSORS");
  heading(218,lowerY-17,"RELATIVES");
 }
 heading(882,lowerY-17,"CHILD PROJECTS");
 preds.forEach((p,j)=>{let y=sideY+j*step;box(18,y,198,44,p);line(`M216 ${y+22} C320 ${y+22} 340 ${cy} 435 ${cy}`,"dependency",p.id,id)});
 succs.forEach((p,j)=>{let y=sideY+j*step;box(884,y,198,44,p);line(`M665 ${cy} C760 ${cy} 780 ${y+22} 884 ${y+22}`,"dependency",id,p.id)});
 // Distinct lower quadrants for the sketch's relative and child relations.
 // Each direct pair gets exactly one line; no connections between neighbours are inferred.
 function lower(items,relative){
  // Separate, vertically stacked groups keep all incoming edges outside the
  // other cards. No relative line can look like a connection between neighbours.
  items.forEach((m,j)=>{
   let x=relative?99:763,y=lowerY+j*64,w=238,end=relative?x+w:x;
   let start=(relative?465:635)+(relative?1:-1)*Math.min(j,10)*3;
   box(x,y,w,44,m);
   let turn=relative?395:705;
   line(`M${start} ${cy+23} C${start} ${y+22} ${turn} ${y+22} ${end} ${y+22}`,relative?"relative":"parent",id,m.id)
  })
 }
 lower(rels,true);lower(kids,false);
 svg+=`${labels}${lines}${boxes}</svg>`;
 let d=dialog("MMap — "+n.title,`<div class="stack"><div class="map-legend"><span><i></i> Parent / child / dependency</span><span><i class="dashed"></i> Relative (direct link)</span></div><p class="hint">Click or right-click a connecting line to delete a relation or change its parent. Click a project to open its own MMap.</p><div class="relation-map">${svg}</div></div>`,[{label:"Close",action:(_,c)=>c()}],"xwide");
 $$( "[data-mapnode]",d.layer).forEach(g=>{
  let open=()=>{d.close();mmap(Number(g.dataset.mapnode))};
  g.onclick=open;g.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();open()}}
 });
 $$( "[data-link]",d.layer).forEach(e=>{
  let handler=ev=>{
   ev.preventDefault();ev.stopPropagation();
   let a=Number(e.dataset.a),b=Number(e.dataset.b),kind=e.dataset.link;
   contextMenu(ev,[{label:kind==="parent"?"Change parent…":"Delete relation",action:()=>{
    if(kind==="parent"){
     let child=node(b);
     pickParent(b,child.parent_id,async p=>{
      await api("nodes/"+b+"/move","POST",{parent_id:p.id});d.close();await reload();mmap(id)
     },"Reassign parent","Move");
    }else{
     let relative=kind==="relative";
     confirmDialog(relative?"Remove relative link":"Remove dependency",relative?"Remove this direct relative link from both projects?":"Remove this predecessor/successor relation?",async()=>{
      await api(relative?"relative/remove":"dependency/remove","POST",relative?{a,b}:{predecessor:a,successor:b});
      d.close();await reload();mmap(id)
     },relative?"Remove relative link":"Remove dependency")
    }
   }}])
  };
  e.oncontextmenu=handler;e.onclick=handler
 })
}
function contextMenu(e,items){let m=$("#context");m.innerHTML="";for(let x of items){let b=document.createElement("button");b.textContent=x.label;b.onclick=safe(()=>{m.hidden=true;return x.action()});m.append(b)}m.hidden=false;m.style.left=Math.min(e.clientX,innerWidth-m.offsetWidth-6)+"px";m.style.top=Math.min(e.clientY,innerHeight-m.offsetHeight-6)+"px"}
function nodeContext(e,id){e.preventDefault();e.stopPropagation();let n=node(id);contextMenu(e,[{label:"Edit",action:()=>editor(n.kind,id)},{label:"Delete",action:()=>deleteDialog(id)},{label:"MMap",action:()=>mmap(id)},{label:"New child project",action:()=>{selected=id;editor("project",null,id)}}].map(x=>({...x,action:()=>guardInline(x.action)})))}
function bindTree(){
 $$("[data-tree]").forEach(b=>b.onclick=()=>guardInline(()=>{if(b.dataset.tree==="collapse")S.nodes.forEach(n=>collapsed.add(n.id));else collapsed.clear();render()}));
 $$("[data-toggle]").forEach(b=>b.onclick=e=>{e.stopPropagation();let i=Number(b.dataset.toggle);guardInline(()=>{collapsed.has(i)?collapsed.delete(i):collapsed.add(i);render()})});
 $$(".tree-row").forEach(r=>{let i=Number(r.dataset.node);r.onclick=()=>{if(isMobile()&&view==="infos"){if(!inlineEditing())safe(()=>mobileEdit(i))();else select(i)}else select(i)};r.ondblclick=()=>{if(!(isMobile()&&view==="infos")&&!inlineEditing())editor(node(i).kind,i)};r.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();r.onclick()}if(e.key==="ContextMenu"||e.shiftKey&&e.key==="F10"){let box=r.getBoundingClientRect();nodeContext({preventDefault:()=>{},stopPropagation:()=>{},clientX:box.left+20,clientY:box.bottom},i)}};
 r.oncontextmenu=e=>nodeContext(e,i);r.ondragstart=e=>{if(isMobile()){e.preventDefault();return}if(inlineEditing()){e.preventDefault();toast("Save or cancel the current edits before dragging.",true);return}lastDrag=i;e.dataTransfer.setData("text/plain",String(i));e.dataTransfer.effectAllowed="move"};r.ondragend=()=>{lastDrag=null;$$(".drop-target").forEach(x=>x.classList.remove("drop-target"))};
 r.ondragover=e=>{let k=node(lastDrag);if(k&&i!==lastDrag&&!descendants(lastDrag).has(i)&&k.kind==="project"){e.preventDefault();e.dataTransfer.dropEffect="move";r.classList.add("drop-target")}};r.ondragleave=()=>r.classList.remove("drop-target");
 r.ondrop=safe(async e=>{e.preventDefault();r.classList.remove("drop-target");let a=lastDrag||Number(e.dataTransfer.getData("text/plain"));lastDrag=null;let moving=node(a),destination=node(i);if(!moving)return;if(moving.kind!=="project"||!destination||descendants(a).has(i))throw Error("Choose a master project or project outside the moved subtree.");await api("nodes/"+a+"/move","POST",{parent_id:i});selected=a;collapsed.delete(i);await reload();toast("Moved "+node(a).title+".")})
 })
}
// Planning uses official dates for targets/projects when supplied. Child-derived
// dates are reference information; they must never move a planned dependency.
function ganttDates(n){
 const range=(st,en)=>[st||en||"",en||st||""];
 const official=Boolean(n.initiate||n.deadline);
 const primary=official?range(n.initiate,n.deadline):range(n.effective_start||n.initiate||n.actual_start,n.effective_end||n.deadline||n.actual_end);
 const actual=range(n.actual_start,n.actual_end);
 const reference=official&&actual[0]&&(primary[0]!==actual[0]||primary[1]!==actual[1])?actual:null;
 return {primary,reference,basis:official?"Official":"Actual"}
}
function ganttBars(rows,a,b,width){
 const count=b-a+1,unit=width/count,bars=new Map();
 rows.forEach(({n},i)=>{
  let [st,en]=ganttDates(n).primary;
  if(!st||!en)return;
  let l=dateN(st),r=dateN(en);
  if(!Number.isFinite(l)||!Number.isFinite(r)||l>b||r<a||l>r)return;
  // Same inclusive-day geometry as the visible bar; no extra minimum width.
  let left=(Math.max(l,a)-a)*unit,right=(Math.min(r,b)-a+1)*unit;
  bars.set(n.id,{left,right,y:i*38+19.5})
 });
 return bars
}
function ganttRoute(p,q,width){
 let x1=p.right,x2=q.left,y1=p.y,y2=q.y,dir=y2>y1?1:-1,points;
 if(x2>x1){
  // A positive gap always uses a forward end-to-start elbow, even on Life scale.
  let mid=(x1+x2)/2;points=[[x1,y1],[mid,y1],[mid,y2],[x2,y2]];
 }else{
  // Adjacent/overlapping/backward dates need a dogleg in the space between rows.
  let out=Math.min(width,x1+10),entry=Math.max(0,x2-10),gap=y1+dir*19;
  points=[[x1,y1],[out,y1],[out,gap],[entry,gap],[entry,y2],[x2,y2]]
 }
 // At a clipped chart boundary an approach may have zero length. Keep the true
 // displayed endpoint and derive the arrow's direction from the last real segment.
 return points.filter((p,i)=>!i||p[0]!==points[i-1][0]||p[1]!==points[i-1][1])
}
function ganttArrowhead(points){
 let [ex,ey]=points.at(-1),[px,py]=points.at(-2),dx=ex-px,dy=ey-py,len=Math.hypot(dx,dy);
 if(!len)return "";
 dx/=len;dy/=len;
 // Never let the arrowhead extend back past a short final horizontal segment.
 let head=Math.min(7,len),half=Math.min(3.5,Math.max(1.25,head/2));
 return `M${ex} ${ey} L${ex-head*dx+half*dy} ${ey-head*dy-half*dx} L${ex-head*dx-half*dy} ${ey-head*dy+half*dx} Z`
}
function ganttDependencies(rows,a,b,width){
 let bars=ganttBars(rows,a,b,width),height=rows.length*38,paths=[];
 for(let e of S.edges){
  let p=bars.get(e.predecessor),q=bars.get(e.successor);if(!p||!q)continue;
  let points=ganttRoute(p,q,width);
  let d=points.map(([x,y],i)=>i===0?`M${x} ${y}`:points[i-1][1]===y?`H${x}`:`V${y}`).join(" ");
  paths.push(`<path data-dependency="${e.predecessor}-${e.successor}" d="${d}"/><path class="dependency-arrowhead" d="${ganttArrowhead(points)}" fill="#526f83" stroke="none"/>`)
 }
 if(!paths.length)return "";
 return `<svg class="gantt-dependencies" aria-hidden="true" style="grid-row:2 / span ${rows.length}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"><g fill="none" stroke="#526f83" stroke-width="1.35" stroke-linejoin="round" stroke-linecap="round">${paths.join("")}</g></svg>`
}
function ganttHTML(){
 let a=dateN(from),b=dateN(to),count=b-a+1;
 if(!Number.isFinite(count)||count<=0){from=today();to=from;a=dateN(from);b=a;count=1}
 let unit=scale==="life"?3:42,width=Math.max(innerWidth-(innerWidth<=650?180:300),650,count*unit);if(width>300000)width=300000;
 let pos=n=>(n-a)/count*100,span=(s,e)=>`left:${pos(s)}%;width:${(e-s+1)/count*100}%`;
 function chunks(key,label){let out=[],start=a,last=key(dateS(a));for(let d=a+1;d<=b+1;d++){let v=d<=b?key(dateS(d)):null;if(v!==last){out.push(`<div class="axis-label ${key===yearKey?"year":""}" style="${span(start,d-1)}">${esc(label(dateS(start)))}</div>`);start=d;last=v}}return out.join("")}
 function yearKey(s){return s.slice(0,4)}function monthKey(s){return s.slice(0,7)}
 const monthname=s=>new Date(s+"T12:00:00").toLocaleDateString(undefined,{month:"short"});
 let head=`<div class="axis-row">${chunks(yearKey,yearKey)}</div><div class="axis-row">${chunks(monthKey,s=>monthname(s)+" "+s.slice(0,4))}</div>${scale==="life"?"":`<div class="axis-row">${chunks(s=>s,s=>s.slice(8))}</div>`}`;
 function timeline(n,range,reference,basis){
  if(!range)return "";
  let [st,en]=range;if(!st||!en)return "";
  let l=dateN(st),r=dateN(en);if(!Number.isFinite(l)||!Number.isFinite(r)||r<a||l>b||l>r)return "";
  let s=Math.max(l,a),e=Math.min(r,b),label=`${basis} dates: ${displayDate(st)} – ${displayDate(en)}`;
  return reference?`<div class="actual-outline" data-actual-bar="${n.id}" style="${span(s,e)}" title="${esc(label)}"></div>`:`<div role="button" tabindex="0" data-bar="${n.id}" class="bar ${n.kind}" style="${span(s,e)}" title="${esc(n.title)} — ${esc(label)}"><span class="bar-label">${esc(n.title)}</span></div>`
 }
 let monthLines=scale==="life"?chunks(monthKey,()=> "").replaceAll('class="axis-label "','class="month-gridline"'):"";
 let todayN=dateN(today()),todayLine= todayN>=a&&todayN<=b?`<div class="todayline" style="left:${pos(todayN)}%"></div>`:"";
 let visibleRows=flattened(),rows=visibleRows.map(r=>{
  let dates=ganttDates(r.n);
  return `<div class="gantt-left gantt-row">${treeRow(r)}</div><div class="timeline-row gantt-row ${scale==="life"?"macro":""}" data-ganttrow="${r.n.id}">${monthLines}${timeline(r.n,dates.reference,true,"Child-derived actual")}${timeline(r.n,dates.primary,false,dates.basis)}${todayLine}</div>`
 }).join("");
 return `<div class="controls"><div class="view-title">Project timeline</div><div class="scale" aria-label="Planning levels">${["life","month"].map(s=>`<button data-scale="${s}" class="${s===scale?"active":""}">${s[0].toUpperCase()+s.slice(1)}</button>`).join("")}</div><div class="field"><label>From</label>${dateControl('id="gFrom"',from,"","From")}</div><div class="field"><label>To</label>${dateControl('id="gTo"',to,"","To")}</div><button id="rangeApply" class="primary">Apply</button><button data-action="pdf" title="Export selected timeline date range">PDF</button></div>
 <div class="controls" style="padding:7px 18px"><div class="legend"><span><i style="background:#3a5268"></i>Master project</span><span><i style="background:#3269ad"></i>Project (official if set)</span><span><i style="border:1px dashed #8298a4"></i>Child-derived actual dates</span><span><i style="width:2px;background:#d07865"></i>Today</span><span><i class="dependency-legend"></i>Dependency</span></div></div>
 <div class="gantt-scroll"><div class="gantt-grid" style="--timeline-width:${width}px;--unit:${width/count}px"><div class="gantt-left gantt-headers"><strong style="flex:1">My organizer</strong><button class="small" data-tree="expand">＋</button><button class="small" data-tree="collapse">−</button></div><div class="timeline-head gantt-headers ${scale==="life"?"macro-head":""}">${head}</div>${rows}${ganttDependencies(visibleRows,a,b,width)}</div>${rows?"":'<div class="empty"><h2>No visible nodes</h2><p>Add a master project and its projects to start building a timeline.</p><button class="primary" data-action="new-master">Create master project</button></div>'}</div>${scale==="month"?'<div class="timeline-nav"><button id="prevMonth" title="Previous month">‹</button><span id="monthAt" class="muted"></span><input type="range" id="monthScroll" min="0" max="0" value="0" aria-label="Scroll through months"><button id="nextMonth" title="Next month">›</button><button id="gToday">Today</button></div>':""}`
}
function bindGantt(){
 $$("[data-scale]").forEach(b=>b.onclick=()=>{scale=b.dataset.scale;if(scale==="life")lifeRange();else monthRange();render()});
 $("#rangeApply").onclick=safe(()=>{let f=parseDisplayDate($("#gFrom").value),t=parseDisplayDate($("#gTo").value);if(!f||!t||f>t)throw Error("Select a valid date range.");if(dateN(t)-dateN(f)>(scale==="life"?36525:730))throw Error(scale==="life"?"Maximum Life range is 100 years.":"Use Life for ranges over two years.");from=f;to=t;scrollToDate=f;render()});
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
function knownValues(key){return [...new Set([...S.config[key==="status"?"statuses":"chances"],...S.nodes.map(n=>n[key]).filter(Boolean)])]}
function searchFields(q,quick=false,withMobileFilters=false){
 return `<div class="field"><label>Search term</label><input name="term" value="${esc(q.term)}" placeholder="Name, path or notes…"></div>
 ${withMobileFilters?`<button type="button" class="mobile-filter-toggle" id="mobileFilters" aria-controls="searchExtra" aria-expanded="${mobileFiltersOpen}">${mobileFiltersOpen?"Hide":"Show"} filters${searchFilterCount(q)?" ("+searchFilterCount(q)+")":""} <span aria-hidden="true">${mobileFiltersOpen?"▴":"▾"}</span></button><div class="search-extra" id="searchExtra" data-expanded="${mobileFiltersOpen}">`:""}
 <div class="field"><label>Nodes show</label><select name="kind">${option("","All node types",q.kind)}${Object.keys(K).map(k=>option(k,K[k]+"s",q.kind)).join("")}</select></div>
 <div class="field"><label>Status</label><select name="status">${option("","All statuses",q.status)}${listedOptions(knownValues("status"),q.status)}</select></div>
 <div class="twocols"><div class="field"><label>Active</label><select name="active">${option("global","Global filter",q.active)}${option("active","Active only",q.active)}${option("inactive","Inactive only",q.active)}${option("all","All",q.active)}</select></div><div class="field"><label>Finished</label><select name="finished">${option("global","Global filter",q.finished)}${option("regular","Unfinished",q.finished)}${option("finished","Finished only",q.finished)}${option("all","Include finished",q.finished)}</select></div></div>
 <div class="date-filters"><div class="twocols"><div class="field"><label>From</label>${dateControl('name="from"',q.from,"","From")}</div><div class="field"><label>To</label>${dateControl('name="to"',q.to,"","To")}</div></div>${quick?'<div class="row date-shortcuts"><button type="button" id="searchWeek" title="Search this Monday through Sunday">Week</button><button type="button" id="searchMonth" title="Search this calendar month">Month</button></div>':""}</div>
 <div class="twocols"><div class="field"><label>Priority</label><select name="priority">${option("","All priorities",q.priority)}${[0,1,2,3].map(x=>option(x,x,q.priority)).join("")}</select></div><div class="field compact-field"><label>Chance</label><select name="chance">${option("","All chances",q.chance)}${option("__none__","None (blank)",q.chance)}${listedOptions(knownValues("chance"),q.chance==="__none__"?"":q.chance)}</select></div></div>${withMobileFilters?"</div>":""}`
}
function getSearchForm(form,mode=search.mode,range=null){
 let d={...defaultSearch(),...Object.fromEntries(new FormData(form)),mode};
 delete d.name;delete d.favorite;
 if(range){d.from=range.from;d.to=range.to}else{d.from=parseDisplayDate(d.from);d.to=parseDisplayDate(d.to)}
 if(d.from&&d.to&&d.from>d.to)throw Error("From cannot be after To.");
 if(d.kind!=="project"&&d.mode==="projects")d.mode="tree";
 return d
}
function showSearchParent(){return search.mode==="projects"||search.kind==="project"}
function calculateSearch(){
 let q=search,active=q.active==="global"?(S.config.show_inactive?"all":"active"):q.active,finished=q.finished==="global"?(S.config.show_finished?"all":"regular"):q.finished;
 let arr=S.nodes.filter(n=>{
  if(active==="active"&&!n.effective_active||active==="inactive"&&n.effective_active)return false;
  if(finished==="finished"&&!n.finished||finished==="regular"&&n.finished)return false;
  if(q.kind&&n.kind!==q.kind||q.mode==="projects"&&n.kind!=="project")return false;
  if(q.status&&n.status!==q.status||q.priority!==""&&n.priority!==Number(q.priority))return false;
  if(q.chance&&(n.kind!=="project"||n.chance!==(q.chance==="__none__"?"":q.chance)))return false;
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
  function visit(parent,depth){let list=children.get(parent)||[];list.sort((a,b)=>cmp(a,b,sort));for(let n of list){searchRows.push({n,depth,context:!wanted.has(n.id)});visit(n.id,depth+1)}}
  visit(0,0);results=searchRows.filter(r=>!r.context).map(r=>r.n)
 }else{
  results=arr.sort((a,b)=>cmp(a,b,sort));searchRows=results.map(n=>({n,depth:0,context:false}))
 }
 return results
}
function searchFilterCount(q){return ["kind","status","priority","chance","from","to"].filter(k=>q[k]!==""&&q[k]!=null).length+Number(q.active!=="global")+Number(q.finished!=="global")}
function mobileSearchCards(){
 return `<div class="mobile-results" aria-label="Matching records">${results.map(n=>`<button class="mobile-result ${n.finished?"finished-record":""}" data-mobile-edit="${n.id}" aria-label="Edit ${K[n.kind]}: ${esc(n.title)}">
  <span class="mobile-result-head"><span class="kind-label type-${n.kind}">${icons[n.kind]} ${K[n.kind]}</span><span class="priority p${n.priority}">P${n.priority}</span></span>
  <span class="mobile-result-title">${esc(n.title)}${n.finished?' <span class="finish-mark">✓</span>':""}</span>
  ${n.parent_id?`<span class="mobile-result-path">${esc(parentPath(n))}</span>`:""}
  <span class="mobile-result-meta"><span class="status-pill">${esc(n.status)}</span>${!n.effective_active?'<span class="muted">Inactive</span>':""}${n.finished?'<span class="muted">Finished</span>':""}<span class="mobile-edit-label">Edit ›</span></span>
  ${n.effective_start||n.effective_end?`<span class="mobile-result-dates">${displayDate(n.effective_start)} – ${displayDate(n.effective_end)}</span>`:""}
 </button>`).join("")||(S.nodes.length?'<p class="mobile-empty">No records match your search.</p>':'<div class="mobile-empty">Create a master project to begin organizing your projects.<p><button class="primary" data-action="new-master">Create master project</button></p></div>')}</div>`
}
function searchHTML(){
 let withParent=showSearchParent();if(!withParent&&headerSort?.key==="parent")headerSort=null;calculateSearch();
 return `<div class="search-layout"><form id="searchForm" class="search-side"><div class="search-heading"><h2>Global search</h2><button type="button" class="mobile-refresh" data-action="refresh" aria-label="Refresh data" title="Refresh data">↻</button></div>
 <div class="field"><label>Favorite searches</label><select name="favorite" id="favoriteSelect">${option("","Select a favorite…",favoriteId||"")}${S.favorites.map(f=>option(f.id,f.name,favoriteId)).join("")}</select></div>
 ${searchFields(search,true,true)}
 <div class="row"><button type="button" id="resetSearch">Reset</button><button type="submit" class="primary push">Search</button></div><p class="hint desktop-only">Date filters match overlapping effective timelines. Context ancestors in waterfall results are not included in matches or mass changes.</p></form>
 <section class="search-results"><div class="results-header"><div><h2>Search results</h2><span class="muted">${results.length} matching record${results.length===1?"":"s"}</span></div><div class="row search-actions"><button type="button" id="projectsOnly" class="projects-toggle" aria-pressed="${search.mode==="projects"}" title="Toggle projects-only results">Projects only</button><button data-action="mass" ${results.length?"":"disabled"}>Mass changes</button><button data-action="pdf">PDF Export</button><button data-action="favorite-save">Save favorite</button></div></div>
 ${mobileSearchCards()}<div class="tablewrap desktop-search-table"><table class="data-table search-table"><thead><tr>${[["name","Name"],...(withParent?[["parent","Parent"]]:[]),["priority","Priority"],["status","Status"]].map(([k,label])=>`<th><button data-sortheader="${k}">${label} ${headerSort?.key===k?(headerSort.asc?"↑":"↓"):"↕"}</button></th>`).join("")}<th>Open</th></tr></thead><tbody>${searchRows.map(({n,depth,context})=>`<tr data-result="${n.id}" class="${context?"context-row":""} ${n.finished?"finished-node":""}"><td><div class="search-node" style="padding-left:${Math.min(depth,20)*16}px">${depth?'<span class="tree-branch" aria-hidden="true"></span>':""}<span class="type-icon type-${n.kind}">${icons[n.kind]}</span><span>${esc(n.title)}${n.finished?' <span class="finish-mark" title="Finished">✓</span>':""}</span>${context?'<small class="context-label">Context</small>':""}</div></td>${withParent?`<td>${esc(parentPath(n))}</td>`:""}<td><span class="priority p${n.priority}">P${n.priority}</span></td><td><span class="status-pill">${esc(n.status)}</span></td><td><button class="small" data-open="${n.id}">Open</button></td></tr>`).join("")||`<tr><td colspan="${withParent?5:4}" style="padding:30px;text-align:center;color:var(--muted)">No records match your search.</td></tr>`}</tbody></table></div></section></div>`
}
function bindSearch(){
 let f=$("#searchForm");
 let toggle=$("#mobileFilters");
 toggle.onclick=()=>{mobileFiltersOpen=!mobileFiltersOpen;$("#searchExtra").dataset.expanded=String(mobileFiltersOpen);toggle.setAttribute("aria-expanded",String(mobileFiltersOpen));toggle.innerHTML=(mobileFiltersOpen?"Hide":"Show")+" filters"+(searchFilterCount(search)?" ("+searchFilterCount(search)+")":"")+' <span aria-hidden="true">'+(mobileFiltersOpen?"▴":"▾")+'</span>'};
 $$("[data-mobile-edit]").forEach(b=>b.onclick=safe(()=>mobileEdit(Number(b.dataset.mobileEdit))));
 f.onsubmit=safe(e=>{e.preventDefault();search=getSearchForm(f);favoriteId=null;if(isMobile())mobileFiltersOpen=false;render();if(isMobile())$("#main").scrollTop=0});
 for(let [id,period] of [["#searchWeek","week"],["#searchMonth","month"]]){
  $(id).onclick=safe(()=>{search=getSearchForm(f,search.mode,currentDateRange(period));favoriteId=null;if(isMobile())mobileFiltersOpen=false;render();if(isMobile())$("#main").scrollTop=0;else $(id).focus()})
 }
 $("#resetSearch").onclick=()=>{search=defaultSearch();headerSort=null;favoriteId=null;mobileFiltersOpen=false;render()};
 $("#favoriteSelect").onchange=()=>{let id=Number($("#favoriteSelect").value),fav=S.favorites.find(x=>x.id===id);favoriteId=fav?.id||null;if(fav){search={...defaultSearch(),...fav.criteria};headerSort=null;if(isMobile())mobileFiltersOpen=false;render();if(isMobile())$("#main").scrollTop=0;if(typeof fetch==="function")refreshFavorite()}};
 $("#projectsOnly").onclick=safe(()=>{let mode=search.mode==="projects"?"tree":"projects";search=getSearchForm(f,mode);search.mode=mode;search.kind=mode==="projects"?"project":"";favoriteId=null;render();$("#projectsOnly").focus()});
 $$("[data-sortheader]").forEach(b=>b.onclick=()=>{let key=b.dataset.sortheader;headerSort={key,asc:headerSort?.key===key?!headerSort.asc:true,local:true};render()});
 $$("[data-open]").forEach(b=>b.onclick=safe(async()=>{let id=Number(b.dataset.open),n=node(id),changes={};if(n.finished&&!S.config.show_finished)changes.show_finished=true;if(!n.effective_active&&!S.config.show_inactive)changes.show_inactive=true;if(Object.keys(changes).length){await api("settings","PUT",changes);await reload(false)}selected=id;let p=node(id);while(p){collapsed.delete(p.id);p=node(p.parent_id)}switchView("infos")}));
 $$("[data-result]").forEach(r=>r.oncontextmenu=e=>nodeContext(e,Number(r.dataset.result)))
}
function favoriteCriteria(q){
 return {...q, active:q.active==="global"?(S.config.show_inactive?"all":"active"):q.active,finished:q.finished==="global"?(S.config.show_finished?"all":"regular"):q.finished}
}
function favoriteEditor(id=null,reopen=false){
 let fav=id?S.favorites.find(x=>x.id===id):null,q=fav?{...defaultSearch(),...fav.criteria}:favoriteCriteria(search);
 let d=dialog(id?"Edit favorite search":"Save favorite search",`<form class="stack" id="favoriteForm"><div class="field"><label>Favorite name</label><input name="name" maxlength="100" required value="${esc(fav?.name||"")}" placeholder="e.g. Priority 0 projects"></div><div class="field"><label>View mode</label><select name="mode">${option("tree","Tree waterfall / node-specific",q.mode)}${option("projects","Projects only",q.mode)}</select></div>${searchFields(q)}</form>`,[{label:"Cancel",action:(_,c)=>{c();if(reopen)favoritesManager()}},{label:"Save favorite",class:"primary",action:async(l,c)=>{
  let f=$("form",l);if(!f.reportValidity())return;let mode=f.elements.mode.value,criteria=getSearchForm(f,mode);criteria.mode=mode;if(mode==="projects")criteria.kind="project";
  let r=await api(id?"favorites/"+id:"favorites",id?"PUT":"POST",{name:f.elements.name.value,criteria:favoriteCriteria(criteria)});
  c();if(view==="search"&&!reopen){search={...defaultSearch(),...favoriteCriteria(criteria)};favoriteId=r.id}await reload();toast("Favorite saved.");if(reopen)favoritesManager()
 }}]);
 $("input[name=name]",d.layer).focus()
}
function favoritesManager(){
 let d=dialog("Search favorites manage",`<div class="stack"><div class="tablewrap"><table class="data-table"><thead><tr><th>Favorite</th><th>Criteria</th><th>Actions</th></tr></thead><tbody>${S.favorites.map(f=>{let q=f.criteria;return `<tr><td>${esc(f.name)}</td><td>${esc([q.kind?K[q.kind]+"s":"All nodes",q.term?'“'+q.term+'”':"",q.priority!==""?"Priority "+q.priority:"",q.status,q.chance==="__none__"?"No chance":q.chance,q.finished==="finished"?"Finished only":"",q.from||q.to?[displayDate(q.from),displayDate(q.to)].join(" → "):""].filter(Boolean).join(" · "))}</td><td><div class="row"><button class="small" data-edit-fav="${f.id}">Edit</button><button class="small danger" data-del-fav="${f.id}">Delete</button></div></td></tr>`}).join("")||'<tr><td colspan="3">No saved favorites.</td></tr>'}</tbody></table></div></div>`,[{label:"Close",action:(_,c)=>c()},{label:"New favorite",class:"primary",action:(_,c)=>{c();favoriteEditor(null,true)}}],"wide");
 $$("[data-edit-fav]",d.layer).forEach(b=>b.onclick=()=>{d.close();favoriteEditor(Number(b.dataset.editFav),true)});
 $$("[data-del-fav]",d.layer).forEach(b=>b.onclick=()=>{let id=Number(b.dataset.delFav);confirmDialog("Delete favorite","Delete this saved search? No organizer records will be changed.",async()=>{await api("favorites/"+id,"DELETE",{});d.close();await reload();favoritesManager();toast("Favorite deleted.")},"Delete")})
}
function massDialog(){
 if(!results.length)return;
 let blank=option("","No change",""),hasProjects=results.some(n=>n.kind!=="master");
 let d=dialog("Mass changes",`<div class="stack"><p class="hint">Only checked matching records will be changed. Chance, Active and Finished apply only to projects. To finish a project, include any unfinished children in the same change or finish them first.</p>
 <div class="row"><button class="small" id="massAll">Select all</button><button class="small" id="massNone">Select none</button><span id="massCount" class="muted"></span></div>
 <div class="checklist mass-list">${results.map(n=>`<label><input data-mass-id="${n.id}" type="checkbox" checked><span><span class="type-icon type-${n.kind}">${icons[n.kind]}</span> ${esc(n.title)}<small>${esc(parentPath(n))}</small></span></label>`).join("")}</div>
 <div class="twocols"><div class="field"><label>Status</label><select data-change="status">${blank}${S.config.statuses.map(x=>option(x,x,"")).join("")}</select></div><div class="field"><label>Priority</label><select data-change="priority">${blank}${[0,1,2,3].map(x=>option(x,x,"")).join("")}</select></div>
 <div class="field"><label>Chance</label><select data-change="chance">${blank}${option("__none__","None (clear)","")}${S.config.chances.map(x=>option(x,x,"")).join("")}</select></div><div class="field"><label>Active</label><select data-change="active" ${hasProjects?"":"disabled"}>${blank}${option("yes","Active","")}${option("no","Inactive","")}</select></div>
 <div class="field"><label>Finished</label><select data-change="finished" ${hasProjects?"":"disabled"}>${blank}${option("yes","Finished","")}${option("no","Reopen","")}</select></div></div>
 <div class="twocols">${[["initiate","Initiate"],["deadline","Deadline"]].map(([key,title])=>`<div class="field"><label><input type="checkbox" data-datecheck="${key}"> Change ${title.toLowerCase()}</label>${dateControl('data-datevalue="'+key+'"',"","disabled",title)}<small class="muted">Leave blank to clear.</small></div>`).join("")}</div></div>`,[{label:"Cancel",action:(_,c)=>c()},{label:"Apply changes",class:"primary",action:(l,c)=>{
  let ids=$$("[data-mass-id]:checked",l).map(x=>Number(x.dataset.massId)),changes={};
  if(!ids.length)throw Error("Select at least one result.");
  for(let el of $$("[data-change]",l)){let k=el.dataset.change,v=el.value;if(v!=="")changes[k]=k==="active"||k==="finished"?v==="yes":k==="chance"&&v==="__none__"?"":v}
  for(let el of $$("[data-datecheck]:checked",l)){let k=el.dataset.datecheck;changes[k]=parseDisplayDate($('[data-datevalue="'+k+'"]',l).value)}
  if(!Object.keys(changes).length)throw Error("Choose at least one change.");
  confirmDialog("Confirm mass changes",`Apply ${Object.keys(changes).length} field change(s) to ${ids.length} selected record(s)? This is one Undo step.`,async()=>{let r=await api("nodes/mass","POST",{ids,changes});c();await reload();toast(r.changed+" record(s) updated."+(r.skipped?" "+r.skipped+" had inapplicable fields.":""))},"Apply")
 }}],"wide");
 let count=()=>$("#massCount",d.layer).textContent=$$("[data-mass-id]:checked",d.layer).length+" selected";count();
 $("#massAll",d.layer).onclick=()=>{$$("[data-mass-id]",d.layer).forEach(b=>b.checked=true);count()};
 $("#massNone",d.layer).onclick=()=>{$$("[data-mass-id]",d.layer).forEach(b=>b.checked=false);count()};
 $$("[data-mass-id]",d.layer).forEach(b=>b.onchange=count);
 $$("[data-datecheck]",d.layer).forEach(b=>b.onchange=()=>{let el=$('[data-datevalue="'+b.dataset.datecheck+'"]',d.layer);$$("input,button",el.closest(".date-control")).forEach(x=>x.disabled=!b.checked)})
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
 let d=dialog(id?"Edit week item":"New week item",`<form class="stack" id="weekform"><div class="field compact-field title-field"><label>Title</label><input name="title" value="${esc(w.title)}" required maxlength="300"></div><div class="field"><label>Day</label><select name="weekday">${days.map((v,i)=>option(i,v,w.weekday)).join("")}</select></div><div class="twocols"><div class="field"><label>Start (HH:MM)</label><input name="start" value="${esc(w.start)}" required placeholder="09:00" pattern="[0-2][0-9]:[0-5][0-9]"></div><div class="field"><label>End (HH:MM, 24:00 allowed)</label><input name="end" value="${esc(w.end)}" required placeholder="10:00" pattern="[0-2][0-9]:[0-5][0-9]"></div></div>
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
function sortDialog(){let levels=[...S.config.sort];while(levels.length<3)levels.push({key:"",asc:true});dialog("Global sorting",`<div class="stack"><p class="hint">Applied to the hierarchy, Gantt, Eagle view and Search. Parent: Master project priority, then Master name. Childs’ load: counts of priority-0 descendants first, then priority-1 descendants; Ascending puts the heaviest load first. Column header sorting temporarily overrides search ordering.</p>${levels.map((s,i)=>`<div class="twocols"><div class="field"><label>Level ${i+1}</label><select name="key">${i?option("","None",s.key):""}${Object.entries(fields).map(([k,v])=>option(k,v,s.key)).join("")}</select></div><div class="field"><label>Direction</label><select name="direction">${option("asc","Ascending",s.asc?"asc":"desc")}${option("desc","Descending",s.asc?"asc":"desc")}</select></div></div>`).join("")}</div>`,[{label:"Cancel",action:(_,c)=>c()},{label:"Apply",class:"primary",action:async(l,c)=>{let ds=$$('select[name="direction"]',l);let sort=$$('select[name="key"]',l).map((x,i)=>({key:x.value,asc:ds[i].value==="asc"})).filter(s=>s.key);await api("settings","PUT",{sort});headerSort=null;c();await reload();toast("Sorting updated.")}}])}
function optionsDialog(){let c=S.config;dialog("Options",`<div class="stack"><div class="field"><label>SQLite database file (server-side path)</label><input id="dbpath" value="${esc(c.database)}" placeholder="/path/to/panagenda.sqlite3"><p class="hint">Enter the local path on the machine running PanAgenda. An existing PanAgenda database will open; a missing file will be created in an existing directory. This does not move data.</p></div><div class="twocols"><div class="field"><label>Status list (one per line)</label><textarea id="statuses" rows="6">${esc(c.statuses.join("\n"))}</textarea></div><div class="field"><label>Chances list (one per line)</label><textarea id="chances" rows="6">${esc(c.chances.join("\n"))}</textarea></div></div><p class="hint">Parent and dependency lists are generated live from the database. Priority is always 0–3. Existing records retain their former status/chance values if you remove them from these lists.</p><div class="field"><label>Keyboard shortcuts</label><div class="twocols">${Object.entries(c.shortcuts).map(([k,v])=>`<div class="field"><label>${esc({master:"New master project",project:"New project",search:"Search view",gantt:"Gantt view",eagle:"Eagle view",week:"Week view"}[k])}</label><input data-shortcut="${k}" value="${esc(v)}" placeholder="Alt+Shift+T"></div>`).join("")}</div><p class="hint">Use Ctrl, Alt, Shift and a letter, separated by +. Clear a shortcut to disable it.</p></div></div>`,[{label:"Cancel",action:(_,c)=>c()},{label:"Save settings",class:"primary",action:async(l,close)=>{let database=$("#dbpath",l).value.trim();if(database!==c.database&&!confirm("Switch database? The existing database will not be copied or moved."))return;let shortcuts=Object.fromEntries($$("[data-shortcut]",l).map(x=>[x.dataset.shortcut,x.value.trim()]));await api("settings","PUT",{database,statuses:$("#statuses",l).value.split("\n").map(x=>x.trim()).filter(Boolean),chances:$("#chances",l).value.split("\n").map(x=>x.trim()).filter(Boolean),shortcuts});if(database!==c.database){selected=null;collapsed.clear()}close();await reload();toast("Settings saved.")}}],"wide")}
async function exportPdf(){if(view==="eagle"){toast("Eagle View has a vector SVG export in its toolbar.");return}if(view==="calprint")return exportCalPrint();let ids=view==="search"?results.map(n=>n.id):view==="infos"?(selected&&visibleNodes().some(n=>n.id===selected)?[selected]:flattened().map(r=>r.n.id)):flattened().map(r=>r.n.id);let r=await fetch("/api/pdf",{method:"POST",headers:{"Content-Type":"application/json","X-PanAgenda":"1"},body:JSON.stringify({view,ids,from,to,search_mode:search.mode,search_kind:search.kind})});if(!r.ok){let d=await r.json().catch(()=>({}));throw Error(d.error||"PDF export failed.")}let url=URL.createObjectURL(await r.blob()),a=document.createElement("a");a.href=url;a.download="PanAgenda_"+view+".pdf";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);toast("PDF exported.")}
async function mobileEdit(id){
 if(mobileOpening||$(".overlay"))return;
 mobileOpening=true;try{
  await reload(false);
  let n=node(id);if(!n){render();toast("This record is no longer available.",true);return}
  selected=id;$("#toast").className="";editor(n.kind,id);
 }finally{mobileOpening=false}
}
async function mobileNew(kind){
 if(mobileOpening||$(".overlay"))return;
 mobileOpening=true;try{
  await reload(false);
  $("#toast").className="";editor(kind,null,null);
 }finally{mobileOpening=false}
}
async function refreshData(){
 // Preserve valid unsent search fields rather than silently dropping a typed query.
 if(view==="search"){
  let next=getSearchForm($("#searchForm"));if(JSON.stringify(next)!==JSON.stringify(search)){favoriteId=null;search=next}
 }
 await reload();toast("Data refreshed.");
}
/* Eagle view: an independent view of the same live hierarchy and dependencies. */
let eagleLevel="all",eaglePriority="all",eagleZoom=null,eagleScroll={x:0,y:0};
const EAGLE_W=236,EAGLE_H=78,EAGLE_X=324,EAGLE_Y=104;
function eagleItems(entries,level=eagleLevel,priority=eaglePriority){
 // The depth is an inclusive ceiling, not an exact level or a priority.
 let bounded=entries.filter(r=>level==="all"||r.depth<=Number(level));
 if(priority==="all")return bounded.map(r=>({...r,context:false}));
 let byId=new Map(bounded.map(r=>[r.n.id,r])),matches=new Set(),included=new Set();
 for(let {n} of bounded){
  if(Number(n.priority)!==Number(priority))continue;
  matches.add(n.id);
  let current=byId.get(n.id);
  while(current&&!included.has(current.n.id)){included.add(current.n.id);current=byId.get(current.n.parent_id)}
 }
 return bounded.filter(r=>included.has(r.n.id)).map(r=>({...r,context:!matches.has(r.n.id)}));
}
function eagleLayout(entries=flattened(true),level=eagleLevel,priority=eaglePriority){
 let items=eagleItems(entries,level,priority),positions=new Map(),width=340,height=130;
 if(!items.length)return {items,positions,width,height};
 let children=new Map();for(let {n} of items){if(!children.has(n.parent_id))children.set(n.parent_id,[]);children.get(n.parent_id).push(n.id)}
 let leafY=42;
 for(let {n,depth} of items){if(!children.has(n.id)){positions.set(n.id,{x:32+depth*EAGLE_X,y:leafY});leafY+=EAGLE_Y}}
 // Preserve the full hierarchy and center parents on their visible children.
 for(let {n,depth} of [...items].reverse()){
  let kids=children.get(n.id)||[];
  if(kids.length){let ys=kids.map(id=>positions.get(id).y);positions.set(n.id,{x:32+depth*EAGLE_X,y:(ys[0]+ys.at(-1))/2})}
 }
 for(let p of positions.values()){width=Math.max(width,p.x+EAGLE_W+60);height=Math.max(height,p.y+EAGLE_H+35)}
 return {items,positions,width,height};
}
function eaglePath(p,q,relation,index=0,height=0){
 let offset=relation==="dependency"?12:0,ax=p.x+EAGLE_W,ay=p.y+EAGLE_H/2+offset,bx=q.x,by=q.y+EAGLE_H/2+offset;
 // Route dependencies spanning intermediate columns via a clear top/bottom gutter.
 if(relation==="dependency"&&Math.abs(q.x-p.x)>EAGLE_X){
  let forward=q.x>p.x,side=forward?1:-1;
  if(!forward){ax=p.x;bx=q.x+EAGLE_W}
  let gap=14+(index%4)*6,ex=ax+side*gap,tx=bx-side*gap;
  let lane=(ay+by<height)?12+(index%4)*6:height-12-(index%4)*5;
  return `M${ax} ${ay} L${ex} ${ay} L${ex} ${lane} L${tx} ${lane} L${tx} ${by} L${bx} ${by}`;
 }
 if(relation==="parent"||q.x>p.x){let mid=(ax+bx)/2;return `M${ax} ${ay} C${mid} ${ay} ${mid} ${by} ${bx} ${by}`}
 if(q.x<p.x){ax=p.x;bx=q.x+EAGLE_W;let mid=(ax+bx)/2;return `M${ax} ${ay} C${mid} ${ay} ${mid} ${by} ${bx} ${by}`}
 bx=q.x+EAGLE_W;
 let lane=ax+26+(index%4)*7;
 return `M${ax} ${ay} C${lane} ${ay} ${lane} ${ay} ${lane} ${ay+(by-ay)*.25} L${lane} ${by-(by-ay)*.25} C${lane} ${by} ${lane} ${by} ${bx} ${by}`
}
function eagleTitleLines(value){
 let chars=Array.from(value),first=chars.slice(0,27).join(""),second=chars.slice(27,54).join("");
 if(chars.length>54)second=Array.from(second).slice(0,26).join("")+"…";
 return [first,second]
}
function eagleSVG(layout){
 let {items,positions,width,height}=layout,lines=[],cards=[],depCount=0,parentCount=0;
 for(let {n} of items){let p=positions.get(n.parent_id),q=positions.get(n.id);if(p){parentCount++;lines.push(`<path data-eagle-parent="${n.parent_id}-${n.id}" d="${eaglePath(p,q,"parent")}" fill="none" stroke="#a8bdca" stroke-width="1.8"/>`)}}
 S.edges.forEach((e,i)=>{let p=positions.get(e.predecessor),q=positions.get(e.successor);if(p&&q){depCount++;lines.push(`<path data-eagle-dependency="${e.predecessor}-${e.successor}" d="${eaglePath(p,q,"dependency",i,height)}" fill="none" stroke="#7c5196" stroke-width="2.1" stroke-dasharray="6 4" stroke-linejoin="round" marker-end="url(#eagle-arrow)"><title>${esc(node(e.predecessor)?.title)} → ${esc(node(e.successor)?.title)}</title></path>`)}});
 for(let {n,depth,context:ancestor} of items){
  let p=positions.get(n.id),master=n.kind==="master",fill=master?"#183347":"#ffffff",ink=master?"#ffffff":"#203a48",muted=master?"#c6dce5":"#526b79",stroke=master?"#183347":"#9db5ce",title=eagleTitleLines(n.title),meta=`P${n.priority} · ${n.status}${n.finished?" · Finished":!n.effective_active?" · Inactive":""}`;
  let context=(master?"Master project":"Level "+depth)+(ancestor?" · Ancestor":"");
  cards.push(`<g role="button" tabindex="0" data-eagle-node="${n.id}" data-level="${depth}" data-eagle-context="${Boolean(ancestor)}" aria-label="Edit ${esc(K[n.kind]+" "+n.title)}" transform="translate(${p.x} ${p.y})" opacity="${n.effective_active?1:.70}">
    <title>${esc(path(n))} — ${esc(meta)}</title><rect class="eagle-card-border" width="${EAGLE_W}" height="${EAGLE_H}" rx="9" fill="${fill}" stroke="${stroke}" stroke-width="1.4" ${ancestor?'stroke-dasharray="4 3"':""}/>
    ${master?"":'<rect x="0" width="5" height="78" rx="2.5" fill="#3269ad"/>'}
    <g clip-path="url(#eagle-card-clip)"><text x="13" y="15" font-size="10.5" fill="${muted}">${esc(context)}</text>
      <text x="13" y="34" font-size="14" font-weight="650" fill="${ink}">${esc(title[0])}</text>
      ${title[1]?`<text x="13" y="50" font-size="14" font-weight="650" fill="${ink}">${esc(title[1])}</text>`:""}
      <text x="13" y="66" font-size="11" fill="${muted}">${esc(meta)}</text>
    </g></g>`)
 }
 return {svg:`<svg id="eagleSvg" xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="group" aria-label="Eagle view project mindmap" font-family="system-ui, sans-serif">
 <defs><marker id="eagle-arrow" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="7" markerHeight="7" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 L8 4 L0 8 Z" fill="#7c5196"/></marker><clipPath id="eagle-card-clip"><rect x="9" y="3" width="217" height="72"/></clipPath></defs>
 <rect width="${width}" height="${height}" fill="#f3f6f8"/><g>${lines.join("")}</g><g>${cards.join("")}</g></svg>`,depCount,parentCount};
}
function eagleHTML(){
 let entries=flattened(true),deepest=entries.reduce((max,r)=>Math.max(max,r.depth),0);
 if(eagleLevel!=="all")deepest=Math.max(deepest,Number(eagleLevel));
 let levels=Array.from({length:deepest+1},(_,i)=>i);
 let layout=eagleLayout(entries),{svg,depCount}=eagleSVG(layout),count=layout.items.length;
 let matching=layout.items.filter(r=>!r.context).length,ancestors=count-matching;
 return `<section class="eagle-shell">
  <div class="eagle-toolbar"><h2>Eagle view</h2><div class="eagle-levels" role="group" aria-label="Eagle view filters">
   <label>Depth <select id="eagleDepth" aria-label="Project depth">${option("all","All levels",eagleLevel)}${levels.map(l=>option(l,l===0?"Level 0 — Masters only":"Through level "+l,eagleLevel)).join("")}</select></label>
   <label>Priority <select id="eaglePriority" aria-label="Project priority">${option("all","All priorities",eaglePriority)}${[0,1,2,3].map(p=>option(p,"Priority "+p,eaglePriority)).join("")}</select></label>
  </div>
  <div class="eagle-zoom" role="group" aria-label="Map zoom"><button id="eagleFit" title="Fit map to view" ${count?"":"disabled"}>Fit</button><button id="eagleMinus" class="eagle-zoom-step" aria-label="Zoom out" title="Zoom out" ${count?"":"disabled"}><span aria-hidden="true">−</span> Zoom out</button><span id="eaglePct" aria-live="polite">${count?"100%":"—"}</span><button id="eaglePlus" class="eagle-zoom-step" aria-label="Zoom in" title="Zoom in" ${count?"":"disabled"}><span aria-hidden="true">+</span> Zoom in</button><button id="eagleExport" ${count?"":"disabled"}>SVG</button></div></div>
  <div class="eagle-summary"><span>${count} visible node${count===1?"":"s"} · ${depCount} dependenc${depCount===1?"y":"ies"}${eaglePriority!=="all"?` · ${matching} matching + ${ancestors} ancestor${ancestors===1?"":"s"}`:""}</span><span class="eagle-legend"><i></i> Hierarchy</span><span class="eagle-legend dependency"><i></i> Dependency →</span><span class="muted">${eagleLevel==="all"?"All depths":"Through level "+eagleLevel}${eaglePriority!=="all"?" · Priority "+eaglePriority+" with ancestor paths":""}</span></div>
  ${count?`<div id="eagleViewport" class="eagle-viewport"><div class="eagle-stage">${svg}</div></div>`:entries.length?'<div class="empty"><h2>No projects match these filters</h2><p>Choose another priority or a greater depth.</p><button class="primary" id="eagleReset">Reset filters</button></div>':'<div class="empty"><h2>No visible projects</h2><p>Create a master project or adjust the visibility filters.</p><button class="primary" data-action="new-master">New master project</button></div>'}
 </section>`;
}
function bindEagle(){
 function changeFilters(id){
  eagleLevel=$("#eagleDepth").value;eaglePriority=$("#eaglePriority").value;
  eagleZoom=null;eagleScroll={x:0,y:0};render();if(id)$("#"+id).focus({preventScroll:true})
 }
 $("#eagleDepth").onchange=()=>changeFilters("eagleDepth");
 $("#eaglePriority").onchange=()=>changeFilters("eaglePriority");
 if($("#eagleReset"))$("#eagleReset").onclick=()=>{$("#eagleDepth").value="all";$("#eaglePriority").value="all";changeFilters("eagleDepth")};
 let viewport=$("#eagleViewport"),svg=$("#eagleSvg");
 if(!viewport||!svg)return;
 let w=Number(svg.getAttribute("width")),h=Number(svg.getAttribute("height"));
 function zoomTo(z,center=false){
  let old=Number(svg.dataset.zoom)||1,vr=viewport.getBoundingClientRect(),box=svg.getBoundingClientRect();
  let vx=vr.left+viewport.clientWidth/2,vy=vr.top+viewport.clientHeight/2;
  // Anchor the visible canvas center, accounting for centered diagrams and padding.
  let cx=Math.max(0,Math.min(w,(vx-box.left)/old)),cy=Math.max(0,Math.min(h,(vy-box.top)/old));
  eagleZoom=Math.min(2.5,Math.max(.05,z));svg.dataset.zoom=eagleZoom;svg.style.width=w*eagleZoom+"px";svg.style.height=h*eagleZoom+"px";
  $("#eaglePct").textContent=Math.round(eagleZoom*100)+"%";
  $("#eagleMinus").disabled=eagleZoom<=.05;$("#eaglePlus").disabled=eagleZoom>=2.5;
  if(center){let next=svg.getBoundingClientRect();viewport.scrollLeft+=next.left+cx*eagleZoom-vx;viewport.scrollTop+=next.top+cy*eagleZoom-vy;eagleScroll={x:viewport.scrollLeft,y:viewport.scrollTop}}
 }
 function fit(){zoomTo(Math.min(1,(viewport.clientWidth-16)/w,(viewport.clientHeight-16)/h));viewport.scrollLeft=0;viewport.scrollTop=0;eagleScroll={x:0,y:0}}
 if(eagleZoom==null)fit();else{zoomTo(eagleZoom);viewport.scrollLeft=eagleScroll.x;viewport.scrollTop=eagleScroll.y}
 viewport.addEventListener("scroll",()=>{eagleScroll={x:viewport.scrollLeft,y:viewport.scrollTop}});
 $("#eagleFit").onclick=fit;$("#eagleMinus").onclick=()=>zoomTo(eagleZoom/1.25,true);$("#eaglePlus").onclick=()=>zoomTo(eagleZoom*1.25,true);
 $("#eagleExport").onclick=()=>{let copy=svg.cloneNode(true);copy.removeAttribute("style");copy.removeAttribute("data-zoom");let blob=new Blob([new XMLSerializer().serializeToString(copy)],{type:"image/svg+xml;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="PanAgenda_Eagle_"+(eagleLevel==="all"?"All":"Through_Level_"+eagleLevel)+(eaglePriority==="all"?"":"_Priority_"+eaglePriority)+".svg";a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)};
 $$("[data-eagle-node]",svg).forEach(g=>{let id=Number(g.dataset.eagleNode);g.onclick=()=>isMobile()?safe(()=>mobileEdit(id))():editor(node(id).kind,id);g.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();g.onclick()}};g.oncontextmenu=e=>nodeContext(e,id)});
 // Mouse drag pans the blank canvas; touch devices retain native scroll/pan.
 let drag=null;
 viewport.addEventListener("pointerdown",e=>{if(e.pointerType!=="mouse"||e.button!==0||e.target.closest("[data-eagle-node]"))return;drag={x:e.clientX,y:e.clientY,sx:viewport.scrollLeft,sy:viewport.scrollTop};viewport.setPointerCapture(e.pointerId);viewport.classList.add("dragging")});
 viewport.addEventListener("pointermove",e=>{if(drag){viewport.scrollLeft=drag.sx+drag.x-e.clientX;viewport.scrollTop=drag.sy+drag.y-e.clientY}});
 for(let event of ["pointerup","pointercancel","lostpointercapture"])viewport.addEventListener(event,()=>{drag=null;viewport.classList.remove("dragging")});
}
function expandAncestors(id){let p=node(id);while(p){collapsed.delete(p.id);p=node(p.parent_id)}}
async function openInfo(id){
 let n=node(id);if(!n)return;
 let changes={};
 if(n.finished&&!S.config.show_finished)changes.show_finished=true;
 if(!n.effective_active&&!S.config.show_inactive)changes.show_inactive=true;
 if(Object.keys(changes).length){await api("settings","PUT",changes);await reload(false)}
 selected=id;expandAncestors(id);view="infos";render();
 let row=$('.tree-row[data-node="'+id+'"]');if(row)row.scrollIntoView({block:"nearest"});
 if(isMobile())editor(node(id).kind,id)
}
function childrenDialog(id){
 let n=node(id),kids=S.nodes.filter(x=>x.parent_id===id).sort((a,b)=>cmp(a,b));
 if(!n)return;
 let origin=$$(".overlay").at(-1),originForm=origin?$(".nodeform",origin):null;
 let d=dialog("Child projects — "+n.title,`<div class="stack">${kids.length?`<div class="tablewrap"><table class="data-table child-table"><thead><tr><th>Project</th><th>Priority</th><th>Status</th></tr></thead><tbody>${kids.map(k=>`<tr data-child-info="${k.id}"><td><button class="child-link" type="button" aria-label="Open Infos: ${esc(k.title)}">${esc(k.title)} ↗</button></td><td>P${k.priority}</td><td>${esc(k.status)}${k.finished?" · Finished":""}</td></tr>`).join("")}</tbody></table></div>`:"<p>No direct child projects.</p>"}</div>`,[{label:"Close",action:(_,c)=>c()}],"wide");
 $$("[data-child-info]",d.layer).forEach(row=>row.onclick=safe(async()=>{
  if(originForm?.dataset.dirty==="1"&&!confirm("Discard unsaved edits and open the child project?"))return;
  d.close();if(origin)origin.remove();
  return guardInline(()=>openInfo(Number(row.dataset.childInfo)))
 }))
}

let calFrom=today().slice(0,7),calTo=calFrom,calData=null,calRequest=0;
function calendarMonthsHTML(data){
 if(!data)return '<p class="muted cal-empty">Loading calendar…</p>';
 return data.months.map(m=>{
  let tags=new Map();for(let t of m.holidays){let list=tags.get(t.day)||[];list.push(t);tags.set(t.day,list)}
  let weeks=m.weeks.slice();while(weeks.length<6)weeks.push(Array(7).fill(0));
  return `<article class="cal-month"><h3 lang="el">${esc(m.title)}</h3><div class="cal-grid">${data.weekdays.map((d,i)=>`<span class="cal-dow ${i===6?"cal-sunday":""}">${esc(d)}</span>`).join("")}${weeks.flatMap(w=>w.map((d,i)=>{let labels=tags.get(d)||[],kind=labels.some(x=>x.kind==="holiday")?"cal-holiday":labels.length?"cal-customary":"";return `<span class="cal-day ${i===6?"cal-sunday":""} ${kind}" title="${esc(labels.map(t=>t.name).join(" · "))}">${d||""}</span>`})).join("")}</div><ul class="cal-holidays" lang="el">${m.holidays.map(t=>`<li class="cal-${t.kind}"><b>${String(t.day).padStart(2,"0")}</b> ${esc(t.name)}</li>`).join("")}</ul></article>`
 }).join("")
}
function normalizeMonth(value){
 let m=/^(\d{4})-(0?[1-9]|1[0-2])$/.exec(String(value??"").trim());
 if(!m||Number(m[1])<1900||Number(m[1])>2199)throw Error("Enter a month as YYYY-M or YYYY-MM (1900–2199).");
 return m[1]+"-"+String(Number(m[2])).padStart(2,"0")
}
function calendarMonthControl(id,value,label){
 return `<div class="cal-month-control"><input type="text" id="${id}" value="${esc(value)}" placeholder="YYYY-M" aria-label="${label} month" maxlength="7" autocomplete="off" required><button type="button" class="date-open cal-month-open" aria-label="Choose ${label} month" title="Choose month"><span class="calendar-icon" aria-hidden="true"></span></button><input type="month" class="cal-month-native" tabindex="-1" aria-hidden="true" min="1900-01" max="2199-12" value="${esc(value)}"></div>`
}
function calprintHTML(){return `<section class="cal-shell"><form id="calForm" class="cal-toolbar"><h2>CalPrint</h2><label>From ${calendarMonthControl("calFrom",calFrom,"From")}</label><label>To ${calendarMonthControl("calTo",calTo,"To")}</label><button class="primary" type="submit">Display</button><button type="button" id="calPdf">PDF A4</button></form><div class="cal-meta"><span id="calCount">${calData?calData.months.length+" months · "+Math.ceil(calData.months.length/12)+" A4 page(s)":""}</span><span class="cal-holiday">● Αργίες / Κυριακές</span><span class="cal-customary">● Κατ’ έθιμον / ειδικές αργίες</span><span>Πρωτομαγιά: η ονομαστική ημερομηνία (τυχόν μεταφορά με απόφαση).</span></div><div id="calMonths" class="cal-months">${calendarMonthsHTML(calData)}</div></section>`}
async function loadCalendar(start,end){
 start=normalizeMonth(start);end=normalizeMonth(end);
 let ticket=++calRequest;
 let data=await api("calprint?from="+encodeURIComponent(start)+"&to="+encodeURIComponent(end));
 if(ticket!==calRequest)return;
 calFrom=start;calTo=end;calData=data;
 if(view==="calprint"){ $("#calFrom").value=calFrom;$("#calTo").value=calTo;let box=$("#calMonths");if(box)box.innerHTML=calendarMonthsHTML(data);$("#calCount").textContent=data.months.length+" month(s) · "+Math.ceil(data.months.length/12)+" A4 page(s)"}
}
function bindCalPrint(){
 $$(".cal-month-control").forEach(box=>{
  let text=$('input[type=text]',box),native=$(".cal-month-native",box),button=$(".cal-month-open",box);
  function sync(){try{native.value=normalizeMonth(text.value)}catch{native.value=""}}
  native.onchange=()=>{if(native.value)text.value=native.value};
  text.oninput=sync;button.onclick=()=>{sync();try{if(typeof native.showPicker==="function"&&native.type==="month")native.showPicker();else text.focus()}catch{text.focus()}};sync()
 });
 $("#calForm").onsubmit=safe(async e=>{e.preventDefault();await loadCalendar($("#calFrom").value,$("#calTo").value)});
 $("#calPdf").onclick=safe(exportCalPrint);
 if(!calData)safe(()=>loadCalendar(calFrom,calTo))()
}
async function exportCalPrint(){
 if(!$("#calForm").reportValidity())return;
 let start=normalizeMonth($("#calFrom").value),end=normalizeMonth($("#calTo").value);
 await loadCalendar(start,end);
 let r=await fetch("/api/pdf",{method:"POST",headers:{"Content-Type":"application/json","X-PanAgenda":"1"},body:JSON.stringify({view:"calprint",from:start,to:end})});
 if(!r.ok){let d=await r.json().catch(()=>({}));throw Error(d.error||"Calendar PDF export failed.")}
 let url=URL.createObjectURL(await r.blob()),a=document.createElement("a");a.href=url;a.download="CalPrint_"+start+"_"+end+".pdf";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);toast("Calendar PDF exported.")
}
function action(name,id){switch(name){case"mobile-new-master":return mobileNew("master");case"mobile-new-project":return mobileNew("project");case"refresh":return refreshData();case"new-same":{let n=node(selected);return editor(n?.kind||"master",null,n?.parent_id??null)}case"undo":return undo();case"favorites":return favoritesManager();case"favorite-save":return favoriteEditor();case"mass":return massDialog();case"new-master":return editor("master");case"new-project":return editor("project");case"new-week":return weekEditor();case"sort":return sortDialog();case"options":return optionsDialog();case"trash":return trashDialog();case"pdf":return exportPdf();case"delete":return deleteDialog(Number(id));case"mmap":return mmap(Number(id));case"about":return dialog("About PanAgenda",'<div class="stack"><h2 style="margin:0">PanAgenda v3.2</h2><p>by Georgios Tsakalos (2026)</p><p>Personal master projects and nested projects organizer.</p><p class="hint">Python · Flask · SQLite<br>Life and Month planning with an independent weekly schedule.</p></div>',[{label:"Close",action:(_,c)=>c()}])}}
function render(){if(!initialized)return;document.body.classList.remove("editing-inline");document.body.dataset.view=view;$$(".tab").forEach(b=>{let current=b.dataset.view===view;b.classList.toggle("active",current);if(current)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")});let previous=$(".tree")?.scrollTop||0,ganttTop=$(".gantt-scroll")?.scrollTop||0,ganttLeft=$(".gantt-scroll")?.scrollLeft||0;$("#main").innerHTML=view==="infos"?infoHTML():view==="gantt"?ganttHTML():view==="search"?searchHTML():view==="eagle"?eagleHTML():view==="calprint"?calprintHTML():weekHTML();bindDateControls($("#main"));$("#globalfilter").style.display=["week","calprint"].includes(view)?"none":"";$("#finishedfilter").style.display=["week","calprint"].includes(view)?"none":"";let n=visibleNodes(), totals=Object.keys(K).map(k=>n.filter(x=>x.kind===k).length+" "+K[k].toLowerCase()+(n.filter(x=>x.kind===k).length===1?"":"s"));$("#status").textContent=view==="calprint"?"Greek holiday calendar":view==="week"?S.week.length+" template item"+(S.week.length===1?"":"s"):totals.join("  ·  ")+(selected&&node(selected)?"  |  "+node(selected).title:"");if(view==="infos"||view==="gantt")bindTree();if(view==="infos"){let f=$(".nodeform");if(f){$(".detail-head").oncontextmenu=e=>nodeContext(e,selected);bindForm(f);$("#inlineEdit").onclick=()=>{document.body.classList.add("editing-inline");enableForm(f);$("#inlineSave").disabled=false;$("#inlineCancel").disabled=false;$("#inlineEdit").disabled=true;f.elements.title.focus()};$("#inlineCancel").onclick=()=>render();$("#inlineSave").onclick=safe(()=>saveForm(f,selected));f.onsubmit=safe(e=>{e.preventDefault();if(!$("#inlineSave").disabled)return saveForm(f,selected)})}}if(view==="gantt"){bindGantt();$(".gantt-scroll").scrollTop=ganttTop;$(".gantt-scroll").scrollLeft=ganttLeft;bindMonthNav()}if(view==="search")bindSearch();if(view==="week")bindWeek();if(view==="eagle")bindEagle();if(view==="calprint")bindCalPrint();if($(".tree"))$(".tree").scrollTop=previous}
document.addEventListener("click",safe(async e=>{let b=e.target.closest("[data-action],[data-view],.menu-trigger");if(!e.target.closest(".context"))$("#context").hidden=true;if(b?.classList.contains("menu-trigger")&&b.parentElement.classList.contains("menu")){let m=b.parentElement,was=m.classList.contains("open");$$(".menu.open").forEach(x=>{x.classList.remove("open");$(".menu-trigger",x).setAttribute("aria-expanded","false")});m.classList.toggle("open",!was);b.setAttribute("aria-expanded",String(!was));return}$$(".menu.open").forEach(x=>{x.classList.remove("open");$(".menu-trigger",x).setAttribute("aria-expanded","false")});if(!initialized)return;if(b?.dataset.view)await switchView(b.dataset.view);else if(b?.dataset.action)await guardInline(()=>action(b.dataset.action,b.dataset.id))}));
document.addEventListener("keydown",safe(e=>{if(e.key==="Escape"){let d=$$(".overlay").at(-1);if(d){if(!$(".nodeform[data-saving='1']",d))d.remove()}else $("#context").hidden=true;return}if(!initialized||e.repeat||e.target.matches("input,textarea,select,[contenteditable]")||$(".overlay"))return;if(e.ctrlKey&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==="z"){e.preventDefault();return guardInline(undo)}let combo=[e.ctrlKey?"Ctrl":"",e.altKey?"Alt":"",e.shiftKey?"Shift":"",""+e.key.toUpperCase()].filter(Boolean).join("+").toLowerCase();for(let[k,v]of Object.entries(S.config.shortcuts)){if(v&&combo===v.toLowerCase()){e.preventDefault();if(["master","project"].includes(k))guardInline(()=>editor(k));else return switchView(k);break}}}));
for(let [id,key] of [["inactive","show_inactive"],["finished","show_finished"]]){
 $("#"+id).onchange=safe(e=>{let checked=e.target.checked;if(inlineEditing())e.target.checked=!!S.config[key];return guardInline(async()=>{try{await api("settings","PUT",{[key]:checked});await reload()}catch(err){$("#"+id).checked=!!S.config[key];throw err}})})
}
window.addEventListener("beforeunload",e=>{if(inlineEditing()){e.preventDefault();e.returnValue=""}});
async function undo(){if(!S.undo){toast("Nothing to undo.");return}let r=await api("undo","POST",{expected:S.undo.id});await reload();toast("Undone: "+r.label+".")}

$("#logout").onclick=safe(async()=>{await api("logout","POST",{});location.reload()});
async function boot(){let auth=await api("auth");if(auth.required&&!auth.authenticated){$("#main").innerHTML='<form class="login stack"><h1>Sign in to PanAgenda</h1><div class="field"><label>Password</label><input type="password" name="password" required autofocus autocomplete="current-password"></div><button class="primary">Sign in</button></form>';$("#status").textContent="Authentication required";$(".login").onsubmit=safe(async e=>{e.preventDefault();await api("login","POST",{password:e.target.elements.password.value});location.reload()});return}$("#logout").hidden=!auth.required;initialized=true;view="infos";await reload(false);collapsed=new Set(S.nodes.map(n=>n.id));selected=visibleNodes().filter(n=>n.kind==="master").sort((a,b)=>cmp(a,b))[0]?.id||null;render();document.body.classList.add("ready");setInterval(refreshFavorite,3000);window.addEventListener("focus",refreshFavorite);document.addEventListener("visibilitychange",refreshFavorite)}
safe(boot)();
