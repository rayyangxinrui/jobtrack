'use strict'
function sandRules(rows){
 const clean=v=>String(v??'').trim().replace(/\s+/g,' ')
 const num=(v,i)=>{if(!v)return null;if(!/^\d+(\.\d{1,4})?$/.test(v)||+v<=0)throw Error('总表第 '+i+' 行工时无效');return +v}
 const list=[],lost=[]
 let part='',model='',group='',label='',batch='',qty=null,coat=''
 for(let i=2;i<=rows.length;i++){
  let [p,m,c,scope,e,f,g]=rows[i-1].map(clean)
  if(/^\d+、/.test(p))break
  if(p&&p!==label){
   const code=p.match(/([A-Z][A-Z0-9]*)$/)
   if(!code)throw Error('总表第 '+i+' 行部件无法辨认')
   part=code[1];label=p;batch=model=coat='';qty=null
  }
  if(/^\d+\s*件(?:\s*\+\s*\d+)?$/.test(m)||/^\d{2,3}$/.test(m)&&!scope){
   batch=m;qty=parseInt(m,10);model=coat=''
  }else if(m&&m!=='拆解'){
   if(!batch||model&&model!==m&&/^51P$/.test(m)){batch='';qty=null}
   model=m.replace(/\(/g,'（').replace(/\)/g,'）')
   group=model;coat=''
  }
  if(c)coat=c
  if(!scope){if(e||f)lost.push(i);continue}
  if(!model||!part)throw Error('总表第 '+i+' 行缺型号或部件')
  const set=num(e,i),unit=num(f,i)
  const small=/旋流体|小件|油心|油管|护环/.test(scope)
  const ratio=set&&unit&&qty?unit*qty/set:1
  const suspect=!!(unit&&set&&qty&&(ratio>2.5||!small&&ratio<0.4))
  const count=scope.match(/(\d+)\s*个/)||g.match(/^(\d+)个$/)
  let n=count?+count[1]:batch.includes('+')?null:qty
  const note=[label,coat&&'涂层 '+coat,batch&&'原组 '+batch,set&&'套工时 '+set,
   suspect&&'件工时原值 '+unit+'，与套工时差异较大',!unit&&(set?'仅有套工时':'缺工时'),
   !n&&'请填写实际数量',m==='拆解'?'原表标注拆解':'',g,'总表 '+i+' 行'].filter(Boolean).join(' · ')
  list.push({id:'SAND-'+i,op:'打砂',part,model:group,qty:n,scope,rate:suspect?null:unit,note})
 }
 if(!list.length)throw Error('总表没有可识别的工作范围')
 return {list,lost}
}


