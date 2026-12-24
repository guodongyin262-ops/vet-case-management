# 犬心血管与肾脏研究病例管理系统（第一版）

## 已实现的页面
- 登录/注册（Supabase Auth）
- 实验总览：病例总数、完整病例、缺失病例、待审核数量、分期分布
- 病例档案：按上传的《心血管与肾脏临床检查记录表.xlsx》字段建档、检索、资料完成度检查
- 随访记录：日期、分期、随访摘要
- 带教审核：审核状态、待补充项目、指导意见

病例检查项目按 Excel 中的指标录入，包括 Cr、BUN、SDMA、NT-proBNP、心率、杂音评级、VHS、左心超声、右心超声、肾脏结构、左右肾内动脉 PSV/EDV/RI/PI、左右肾内静脉 VII/RVSI/IRVF、Cys-C。
注意：Excel 中的“参考范围”仅作为原表信息保留在设计依据中；网站第一版不自动判断临床异常，以免把不同体型、设备和文献参考范围误当成统一诊断阈值。

## 权限设计
- researcher（研究录入者）：新增、编辑病例和随访。
- teacher（带教老师）：查看病例与随访、填写审核状态和指导意见；不应修改检查数据。
- admin（管理员）：账号角色管理及研究数据管理。

## 部署步骤（Cloudflare Pages + Supabase）

### 1. 创建 Supabase 项目
在 Supabase 项目中打开 SQL Editor，把 `supabase_schema.sql` 全部复制执行。
在 Authentication -> Providers 中启用 Email 登录。

### 2. 配置网页连接
打开 `app.js`，修改最上方两行：
- `SUPABASE_URL`：Supabase Project URL
- `SUPABASE_ANON_KEY`：Supabase anon/public publishable key

只能使用 anon/publishable key。**绝对不要使用 service_role/secret key**。

### 3. 首次账号和角色
1. 部署网站后，使用你的邮箱注册。
2. 在 Supabase -> Authentication -> Users 找到该用户 UUID。
3. 在 Table Editor -> profiles 新增一行：`id` 填 UUID，`email` 填邮箱，`role` 填 `admin`，`display_name` 填显示名称。
4. 带教老师打开网站注册自己的账号；你在 `profiles` 表中新增其 UUID，role 填 `teacher`。
5. 你自己的日常病例录入账号可设为 `researcher`；管理员账号也可直接录入。

> 当前版本采用“同一研究项目共享病例库”的方式：登录成员都能查看病例；录入者可编辑检查数据；老师通过审核入口写审核意见。病例含宠主联系方式，实际使用时建议只录入研究必要信息，优先使用病例编号，限制账号发放范围。

### 4. Cloudflare Pages 部署
1. 解压本项目文件夹。
2. 将文件上传到 GitHub 仓库（根目录应直接看到 `index.html`、`app.js`、`style.css`）。
3. Cloudflare Dashboard -> Workers & Pages -> Create -> Pages -> Connect to Git。
4. 选择仓库，Framework preset 选 `None`，Build command 留空，Build output directory 填 `/` 或项目根目录（按控制台提示）。
5. 部署成功后，将生成的网址发给老师。

### 5. 本地预览
可直接双击 `index.html` 预览界面；但登录和数据库功能必须先配置 Supabase，建议通过本地静态服务器或 Cloudflare Pages 访问。

## 当前版本边界 / 下一步
- 第一版以病例录入、缺失项统计和带教审核为核心。
- 还未加入 Excel 批量导入、病例附件上传、数据变更日志、复杂统计图表及导出。
- 完整度按当前表格的 43 个数据字段计算；空白字段会被列为待补充。若某项对个别病例不适用，后续应增加“不适用”选项，避免误计缺失。
- 教师审核应通过 `teacher_review` 数据库函数实现。部署后需将前端 `saveReview()` 中的 update 调用改为 RPC 调用（见下方说明）。

### 教师审核前端安全补丁
在 `app.js` 中找到 `saveReview()` 函数，将其中的数据库更新语句：
`const {error}=await db.from("cases").update({review_status:status,review_note:note}).eq("id",reviewingCase.id);`
替换为：
`const {error}=await db.rpc("teacher_review",{p_case_id:reviewingCase.id,p_status:status,p_note:note});`

这是为了确保 teacher 角色只能更新审核字段，不能通过网页接口修改检查数据。
