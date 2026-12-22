'use strict'
const steps=['拆解','打砂','打磨']
let expanded=demo?'864326':'', cache, recent=''
function inventory(){
 if(cache?.source===db.logs)return cache
 const logs=db.logs, orders=new Map(),parts=new Map(),freq=new Map()
 const snapshot={groups:team.stats(logs),source:logs,stock:stock(logs),lots:factoryLots(logs),outside:outsideLots(logs),orders,parts,freq}
 for(const r of snapshot.stock){
  if(!orders.has(r.job))orders.set(r.job,{job:r.job,rows:[],counts:[0,0,0]})
  const o=orders.get(r.job), k=lotKey(r)
  if(!parts.has(k)){
   const p={job:r.job,model:r.model,part:r.part,received:0,back:0,counts:[0,0,0],done:[0,0,0],returns:[]}
   parts.set(k,p);o.rows.push(p)
  }
  const i=places.indexOf(r.place)
  parts.get(k).counts[i]+=r.qty;o.counts[i]+=r.qty
 }
 logs.forEach((r,i)=>{
  const p=parts.get(lotKey(r))
  for(const x of r.items)freq.set(x.id,(freq.get(x.id)||0)+1)
  if(!p)return
  orders.get(r.job).last=i
  if(r.type==='接收')p.received+=r.qty
  if(r.type==='返厂')p.back+=r.qty
  const shipment=snapshot.outside.get(r.id)
  if(shipment?.left)p.returns.push(shipment)
  for(const op of unique(r.items.map(x=>x.op)))p.done[steps.indexOf(op)]+=team.assigned(r)
 })
 return cache=snapshot
}
function board(){
 $('list').innerHTML=`<div class="row pad"><h2>生产工单　<small id="found"></small></h2><div class="actions"><input type="search" id="findJob" placeholder="工作号后几位、型号或部件" value="${esc(query)}"><select id="site">${opts(places,filter,'全部地点')}</select></div></div><div id="orders"></div>`
 $('findJob').oninput=e=>{query=e.target.value;limit=100;drawOrders()}
 $('site').onchange=e=>{filter=e.target.value;limit=100;drawOrders()}
 drawOrders()
}
function drawOrders(){
 const list=[...inventory().orders.values()].filter(o=>(!filter||o.counts[places.indexOf(filter)])&&o.rows.some(p=>lotKey(p).toLowerCase().includes(query.trim().toLowerCase()))).sort((a,b)=>Number(b.job===recent)-Number(a.job===recent)||b.last-a.last)
 $('found').textContent=list.length+' 单 · 最近操作优先'
 const head=a=>'<tr>'+a.map(x=>'<th>'+x+'</th>').join('')+'</tr>'
 const cells=a=>a.map(x=>'<td>'+x+'</td>').join('')
 const visible=list.slice(0,limit)
 $('orders').innerHTML=!list.length?'<div class="empty">没有符合条件的工单</div>':'<div class="scroll"><table><thead>'+head(['工作号','型号','部件数',...places,'操作'])+'</thead><tbody>'+visible.map((o,i)=>{
  const open=expanded===o.job
  return `<tr class="order ${open?'opened':''}" data-order="${i}"><td><button class="link" aria-expanded="${open}">${open?'▾':'▸'}　${esc(o.job)}</button></td>${cells([esc(unique(o.rows.map(p=>p.model)).join(' / ')),o.rows.length,...o.counts])}<td>${open?'收起':'查看'}</td></tr>`+(!open?'':`<tr><td colspan="7" class="detail"><div class="row"><small>点击工序下的累计件次登记加工 · 已发为当前在外数量</small><button data-more="${i}">＋ 追加接收</button></div><table><thead>${head(['型号 / 部件','接收','在厂','已发','累计返厂',...steps,'操作'])}</thead><tbody>${o.rows.map((p,j)=>`<tr data-pos="${i}" data-part="${j}">${cells([esc(p.model+' / '+p.part),'<b>'+p.received+'</b>',p.counts[0],p.counts[1]+p.counts[2],p.back,...p.done.map((n,k)=>`<button class="step ${n>p.received?'over':n?'done':''}" data-step="${k}" ${p.counts[0]?'':'disabled'}>${n} ${p.counts[0]?'＋':''}</button>`)])}<td>${p.counts[0]?'<button class="link" data-send>发货</button>':''} ${p.returns.length?'<button class="link" data-return>返厂</button>':''}</td></tr>`).join('')}</tbody></table></td></tr>`)
 }).join('')+'</tbody></table></div>'+(limit<list.length?'<button onclick="limit+=100;drawOrders()">加载更多</button>':'')
 $('orders').onclick=e=>{
  const row=e.target.closest('tr'),b=e.target.closest('button')
  if(!row)return
  if(row.dataset.order!=null){const job=visible[row.dataset.order].job;expanded=expanded===job?'':job;return drawOrders()}
  if(!b)return
  if(b.dataset.more!=null){const o=visible[b.dataset.more];return receive(o.job,o.rows[0].model)}
  if(!row.dataset.pos)return
  const p=visible[row.dataset.pos].rows[row.dataset.part]
  if(b.hasAttribute('data-send'))return pickBatch(p,inventory().lots)
  if(b.hasAttribute('data-return')){
   if(p.returns.length===1)return returnDialog(p.returns[0])
   pop('选择发货批次',p.returns.map(s=>`<button class="line">${esc(s.row.date)} · ${esc(s.row.shipTo)} · 可返 ${s.left} 件</button>`).join(''))
   $('modal').querySelectorAll('.line').forEach((el,i)=>el.onclick=()=>returnDialog(p.returns[i]))
  }else if(b.dataset.step!=null)work(p,+b.dataset.step)
 }
}
const draftStore=()=>cloud?sessionStorage:localStorage
const draftKey=id=>key+(cloud?'.shared.':'.local.')+id
function recall(id,init){
 const s=draftStore().getItem(draftKey(id))
 return s?JSON.parse(s):init
}
function remember(id,value){
 try{draftStore().setItem(draftKey(id),JSON.stringify(value))}catch{toast('草稿存储空间不足')}
}
function keyboard(form){
 form.onkeydown=e=>{
  if(e.key!=='Enter'||e.isComposing||e.target.tagName!=='INPUT')return
  e.preventDefault()
  const fields=[...form.querySelectorAll('input,select,button.primary')]
  fields[fields.indexOf(e.target)+1]?.focus()
 }
}
function signature(r){
 return JSON.stringify([r.type,r.date,lotKey(r),r.qty,r.op,r.note,r.items.map(x=>x.id).sort(),team.text(r),r.sourceId,r.returnOf,r.shipTo,r.reason])
}
async function appendRows(rows,id){
 const logs=db.logs.concat(rows).sort((a,b)=>a.date.localeCompare(b.date))
 try{stock(logs)}catch(e){alert(e.message);return false}
 if(!await save({...db,logs}))return false
 draftStore().removeItem(draftKey(id))
 recent=expanded=rows[0].job;query=filter='';closePop();render();return true
}
function receive(job='',model=''){
 const id='receipt:'+job, empty=()=>({part:'',qty:''})
 let d=recall(id,{date:today(),job,model,lines:[empty()]})
 function paint(){
  pop('接收货物',`<form id="receipt" class="quick"><div class="fields"><label>日期<input required id="day" type="date" value="${esc(d.date)}"></label><label>工作号<input required id="jobNo" value="${esc(d.job)}"></label><label>型号<input required id="modelNo" list="models" value="${esc(d.model)}"></label></div><datalist id="models">${opts(unique(db.rules.map(x=>x.model)))}</datalist><datalist id="parts"></datalist>
  ${d.lines.map((r,i)=>`<div class="fields partLine"><input required placeholder="部件" list="parts" value="${esc(r.part)}"><input required placeholder="数量" type="number" min="1" value="${esc(r.qty)}"><button type="button" data-drop="${i}" ${d.lines.length===1?'disabled':''}>移除</button></div>`).join('')}
  <div class="actions"><button type="button" id="addLine">＋ 添加部件</button><button type="button" id="copy">复制上一条</button></div><div class="row"><small id="receiptTotal"></small><button class="primary">确认接收</button></div></form>`)
  const f=$('receipt')
  function update(){
   d={job:$('jobNo').value,model:$('modelNo').value,date:$('day').value,lines:[...f.querySelectorAll('.partLine')].map(el=>({part:el.children[0].value,qty:el.children[1].value}))}
   $('parts').innerHTML=opts(unique(db.rules.filter(x=>x.model===d.model).map(x=>x.part)))
   $('receiptTotal').textContent='入库至工厂 · 共 '+d.lines.reduce((n,x)=>n+Number(x.qty),0)+' 件'
   remember(id,d)
  }
  f.oninput=update;keyboard(f);update()
  f.querySelectorAll('[data-drop]').forEach(b=>b.onclick=()=>{d.lines.splice(+b.dataset.drop,1);paint()})
  $('addLine').onclick=()=>{d.lines.push(empty());paint();[...$('receipt').querySelectorAll('.partLine')].at(-1).children[0].focus()}
  $('copy').onclick=()=>{
   const last=db.logs.findLast(x=>x.type==='接收'&&(!job||job===x.job))
   if(d.lines.at(-1).part)d.lines.push({...d.lines.at(-1)})
   else if(last){d.job=d.job||last.job;d.model=d.model||last.model;d.lines[d.lines.length-1]={part:last.part,qty:last.qty}}
   paint()
  }
  f.onsubmit=async e=>{
   e.preventDefault();update()
   const rows=d.lines.map(x=>({id:crypto.randomUUID(),type:'接收',date:d.date,job:d.job.trim(),model:d.model.trim(),part:x.part.trim(),qty:+x.qty,place:'工厂',op:'',name:'',items:[],note:''}))
   if(rows.some(r=>!r.job||!r.part||!r.model||!Number.isSafeInteger(r.qty)||r.qty<1))return alert('请补全工作号、型号、部件和正整数数量')
   if(await appendRows(rows,id))toast('已接收 '+rows.length+' 条部件记录')
  }
 }
 paint()
}
function work(p,k,carry){
 const op=steps[k],id='work:'+lotKey(p)+op, staff=team.active(op)
 const rules=matches({...p,op}).sort((a,b)=>(inventory().freq.get(b.id)||0)-(inventory().freq.get(a.id)||0))
 if(!rules.length||!staff.length)return pop(op+' · '+p.part,'<p class="returnInfo">'+(!rules.length?'该型号与部件没有对应的工时标准':'该工序没有可选操作员')+'，请在后台管理中补充。</p>')
 const available=Math.min(p.counts[0],Math.max(0,p.received-p.done[k]))
 const qty=available||p.counts[0]
 let d=recall(id,{date:carry?.date||today(),alloc:[{id:carry?.alloc[0].id||'',qty}],ids:[],note:''})
 function paint(){
  pop(op+' · '+[p.job,p.model,p.part].join(' / '),`<form id="work" class="quick">
  <div class="row"><input required type="date" id="day" value="${esc(d.date)}"><small>在厂 ${p.counts[0]} 件 · 已加工 ${p.done[k]} 件次</small></div>
  <div class="row"><b>工作范围</b><button type="button" id="allRules">全选 / 取消</button></div><div class="ruleList">${rules.map((x,i)=>`<label class="line"><input type="checkbox" value="${i}" ${d.ids.includes(x.id)?'checked':''}><span>${esc(x.scope)} <small>${qtyText(x)}</small></span><small>${unitText(x)}</small></label>`).join('')}</div>
  ${d.alloc.map((a,i)=>`<div class="fields personLine"><select required><option value="">操作员</option>${staff.map(x=>`<option value="${esc(x.id)}" ${a.id===x.id?'selected':''}>${esc(x.name)}</option>`).join('')}</select><input type="number" min="1" required value="${esc(a.qty)}" placeholder="件数"><button type="button" data-drop="${i}" ${d.alloc.length===1?'disabled':''}>移除</button></div>`).join('')}
  <div class="actions"><button type="button" id="another">＋ 操作员</button><button type="button" id="copy">复制上一条</button></div>
  <input id="memo" placeholder="备注（选填）" value="${esc(d.note)}"><div id="calc" class="returnInfo"></div>
  <div class="actions"><button id="again">保存并继续登记</button><button class="primary">保存加工</button></div></form>`)
  const f=$('work')
  function update(){
   const items=[...f.querySelectorAll('input:checked')].map(x=>rules[x.value])
   const alloc=[...f.querySelectorAll('.personLine')].map(el=>{
    const id=el.children[0].value
    return {id,name:staff.find(x=>x.id===id)?.name||'',qty:+el.children[1].value}
   })
   d={date:$('day').value,alloc,ids:items.map(x=>x.id),note:$('memo').value}
   remember(id,d)
   const n=alloc.reduce((s,x)=>s+x.qty,0)
   const r={type:'记工',date:d.date,job:p.job,model:p.model,part:p.part,op,qty:n,place:'工厂',alloc,items,note:d.note,name:alloc.map(x=>x.name).join('、')}
   const group=team.groupKey(r),cap=db.limits?.[group]
   const over=Math.max(n-available,cap?(inventory().groups.get(group)?.done||0)+n-cap:0)
   $('calc').classList.toggle('over',over>0)
   $('calc').textContent=n+' 件 × '+fmt(rates(r))+' h = '+fmt(n*rates(r))+' 小时'+(items.some(x=>x.rate===null)?' · 待核项未计费':'')+(over>0?' · 超出 '+over+' 件，仍可保存':'')
   return r
  }
  f.oninput=update;keyboard(f);update()
  $('allRules').onclick=()=>{
   const seen=new Set(),clear=d.ids.length===unique(rules.map(x=>x.scope)).length
   f.querySelectorAll('input[type=checkbox]').forEach((c,i)=>{c.checked=!clear&&!seen.has(rules[i].scope);seen.add(rules[i].scope)})
   update()
  }
  f.querySelectorAll('[data-drop]').forEach(b=>b.onclick=()=>{d.alloc.splice(+b.dataset.drop,1);paint()})
  $('another').onclick=()=>{const n=update().qty;d.alloc.push({id:'',qty:Math.max(0,qty-n)||''});paint()}
  $('copy').onclick=()=>{
   const r=db.logs.findLast(x=>x.type==='记工'&&x.op===op&&lotKey(x)===lotKey(p))
   if(!r)return alert('此部件还没有该工序的加工记录')
   d.alloc=structuredClone(team.shares(r));d.ids=r.items.map(x=>x.id);d.note=r.note;paint()
  }
  f.onsubmit=async e=>{
   e.preventDefault()
   const r=update(),again=e.submitter===$('again')
   if(!r.items.length)return alert('请选择工作范围')
   if(unique(r.items.map(x=>x.scope)).length!==r.items.length)return alert('同一范围请选择一种数量标准')
   const error=team.checkRow(r);if(error)return alert(error)
   if(!db.logs.some(x=>x.type==='接收'&&lotKey(x)===lotKey(r)&&x.date<=r.date))return alert('加工日期不能早于接收日期')
   r.id=crypto.randomUUID()
   if(await appendRows([r],id)){
    toast('已登记 '+fmt(hours(r))+' 小时')
    if(again){
     const rows=inventory().orders.get(p.job).rows
     const i=rows.findIndex(x=>lotKey(x)===lotKey(p))
     const next=rows.slice(i+1).find(x=>x.counts[0]&&x.done[k]<x.received&&matches({...x,op}).length)
     work(next||rows[i],k,d)
    }
   }
  }
 }
 paint()
}
function workReport(){
 $('list').innerHTML='<div class="row pad"><h2>员工工时</h2><select id="who">'+workerOptions(workerId)+'</select></div>'+dateTools()+'<div id="results"></div>'
 $('who').onchange=e=>{workerId=e.target.value;reportRows()}
 dateFilter();reportRows()
}
function reportRows(){
 const people=new Map(),total=[0,0,0]
 for(const r of db.logs){
  if(!r.items.length||sinceDay&&r.date<sinceDay||untilDay&&r.date>untilDay)continue
  for(const a of team.shares(r)){
   if(workerId&&a.id!==workerId)continue
   if(!people.has(a.id))people.set(a.id,{name:a.name,h:[0,0,0]})
   for(const x of r.items){
    const i=steps.indexOf(x.op),n=Math.round(x.rate*10000)*a.qty
    if(i>=0){people.get(a.id).h[i]+=n;total[i]+=n}
   }
  }
 }
 const line=(name,h)=>'<tr><td>'+esc(name)+'</td>'+[...h,h.reduce((a,b)=>a+b,0)].map(n=>'<td>'+fmt(n/10000)+'</td>').join('')+'</tr>'
 $('results').innerHTML=sinceDay&&untilDay&&sinceDay>untilDay?'<p class="bad pad">日期范围无效</p>':'<div class="scroll"><table><thead><tr><th>操作员</th><th>拆解</th><th>打砂</th><th>打磨</th><th>合计（小时）</th></tr></thead><tbody>'+[...people.values()].map(x=>line(x.name,x.h)).join('')+'</tbody><tfoot>'+line('合计',total)+'</tfoot></table></div>'
}
function seedPreview(){
 $('conn').hidden=true
 document.querySelector('footer').textContent='演示数据 · 仅保存到本机，不连接共享台账'
 $('heading').insertAdjacentHTML('beforebegin','<small class="preview">本机预览　 /　示例数据</small>')
 if(version)return
 const uuid=()=>crypto.randomUUID()
 db.staff=['张师傅','李师傅','王师傅'].map(name=>({name,id:uuid(),active:true,ops:steps}))
 for(const [job,model,qtys,send] of [['856073','6FA',[6],6],['119968','9FA',[10,8],0],['864326','6B',[18,16,12],9]]){
  qtys.forEach((qty,i)=>{
   const part='S'+(i+1)+'N',r={id:uuid(),type:'接收',date:today(),job,model,part,qty,op:'',place:'工厂',name:'',items:[],note:''}
   db.logs.push(r)
   steps.forEach((op,k)=>{
    const items=[['部件拆卸','分拣'],['表面打砂','清砂'],['粗磨','精磨']][k].map((scope,j)=>({model,part,op,scope,id:uuid(),qty,rate:j?0.15:0.25,note:''}))
    db.rules.push(...items)
    if(job==='864326'&&i+k<2){
     const n=k?12:qty,{id,name}=db.staff[i+k]
     db.logs.push({...r,id:uuid(),type:'记工',op,qty:n,items:[items[0]],name,alloc:[{id,name,qty:n}]})
    }
   })
   if(!i&&send)db.logs.push({...r,id:uuid(),type:'发货',op:'—',sourceId:r.id,qty:send,shipTo:'通用'})
  })
 }
 localStorage.setItem(key,version=JSON.stringify(db))
}


function mergeAppend(base,next,remote){
 const fail=()=>{throw Error('同一工单或基础资料已发生变化，无法自动合并。请关闭弹窗后同步，再打开草稿核对。')}
 const meta=({logs,...rest})=>JSON.stringify(rest)
 if(meta(base)!==meta(next)||meta(base)!==meta(remote))fail()
 const original=new Map(base.logs.map(r=>[r.id,JSON.stringify(r)]))
 function additions(data){
  const seen=new Set(),added=[]
  for(const r of data.logs){
   if(!r.id||seen.has(r.id))fail()
   seen.add(r.id)
   if(!original.has(r.id))added.push(r)
   else if(original.get(r.id)!==JSON.stringify(r))fail()
  }
  if(seen.size-added.length!==original.size)fail()
  return added
 }
 const mine=additions(next),others=additions(remote)
 if(!mine.length||mine.some(r=>others.some(x=>x.id===r.id||x.job===r.job)))fail()
 const merged={...remote,logs:remote.logs.concat(mine).sort((a,b)=>a.date.localeCompare(b.date))}
 stock(merged.logs)
 if(team.guard(merged))fail()
 return merged
}
