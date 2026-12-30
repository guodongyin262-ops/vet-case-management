// 配置：填入 Supabase 项目 URL 与 anon/publishable key（绝不能填 service_role key）
const SUPABASE_URL = "https://jrlkwtrphdnsndxtipjm.supabase.co/";
const SUPABASE_ANON_KEY = "sb_publishable_9V0b9S-hgq_jQnAqeMuNIg_Ypb3QKXv";
const configured = SUPABASE_URL.startsWith("https://") && !SUPABASE_URL.includes("在此填入");
const db = configured ? window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY) : null;
const $ = id => document.getElementById(id);
let currentUser=null, profile=null, cases=[], followups=[], editingCase=null, editingFollow=null, reviewingCase=null;
const sections = [
 ["病患信息", [["name","动物昵称"],["sex","性别"],["medical_no","病历号"],["case_no","病例编号"],["neutered","绝育情况"],["weight","体重（kg）"],["breed","品种"],["age","年龄（岁）"],["owner_name","主人姓名"],["owner_phone","联系方式"],["stage","ACVIM 分期"],["exam_date","检查日期"],["recorder","记录医师"]]],
 ["生化指标", [["cr","肌酐 Cr（μmol/L）"],["bun","尿素氮 BUN（mmol/L）"],["sdma","SDMA（μg/dL）"],["ntprobnp","NT-proBNP（pmol/L）"],["cysc","血清胱抑素-C Cys-C（mg/L）"]]],
 ["心内杂音", [["heart_rate","心率（次/分）"],["murmur_grade","杂音强度评级（I–VI）"]]],
 ["放射学", [["vhs","椎心率评分 VHS"]]],
 ["左心超声", [["lad","LAd（mm）"],["ao","Ao（mm）"],["la_ao","LA/Ao"],["lved","LVED（mm）"],["lveddn","LVIDDN（自动计算）"],["lvfs","LVFS（%）"],["e_wave","E（二尖瓣 E 峰，m/s）"],["epss","EPSS（mm）"],["mine","MINE 评分"]]],
 ["右心超声", [["tr","TR（三尖瓣反流速度，m/s）"],["rv_tei","RV Tei 指数"],["pa","PA 压力/血流速度"]]],
 ["左肾内动脉", [["l_psv","PSV（cm/s）"],["l_edv","EDV（cm/s）"],["l_ri","RI"]]],
 ["左肾内静脉", [["l_vii","VII"],["l_rvsi","RVSI"],["l_irvf","IRVF"]]],
 ["右肾内动脉", [["r_psv","PSV（cm/s）"],["r_edv","EDV（cm/s）"],["r_ri","RI"]]],
 ["右肾内静脉", [["r_vii","VII"],["r_rvsi","RVSI"],["r_irvf","IRVF"]]]
];
const requiredKeys = ["name","sex","medical_no","case_no","neutered","age","weight","breed","stage","exam_date","recorder","cr","bun","sdma","ntprobnp","cysc","vhs","lad","ao","la_ao","lved","lveddn","e_wave","epss","mine","rv_tei","pa","l_psv","l_edv","l_ri","l_vii","l_rvsi","l_irvf"];
const labels = Object.fromEntries(sections.flatMap(s=>s[1]).map(x=>[x[0],x[1]]));
const isEditor = () => profile && ["researcher","admin"].includes(profile.role);
function toast(t){$("toast").textContent=t;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2300)}
function val(v){return v===null||v===undefined?"":String(v)}
function completeness(c){const d=c.data||{};const done=requiredKeys.filter(k=>d[k]!==null&&d[k]!==undefined&&String(d[k]).trim()!=="").length;return {done,total:requiredKeys.length,pct:Math.round(done/requiredKeys.length*100),missing:requiredKeys.filter(k=>d[k]===null||d[k]===undefined||String(d[k]).trim()==="")}}
function stageName(s){return s||"未分期"}
async function init(){
 if(!configured){$("loginMsg").textContent="请先在 app.js 中配置 Supabase URL 和 anon/publishable key。";return}
 const {data:{session}}=await db.auth.getSession(); if(session) await enter(session.user);
}
async function enter(user){
 currentUser=user;
 const {data:p,error}=await db.from("profiles").select("*").eq("id",user.id).single();
 if(error||!p){
 $("loginMsg").textContent=error
 ? "读取角色失败："+error.message
 : "没有找到当前用户的角色记录";
 return;
}
 profile=p;$("loginView").classList.add("hidden");$("appView").classList.remove("hidden");
 $("userLabel").textContent=user.email;$("rolePill").textContent={admin:"管理员",researcher:"研究录入",teacher:"带教审核"}[p.role]||p.role;
 await refresh();
}
async function refresh(){
 const [a,b]=await Promise.all([db.from("cases").select("*").order("created_at",{ascending:false}),db.from("followups").select("*").order("followup_date",{ascending:false})]);
 if(a.error){toast(a.error.message);return} cases=a.data||[];followups=b.data||[];renderAll();
}
function renderAll(){renderDashboard();renderCases();renderFollowups();renderReviews()}
function renderDashboard(){
 const counts={};cases.forEach(c=>counts[stageName(c.data?.stage)]=(counts[stageName(c.data?.stage)]||0)+1);
 const complete=cases.filter(c=>completeness(c).pct===100).length;
 $("statTotal").textContent=cases.length;$("statComplete").textContent=complete;$("statMissing").textContent=cases.length-complete;
 $("statReview").textContent=cases.filter(c=>!c.review_status||c.review_status==="待审核"||c.review_status==="需补充").length;
 $("stageBars").innerHTML=["健康对照","B1","B2","C","D","未分期"].map(s=>`<div class="stage-item"><span>${s}</span><b>${counts[s]||0}</b></div>`).join("");
 const needs=cases.filter(c=>completeness(c).pct<100||c.review_status==="需补充").slice(0,6);
 $("attentionList").innerHTML=needs.length?needs.map(c=>{let q=completeness(c);return `<div class="attention"><span><b>${esc(c.data?.case_no||"未编号")}</b> · ${esc(c.data?.name||"未命名")}<br><small class="muted">缺少 ${q.missing.length} 项：${q.missing.slice(0,4).map(k=>labels[k]).join("、")}${q.missing.length>4?"…":""}</small></span><button class="secondary small" onclick="openCase('${c.id}')">查看</button></div>`}).join(""):"<p class='muted'>目前没有待处理病例。</p>";
}
function renderCases(){
 const term=($("caseSearch").value||"").toLowerCase(),st=$("stageFilter").value,status=$("statusFilter").value;
 const list=cases.filter(c=>{const d=c.data||{},q=completeness(c);return (!term||[d.case_no,d.name,d.medical_no].some(x=>String(x||"").toLowerCase().includes(term)))&&(!st||d.stage===st)&&(!status||(status==="complete"?q.pct===100:q.pct<100))});
 $("caseRows").innerHTML=list.map(c=>{const d=c.data||{},q=completeness(c);return `<tr><td>${esc(d.case_no||"—")}</td><td>${esc(d.name||"—")}</td><td>${esc(stageName(d.stage))}</td><td>${esc(d.exam_date||"—")}</td><td><div class="progress"><i style="width:${q.pct}%"></i></div><small>${q.done}/${q.total}（${q.pct}%）</small></td><td><span class="status ${c.review_status==="已审核"?"good":""}">${esc(c.review_status||"待审核")}</span></td><td><span class="link" onclick="openCase('${c.id}')">查看</span>${isEditor()?`　<span class="link" onclick="openCase('${c.id}')">编辑</span>`:""}</td></tr>`}).join("")||`<tr><td colspan="7" class="muted">暂无符合条件的病例</td></tr>`;
}
function renderFollowups(){
 $("followupList").innerHTML=followups.length?followups.map(f=>`<div class="attention"><span><b>${esc(f.case_no||"未编号")}</b> · ${esc(f.followup_date||"")}<br><small class="muted">${esc(f.summary||"无随访摘要")}</small></span><span>${esc(f.stage||"")}</span></div>`).join(""):"<p class='muted'>暂无随访记录。</p>";
}
function renderReviews(){
 $("reviewList").innerHTML=cases.map(c=>{const d=c.data||{},q=completeness(c);return `<article class="review-card"><h3>${esc(d.case_no||"未编号")} · ${esc(d.name||"未命名")} <span class="status ${c.review_status==="已审核"?"good":"review"}">${esc(c.review_status||"待审核")}</span></h3><p>分期：${esc(stageName(d.stage))}　|　资料完成度：${q.pct}%　|　缺失项目：${q.missing.length}</p><p>审核意见：${esc(c.review_note||"尚无审核意见")}</p><button class="secondary small" onclick="openReview('${c.id}')">填写审核意见</button> <button class="outline small" onclick="openCase('${c.id}')">查看档案</button></article>`}).join("")||"<p class='muted'>暂无病例。</p>";
}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function field(k,label,value=""){const marked=requiredKeys.includes(k)&&!["heart_rate","murmur_grade","lvfs","tr"].includes(k);return `<div class="field"><label>${label}${marked?" *":""}</label><input data-key="${k}" value="${esc(value)}" ${!isEditor()?"disabled":""}></div>`}
function openCase(id){
 if(!isEditor()&&profile.role!=="teacher"){toast("无权查看");return}
 editingCase=cases.find(c=>c.id===id)||null;const d=editingCase?.data||{};
 $("modalTitle").textContent=editingCase?`病例档案 · ${d.case_no||""}`:"新增病例";
 $("caseForm").innerHTML=sections.map(([title,items])=>`<div class="section-title">${title}</div><div class="${title==="病患信息"?"form-grid":"metric-grid"}">${items.map(([k,l])=>field(k,l,val(d[k]))).join("")}</div>`).join("");
 $("saveCaseBtn").classList.toggle("hidden",!isEditor());$("deleteCaseBtn").classList.toggle("hidden",!isEditor()||!editingCase);$("caseFormMsg").textContent="";$("caseModal").classList.remove("hidden");const updateLviddn=()=>{const w=Number($("caseForm").querySelector("[data-key=weight]")?.value),lv=Number($("caseForm").querySelector("[data-key=lved]")?.value),out=$("caseForm").querySelector("[data-key=lveddn]");if(!out)return;if(w>0&&lv>0)out.value=((lv/10)/Math.pow(w,0.294)).toFixed(3);else out.value="";};$("caseForm").querySelectorAll("[data-key=weight],[data-key=lved]").forEach(el=>el.addEventListener("input",updateLviddn));const lviddnInput=$("caseForm").querySelector("[data-key=lveddn]");if(lviddnInput)lviddnInput.readOnly=true;updateLviddn();
}
async function saveCase(){
 if(!isEditor())return;
 const data={...(editingCase?.data||{})};$("caseForm").querySelectorAll("[data-key]").forEach(el=>data[el.dataset.key]=el.value.trim());const w=Number(data.weight),lv=Number(data.lved);if(w>0&&lv>0)data.lveddn=((lv/10)/Math.pow(w,0.294)).toFixed(3);
 if(!data.case_no){$("caseFormMsg").textContent="请填写病例编号。";return}
 const payload={data,review_status:editingCase?.review_status||"待审核"};
 const result=editingCase?await db.from("cases").update(payload).eq("id",editingCase.id):await db.from("cases").insert(payload);
 if(result.error){$("caseFormMsg").textContent=result.error.message;return}
 $("caseModal").classList.add("hidden");toast("病例已保存");await refresh();
}
async function deleteCase(){if(!isEditor()||!editingCase)return;if(!confirm("确定删除该病例吗？关联随访记录也会删除，此操作不可撤销。"))return;const {error}=await db.from("cases").delete().eq("id",editingCase.id);if(error){$("caseFormMsg").textContent="删除失败："+error.message+"。请检查数据库 DELETE 权限。";return}$("caseModal").classList.add("hidden");toast("病例已删除");await refresh()}
function openReview(id){
 reviewingCase=cases.find(c=>c.id===id);if(!reviewingCase)return;
 $("reviewForm").innerHTML=`<p><b>${esc(reviewingCase.data?.case_no||"")}</b> · ${esc(reviewingCase.data?.name||"")}</p><div class="field"><label>审核状态</label><select id="reviewStatus"><option>待审核</option><option>已审核</option><option>需补充</option></select></div><div class="field" style="margin-top:12px"><label>带教意见 / 待补充项目</label><textarea id="reviewNote" placeholder="请填写具体缺失数据、检查建议或修改意见">${esc(reviewingCase.review_note||"")}</textarea></div>`;
 $("reviewStatus").value=reviewingCase.review_status||"待审核";$("reviewModal").classList.remove("hidden");
}
async function saveReview(){
 const status=$("reviewStatus").value,note=$("reviewNote").value;
 const {error}=await db.rpc("teacher_review",{p_case_id:reviewingCase.id,p_status:status,p_note:note});
 if(error){$("reviewMsg").textContent=error.message;return}
 $("reviewModal").classList.add("hidden");toast("审核意见已提交");await refresh();
}
function openFollow(){
 $("followForm").innerHTML=`<div class="field"><label>选择病例</label><select id="fCase">${cases.map(c=>`<option value="${c.id}">${esc(c.data?.case_no||"")} · ${esc(c.data?.name||"")}</option>`).join("")}</select></div><div class="field" style="margin-top:10px"><label>随访日期</label><input id="fDate" type="date"></div><div class="field" style="margin-top:10px"><label>当前分期</label><select id="fStage"><option>健康对照</option><option>B1</option><option>B2</option><option>C</option><option>D</option></select></div><div class="field" style="margin-top:10px"><label>随访摘要 / 病情变化 / 治疗及结局</label><textarea id="fSummary"></textarea></div>`;
 $("followModal").classList.remove("hidden");
}
async function saveFollow(){
 if(!isEditor())return;const c=cases.find(x=>x.id===$("fCase").value);if(!c)return;
 const {error}=await db.from("followups").insert({case_id:c.id,case_no:c.data?.case_no,followup_date:$("fDate").value,stage:$("fStage").value,summary:$("fSummary").value});
 if(error){$("followMsg").textContent=error.message;return}
 $("followModal").classList.add("hidden");toast("随访已保存");await refresh();
}
document.querySelectorAll(".nav").forEach(b=>b.onclick=()=>{document.querySelectorAll(".nav").forEach(x=>x.classList.remove("active"));b.classList.add("active");document.querySelectorAll(".page").forEach(x=>x.classList.add("hidden"));$(b.dataset.page+"Page").classList.remove("hidden");if(b.dataset.page==="analysis")renderAnalysis()});
$("loginBtn").onclick=async()=>{if(!db)return;const {data,error}=await db.auth.signInWithPassword({email:$("email").value,password:$("password").value});$("loginMsg").textContent=error?.message||"";if(data?.user)await enter(data.user)};
$("signupBtn").onclick=async()=>{if(!db)return;const {error}=await db.auth.signUp({email:$("email").value,password:$("password").value});$("loginMsg").textContent=error?.message||"注册成功。请按项目设置完成邮箱验证，再由管理员分配角色。"};
$("logoutBtn").onclick=async()=>{await db.auth.signOut();location.reload()};
$("newCaseBtn").onclick=$("newCaseTop").onclick=()=>{editingCase=null;openCase("new")};
$("saveCaseBtn").onclick=saveCase;$("deleteCaseBtn").onclick=deleteCase;$("saveReviewBtn").onclick=saveReview;$("newFollowupBtn").onclick=openFollow;$("saveFollowBtn").onclick=saveFollow;
$("caseSearch").oninput=renderCases;$("stageFilter").onchange=renderCases;$("statusFilter").onchange=renderCases;
document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>$(b.dataset.close).classList.add("hidden"));
window.openCase=openCase;window.openReview=openReview;
init();
function renderAnalysis(){const key=$("analysisMetric")?.value;if(!key)return;const gs=["健康对照","B1","B2","C","D"];const rows=gs.map(g=>{const a=cases.filter(c=>c.data?.stage===g).map(c=>Number(c.data?.[key])).filter(Number.isFinite);const m=a.length?a.reduce((s,x)=>s+x,0)/a.length:0;const sd=a.length>1?Math.sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/(a.length-1)):null;return "<tr><td>"+g+"</td><td>"+a.length+"</td><td>"+(a.length?m.toFixed(3):"—")+"</td><td>"+(sd===null?"—":sd.toFixed(3))+"</td></tr>"}).join("");$("analysisResults").innerHTML="<p>按 ACVIM 分期汇总；缺失值不参与计算。</p><div class=table-wrap><table><thead><tr><th>组别</th><th>n</th><th>均值</th><th>标准差</th></tr></thead><tbody>"+rows+"</tbody></table></div><p class=muted>此版为描述性组内统计，组间显著性检验与事后比较需在核对统计方案后加入。</p>"}
window.renderAnalysis=renderAnalysis;