const XL=(()=>{
 const opNames=['拆解','打磨','打砂'], rh=['工序','型号','部件','标准数量','工作范围','单件工时','备注','标准编号','版本'], lh=['日期','类型','工作号','工序','型号','部件','数量','现存地','转入地','操作员','工作范围编号','备注','工作范围（参考）','单件工时','总工时','记录编号','版本','关联入库编号','返厂原因','关联发货编号']
 const ruleRow=x=>[x.op,x.model,x.part,x.qty,x.scope,x.rate,x.note||'']
 const logRow=x=>[x.date,x.type,x.job,historyOp(x),x.model,x.part,x.qty,x.place,['转移','返厂'].includes(x.type)?x.dest:x.type==='发货'?x.shipTo||'':'',team.encode(x),x.items.map(t=>t.id).join(';'),x.note||'']
 const logKey=x=>x.type==='返厂'?[...logRow(x),x.reason,x.returnOf]:logRow(x)
 const json=JSON.stringify, same=(a,b)=>json(a)===json(b)
 const stamp=x=>{
  let h=2166136261,k=5381
  for(let c of json(x.items?[logKey(x),x.items.map(ruleRow)]:ruleRow(x))){h=Math.imul(h^c.codePointAt(0),16777619);k=Math.imul(k,33)^c.codePointAt(0)}
  return 'v'+(h>>>0).toString(16)+'-'+(k>>>0).toString(16)
 }
 const sum=(a,f)=>+a.reduce((n,x)=>n+f(x),0).toFixed(4)
 const need=(ok,msg)=>{if(!ok)throw Error(msg)}
 function menu(){
  pop('Excel 管理','<div class="xl"><p class="muted">'+(cloud?'共享台账 · 确认后同步给团队':'本机试用 · 可先导入原始工时表')+'</p>'+
  '<div class="line"><span><b>导出 Excel</b><small>完整台账含三地库存、员工工时和三张标准表。</small></span><select id="kind"><option>完整台账</option><option>生产记录</option><option>工时标准</option><option>空白录入模板</option></select></div>'+
  '<div id="limits"><div class="line"><span>记录日期</span><input aria-label="起始日期" type="date" id="since">至<input aria-label="结束日期" type="date" id="until"></div>'+
  '<div class="line"><input id="wo" placeholder="搜索工作号、型号、备注"><select id="worker" aria-label="导出操作员">'+workerOptions(page===2?workerId:'')+'</select><select id="operation">'+opts(opNames,'','全部工序')+'</select></div><div class="line"><select id="xType" aria-label="导出类型">'+opts(recordTypes(),page===2?filter:'','全部类型')+'</select><select id="xPlace" aria-label="导出地点">'+opts(places,page===2?recordPlace:'','全部地点')+'</select></div><p class="muted">生产记录保留整行分配，员工工时按所选人员和工序统计。库存为全部结存。</p></div>'+
  '<button class="primary" id="exportX">下载 .xlsx</button>'+
  '<div class="line"><span><b>导入生产记录</b><small>使用本站导出的生产记录或空白模板。库存和员工工时自动重算。</small></span><button id="inLogs">选择记录表</button></div>'+
  '<div class="line"><span><b>导入工时标准</b><small>支持拆解、打磨、打砂（只读总表）及本站标准表。保留历史工时。</small></span><button id="inRules">选择工时表</button></div>'+
  '<p class="muted">仅支持 .xlsx。完整工作簿的记录与标准分别导入。先预览再确认，未列出的数据不会删除。确认时自动下载导入前的 JSON 备份。</p><div id="feedback" role="alert"></div></div>')
  if(page===2){$('wo').value=query;$('operation').value=recordOp;$('since').value=sinceDay;$('until').value=untilDay}
  $('kind').onchange=()=>$('limits').hidden=$('kind').selectedIndex>=2
  $('exportX').onclick=()=>run(exportBook)
  $('inLogs').onclick=()=>pickX(false)
  $('inRules').onclick=()=>pickX(true)
 }
 async function run(fn){
  let el=$('feedback');el.textContent='正在处理…'
  let buttons=[...$('modal').querySelectorAll('button')];buttons.forEach(b=>b.disabled=true)
  try{need(window.ExcelJS,'Excel 组件加载失败，请刷新网页。');await fn();el.textContent=''}
  catch(e){el.textContent=e.message||'文件无法解析，请检查格式。'}
  finally{buttons.forEach(b=>b.disabled=false)}
 }
 const fill=color=>({type:'pattern',pattern:'solid',fgColor:{argb:'FF'+color}})
 function table(book,title,heads,widths,values,hint,hidden=[],color='195CB7'){
  let sh=book.addWorksheet(title,{views:[{state:'frozen',ySplit:3,xSplit:1}],properties:{tabColor:{argb:'FF'+color}}})
  widths.forEach((n,i)=>{let col=sh.getColumn(i+1);col.width=n;col.hidden=hidden.includes(i+1)})
  for(let j of [1,2]){
   sh.mergeCells(j,1,j,widths.length-hidden.length)
   let c=sh.getCell(j,1);c.value=j===1?'JobTrack    /    '+title+'      ·      '+today():hint
   c.font={name:'Microsoft YaHei',size:j===1?14:10,bold:j===1,color:{argb:j===1?'FFFFFFFF':'FF385471'}}
   c.fill=fill(j===1?'122F50':'E8F1FC');c.alignment={vertical:'middle',indent:1,wrapText:true}
   sh.getRow(j).height=j===1?32:38
  }
  let h=sh.addRow(heads);h.height=25
  h.eachCell(c=>{c.fill=fill(color);c.font={bold:true,color:{argb:'FFFFFFFF'},name:'Microsoft YaHei'};c.alignment={vertical:'middle',indent:1}})
  for(let a of values){
   let r=sh.addRow(a);r.height=32
   r.eachCell((c,i)=>{
    c.alignment={vertical:'middle',wrapText:true}
    if(r.number%2===0)c.fill=fill('F0F6FB')
    if(typeof c.value==='number')c.numFmt=Number.isInteger(c.value)?'0':'0.00##'
    if(typeof c.value==='string'&&c.value.length>widths[i-1]/2)r.height=Math.min(160,Math.max(r.height,17*Math.ceil(c.value.length*2/widths[i-1])))
   })
  }
  sh.autoFilter={from:{row:3,column:1},to:{row:Math.max(4,values.length+3),column:heads.length}}
  return sh
 }
 function list(sh,col,a){sh.dataValidations.add(col+'4:'+col+'2003',{type:'list',allowBlank:true,showErrorMessage:true,error:'请使用下拉选项',formulae:['"'+a.join(',')+'"']})}
 async function exportBook(){
  let b=new ExcelJS.Workbook(),kind=$('kind').selectedIndex,title=$('kind').value,from=$('since').value,to=$('until').value,op=$('operation').value
  let logs=[]
  if(kind<2){
   need(!from||!to||from<=to,'起始日期不能晚于结束日期')
   logs=db.logs.filter(x=>(!from||x.date>=from)&&(!to||x.date<=to)&&recordText(x).includes($('wo').value.trim().toLowerCase())&&(!$('worker').value||team.shares(x).some(a=>a.id===$('worker').value))&&recordMatches(x,op,$('xPlace').value,$('xType').value))
  }
  if(kind!==2){
   let sh=table(b,'生产记录',lh,[17,13,18,15,14,17,12,14,14,32,26,28,48,15,16,40,24,40,22,40],logs.map(x=>[...logRow(x),x.sourceScope||x.items.map(scopeText).join(' / '),+rates(x).toFixed(4),+hours(x).toFixed(4),x.id,stamp(x),x.sourceId||'',x.reason||'',x.returnOf||'']),
   '返厂请在网站原发货记录上登记。接收 H 列填工厂，单纯入库时 D、J、K 列留空。发货 H 列填工厂，I 列选通用或哈物流，J、K 列留空，发货不计工时。操作员须在名单内，单人可填姓名，多人填 姓名:10;姓名:8。新增请用空行。工作范围编号见标准表，多项用分号分隔。M–O 列为导出快照，导入时自动重算。',[16,17,18,20])
   for(let [c,a] of [['B',[types[0],types[1],types[3]]],['D',opNames],['H',places],['I',places]])list(sh,c,a)
   for(let c of ['A','C','K'])sh.getColumn(c).numFmt='@'
   if(kind<2){
    let people=new Map(),labels=workerNames()
    for(let x of logs)for(let person of team.shares(x)){
     if($('worker').value&&person.id!==$('worker').value)continue
     let a=people.get(person.id)||[];a.push({...scopeFor(x,op),alloc:[person],qty:person.qty});people.set(person.id,a)
    }
    table(b,'员工工时',['操作员','记录数','加工分配量','拆解工时','打磨工时','打砂工时','总工时'],[23,16,17,19,19,19,19],[...people].map(([id,a])=>[labels.get(id),a.length,sum(a,x=>x.items.length?x.qty:0),...opNames.map(o=>sum(a,x=>sum(x.items.filter(v=>v.op===o),v=>v.rate*x.qty))),sum(a,hours)]),'按本次导出的生产记录汇总，单位为小时。合计 '+fmt(sum([...people.values()].flat(),hours))+' 小时。',[],'087C73')
   }
  }
  if(kind===0){
   let s=stock(db.logs)
   for(let place of places){
    let a=s.filter(x=>x.place===place)
    table(b,place+'库存',['工作号','型号','部件','现存地','实存数量'],[22,16,22,18,16],a.map(x=>[x.job,x.model,x.part,x.place,x.qty]),('按工作号去重，共 '+jobCount(a)+' 件。')+'实存数量合计 '+sum(a,x=>x.qty)+'。此表仅供查看，库存调整请导入生产记录。',[],'087C73')
   }
  }
  for(let o of opNames){
   let sh=table(b,o+'工时标准',rh,[12,17,20,16,58,17,34,40,22],db.rules.filter(x=>x.op===o).map(x=>[...ruleRow(x),x.id,stamp(x)]),'标准编号用于引用已有项目，请勿修改。新增请留空编号，导入后重新导出即可查看新编号。打砂数量留空表示按实填，单件工时留空表示待核，暂不计费。',[9],'5156A5')
   sh.getColumn('B').numFmt='@';sh.getColumn('C').numFmt='@';list(sh,'A',[o])
  }
  let data=await b.xlsx.writeBuffer()
  download('JobTrack-'+title+'-'+today()+'.xlsx',data)
 }
 function pickX(isRule){
  let f=document.createElement('input');f.type='file';f.accept='.xlsx';f.multiple=isRule
  f.onchange=()=>{if(f.files.length)run(()=>preview([...f.files],isRule))}
  f.click()
 }
 function value(cell){
  let v=cell.value
  if(v===null||v===undefined)return ''
  if(v instanceof Date)return v.toISOString().slice(0,10)
  if(v.richText)return v.richText.map(t=>t.text).join('').trim()
  need(typeof v==='number'||typeof v==='string','第 '+cell.col+' 列含公式、链接或错误值，请粘贴为普通值')
  return String(v).trim()
 }
 function dateOf(s){
  let m=s.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/)
  need(m,'日期请填写为 YYYY-MM-DD')
  let d=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0')
  need(!isNaN(Date.parse(d))&&new Date(d).toISOString().startsWith(d),'日期无效')
  return d
 }
 function quantity(v){
  need(/^\d+$/.test(v)&&+v>0&&Number.isSafeInteger(+v),'数量须为正整数')
  return +v
 }
 function checkZip(buf){
  let v=new DataView(buf),i=v.byteLength-22
  for(;i>=Math.max(0,v.byteLength-65557)&&v.getUint32(i,true)!==0x06054b50;i--){}
  need(i>=0&&v.getUint32(i,true)===0x06054b50,'不是有效的 .xlsx 文件')
  let count=v.getUint16(i+10,true),j=v.getUint32(i+16,true),total=0
  need(count>0&&count<=500,'文件结构过大')
  for(let n=0;n<count;n++){
   need(j+46<=i&&v.getUint32(j,true)===0x02014b50,'压缩目录不完整')
   total+=v.getUint32(j+24,true);j+=46+v.getUint16(j+28,true)+v.getUint16(j+30,true)+v.getUint16(j+32,true)
  }
  need(total<=50000000,'工作簿解压后超过 50 MB，请拆分')
 }
 const ruleKey=x=>json([x.op,x.model,x.part,x.scope,x.qty])
 const description=x=>x.items?[x.date,x.type,x.job,x.op,x.model,x.part,x.qty,x.place,x.dest,x.reason,team.encode(x),x.items.map(y=>y.id).join(';'),x.note].filter(Boolean).join(' · '):[x.op,x.model,x.part,x.qty,x.scope,unitText(x),x.note].filter(Boolean).join(' · ')
 async function preview(files,isRule){
  need(files.length<=(isRule?3:1),'请选择一份记录表或最多三份标准表')
  need(!drafts.flat().some(used),'请先保存或清空各录入页的草稿，再导入 Excel。')
  let base=db,source=isRule?base.rules:base.logs,fields=isRule?ruleRow:logKey,byId=new Map(source.map(x=>[x.id,x])),next=new Map(byId)
  let existing=new Map(source.map(x=>[isRule?ruleKey(x):json(logKey(x)),x])),seen=new Set(),warnings=[],errors=[],changes=[],unchanged=0,ignored=0
  let standardById=new Map(base.rules.map(x=>[x.id,x]))
  function add(x,id,rev,loc,legacy,preferred){
   let key=isRule?ruleKey(x):json(logKey(x))
   let old=id?byId.get(id):existing.get(key)
   if(legacy&&!old&&preferred&&byId.has(preferred)){
    const before=byId.get(preferred)
    if(before.op===x.op&&before.model===x.model&&before.part===x.part&&before.scope===x.scope)old=before
   }
   if(id&&!old){
    need(!byId.size,'编号不存在或已被撤销，请用最新导出表核对')
    need(!existing.has(key),'相同内容已有不同编号')
   }
   if(old&&isRule)need(old.op===x.op,'标准编号与工序不符')
   if(!id&&!isRule&&old){ignored++;return}
   let marker=id||old?.id||key
   need(!seen.has(marker),'同一编号或相同的新行在文件中重复')
   seen.add(marker)
   if(old&&same(fields(old),fields(x))){unchanged++;return}
   if(old&&id)need(stamp(old)===rev,'这条数据在导出后已被修改，请重新导出')
   if(old&&isRule&&!legacy&&!id)need(false,'已有标准需保留标准编号，请重新导出')
   if(isRule&&!old&&!id&&legacy){
    let similar=source.filter(t=>t.model===x.model&&t.part===x.part&&t.op===x.op&&t.scope===x.scope)
    if(similar.length)need(false,'相同工作范围已有其他标准数量。请在网站导出的标准表中保留编号修改，或留空编号新增。')
   }
   x.id=old?.id||id||(preferred&&!next.has(preferred)&&preferred)||(isRule?(x.op==='拆解'?'D':x.op==='打砂'?'S':'G')+crypto.randomUUID().slice(0,8):crypto.randomUUID())
   next.set(x.id,x)
   changes.push({loc,old,x})
  }
  function processLog(a,loc){
   let [date,type,job,op,model,part,q,place,dest,name,ids,note,,,,id,rev]=a
   let old=id?byId.get(id):null
   need(!rev||id,'记录编号缺失，请重新导出或用空白行新增')
   need(job&&model&&part&&(name||type==='发货'||type==='返厂'||type==='接收'&&!ids),'缺少工作号、型号、部件或操作员')
   if(type==='接收'||type==='发货'){
    if(type==='发货'&&!dest&&destinations.includes(place)&&old?.type!=='发货'){dest=place;place='工厂'}
    place=place||'工厂'
   }
   need(types.includes(type)&&places.includes(place),'类型或现存地无效')
   const priorRoute=old&&old.type===type&&old.place===place&&logRow(old)[8]===dest
   if(type==='发货'){
    need(priorRoute||place==='工厂'&&destinations.includes(dest),'发货须从工厂发往通用或哈物流')
   }else if(type==='转移'){
    need(priorRoute&&old.qty===quantity(q)&&old.job===job&&old.model===model&&old.part===part&&old.date===dateOf(date),'已停用转移，历史调拨请使用原台账或 JSON 备份恢复')
   }else if(type==='返厂'){
    need(dest==='工厂'&&destinations.includes(place)&&a[19]&&a[18],'请从原发货单登记返厂，保留关联发货编号和原因')
    need(!old||old.returnOf===a[19],'不可更换关联发货单')
    need(!!name===!!ids,'返厂加工需同时填写操作员及范围编号')
   }else{
    need(!dest,'接收和记工请留空转入地')
    need(type!=='接收'||place==='工厂'||priorRoute,'接收地点固定为工厂')
   }
   let codes=ids?ids.split(/[;；,，、\n]+/).map(v=>v.trim()).filter(Boolean):[]
   need(unique(codes).length===codes.length,'工作范围编号重复')
   let x={date:dateOf(date),type,job,op,model,part,qty:quantity(q),place,dest,name,note,items:[]}
   if(type==='返厂'){x.reason=a[18];x.returnOf=a[19]}
   if(type==='发货'&&dest)x.shipTo=dest
   let historical=old&&historyOp(old)===op&&old.model===model&&old.part===part
   need(historical||(['接收','发货','返厂'].includes(type)&&!name&&!codes.length&&(!op||op==='—'))||opNames.includes(op)&&matches(x).length,'工序、型号和部件不匹配，请先导入对应工时标准')
   need(type!=='记工'||codes.length,'记工必须填写工作范围编号')
   x.items=codes.map(code=>{
    let v=historical&&old.items.find(y=>y.id===code)
    if(v)return v
    v=standardById.get(code)
    need(v&&v.op===op&&v.model===model&&v.part===part,'工作范围编号 '+code+' 无效或不匹配')
    return v
   })
   need(!x.items.some((u,i)=>x.items.slice(0,i).some(v=>v.op===u.op&&v.scope===u.scope&&v.qty!==u.qty)),'同一工作范围不同数量标准须分行记录')
   if(old&&!old.op&&historical)delete x.op
   if(type==='发货'){
    if(old&&old.type==='发货'&&(old.name||old.items.length)){
     need(name===old.name||name===team.encode(old),'旧发货记录的人员信息不可变更')
     need(ids===logRow(old)[10]&&x.qty===old.qty&&historical,'旧发货记录的工时信息不可变更')
     x.name=old.name;if(old.alloc)x.alloc=old.alloc
    }else{
     need(!name&&!codes.length,'发货不填操作员和工作范围编号')
     if(old?.sourceId||a[17]){
      need(!old||!a[17]||a[17]===old.sourceId,'关联入库编号不可更改')
      x.sourceId=old?.sourceId||a[17]
      x.sourceScope=old?.sourceScope||a[12]||''
     }
    }
   }else if(name||type==='记工')team.decode(x,name,old)
   add(x,id,rev,loc,false)
  }
  for(let file of files){
   need(/\.xlsx$/i.test(file.name)&&file.size<=10000000,'仅支持 10 MB 以内的 .xlsx')
   let buf=await file.arrayBuffer();checkZip(buf)
   let book=new ExcelJS.Workbook()
   await book.xlsx.load(buf,{ignoreNodes:['dataValidations','conditionalFormatting','drawing','picture','extLst']})
   let found=false
   const main=isRule&&book.getWorksheet('总表')
   if(main){
    const rows=[]
    need(main.rowCount<=10000,'总表行数过多')
    for(let i=1;i<=main.rowCount;i++){
     const row=Array.from({length:7},(_,j)=>value(main.getCell(i,j+1)))
     if(/^\d+、/.test(row[0]))break
     rows.push(row)
    }
    need(rows[0]?.slice(0,6).join('')==='部件型号涂层种类工作范围套工时件工时','打砂总表表头不匹配')
    const parsed=sandRules(rows)
    for(const x of parsed.list){
     const prior=byId.get(x.id)
     if(prior&&prior.op==='打砂'&&prior.model===x.model&&prior.part===x.part&&prior.scope===x.scope&&x.rate===null&&prior.rate!==null){unchanged++;continue}
     add(x,'','','总表 '+x.id.split('-')[1]+' 行',true,x.id)
    }
    if(parsed.lost.length)warnings.push('未关联的工时行 '+parsed.lost.join('、')+'，未导入')
    warnings.push('打砂工作范围 '+parsed.list.length+' 项，原表待核 '+parsed.list.filter(x=>x.rate===null).length+' 项。仅解析总表。')
    continue
   }
   for(let sh of book.worksheets){
    let read=(i,n)=>Array.from({length:n},(_,k)=>value(sh.getCell(i,k+1)))
    let op=opNames.find(o=>sh.name===o+'工时标准'),legacy=false
    if(isRule){
     if(!op){
      let h=read(2,6).map(v=>v.replace(/\s/g,''))
      if(h[0]!=='序号')continue
      if(h[3]==='工作范围'&&h[4]==='工时')op='打磨'
      else if(h[3]==='数量'&&h[4]==='工作范围'&&h[5]==='每只工时')op='拆解'
      else continue
      legacy=true
     }else need(same(read(3,rh.length),rh),sh.name+' 表头或隐藏列被修改，请重新下载模板')
    }else{
     if(sh.name!=='生产记录')continue
     need(same(read(3,17),lh.slice(0,17)),'生产记录表头或隐藏列被修改，请重新下载模板')
    }
    found=true
    need(sh.rowCount<=50003,'每张表最多 5 万行，请分批处理')
    for(let i=legacy?3:4;i<=sh.rowCount;i++){
     let loc=sh.name+' 第 '+i+' 行'
     try{
      let a=read(i,legacy?8:isRule?rh.length:lh.length)
      if(!a.some(Boolean))continue
      if(!isRule){processLog(a,loc);continue}
      let originalId=legacy&&/^\d+$/.test(a[0])?(op==='打磨'?'G':'D')+a[0]:''
      if(legacy)a=op==='打磨'?[op,a[1],a[2],a[5],a[3],a[4],a[6],'','']:[op,a[1],a[2],a[3],a[4],a[5],[a[6],a[7]].filter(Boolean).join(' '),'','']
      let [o,model,part,q,scope,rate,note,id,rev]=a
      need(!rev||id,'标准编号缺失，请重新导出或用空白行新增')
      need(o===op&&model&&part&&scope,'工序错误或缺少型号、部件、工作范围')
      need(op==='打砂'&&!rate||/^\d+(\.\d{1,4})?$/.test(rate)&&Number.isFinite(+rate),'单件工时须为非负数字，最多 4 位小数')
      add({op,model,part,qty:op==='打砂'&&!q?null:quantity(q),scope,rate:rate===''?null:+rate,note},id,rev,loc,legacy,originalId)
     }catch(e){errors.push(loc+' · '+e.message)}
    }
   }
   need(found,file.name+' 未找到对应工作表，请检查导入类型和模板')
  }
  let records=[...next.values()]
  if(isRule&&unique(records.map(ruleKey)).length!==records.length)errors.push('工时标准重复，请核对相同工序、型号、部件、工作范围和标准数量的记录')
  if(!isRule)records.sort((a,b)=>a.date.localeCompare(b.date))
  let candidate=isRule?{...base,rules:records}:{...base,logs:records}
  let limitError=team.guard(candidate);if(limitError)errors.push(limitError)
  let balance=''
  try{balance='工厂库存 '+factoryCount(stock(base.logs))+' → '+factoryCount(stock(candidate.logs))+' 件'}catch(e){errors.push(e.message)}
  let modified=changes.filter(c=>c.old).length
  let allowed=!errors.length&&changes.length
  pop('核对'+(isRule?'工时标准':'生产记录'),'<div class="xl"><p class="muted">'+(cloud?'共享台账':'本机试用')+' · '+balance+'</p>'+
  '<p><b>新增 '+(changes.length-modified)+'　修改 '+modified+'　不变 '+unchanged+'　异常 '+errors.length+'</b></p>'+
  warnings.map(t=>'<p class="warning">'+esc(t)+'</p>').join('')+(ignored?'<p>已跳过 '+ignored+' 条与现有记录相同的无编号行。</p>':'')+
  '<div class="diff">'+errors.map(s=>'<p class="warning">'+esc(s)+'</p>').join('')+
  changes.map(({loc,old,x})=>'<div class="line"><span><b>'+esc(loc)+' · '+(old?'修改':'新增')+'</b>'+(old?'<small>原　'+esc(description(old))+'</small>':'')+'<br>'+esc(description(x))+'</span></div>').join('')+'</div>'+
  '<p class="muted">'+(errors.length?'整批尚未导入，请修正异常后重新选择文件。':allowed?'保留其他记录和历史工时。确认后会下载备份并写入当前台账。':'没有需要写入的变更。')+'</p>'+
  '<div class="row"><button id="backX">返回</button><button class="primary" id="applyX" '+(allowed?'':'disabled')+'>确认导入</button></div></div>')
  $('backX').onclick=menu
  $('applyX').onclick=async()=>{
   if(!allowed||base!==db||busy)return
   $('applyX').disabled=true
   download('JobTrack-导入前-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json',json(base))
   if(await save(candidate)){closePop();go(isRule?3:2);toast('导入成功，已更新 '+changes.length+' 条')}
   else{closePop();toast('未确认保存，请先同步再核对')}
  }
 }
 return {menu}
})()

