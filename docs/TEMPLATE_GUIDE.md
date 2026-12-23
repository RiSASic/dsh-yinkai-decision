# Yinkai决策文书模板指南

在「Yinkai决策设置 → 规程与文书」选择 HTML 或 MD，下载对应的内置模板。用 UTF-8 文本编辑器修改，上传后会先做语法校验，再保存到本机设置。两种格式分别保存，可随时恢复内置文件。预览采用模拟数据。归档页导出时使用实际记录与当前文书设置。模板中如保留完整 blocks，第三部分会含揭封预判，请按私人资料保管。

## 模板文件与语法

- templates/default-dossier.html 是 A4 打印模板。浏览器中按 Ctrl+P 或使用打印按钮，可保存为 PDF。
- templates/default-dossier.md 是 Markdown 模板。表格采用 GFM 语法。
- 用 {{title}} 输出纯文本。HTML 自动转义，Markdown 转义特殊字符。换行转为换行标签。不能在样式或标签属性内插值。
- 用 {{#if adopted}}已采纳{{/if}} 按真值显示。暂缓内容单独使用 deferred。没有 else、函数调用、动态属性路径或脚本。
- 用 {{#each evidence}}[{{id}}] {{source}}{{/each}} 遍历，循环内可使用当前行属性与外层变量。同名行属性优先。缺省值留空。块必须正确嵌套，最多八层，模板上限十万字符。
- HTML 仅允许 html、head、body、title、main、header、footer、article、section、div、span、h1 到 h6、p、strong、b、em、i、ul、ol、li、hr、br、table、thead、tbody、tr、th、td、pre、small、blockquote、style 及固定的 UTF-8 声明。静态属性仅限双引号的 class、id、lang。禁止脚本、内联事件、外部资源、CSS 导入和 URL。Markdown 禁止原生 HTML 和图片。

## 变量表

| 范围 | 名称 | 内容 |
| --- | --- | --- |
| 文头 | heading, number, date, tier, stamp, mode | 抬头、文号、归档日期、档位、状态印章、会议模式 |
| 身份 | user, moderator, researcher, member, group, signature | 个人显示名、主持称谓、调研称谓、席位称谓、集体称谓、署名 |
| 正文 | title, facts, constraints, resolution, decision | 议题、公开事实、价值约束、决议或阻塞项、现实执行决定 |
| 条件 | adopted, deferred | 通过（含反否决锁定）、暂缓 |
| 开关 | cost, discussion, review | 展示模型与费用、摘录讨论、附复盘表 |
| evidence | id, source, excerpt, limitations | 每份证据的编号、来源、摘录、局限。材料来自外部时应始终标注来源 |
| risks | level, reason | 风险分级与说明 |
| advisors | alias, name, model | 代号、顾问名、实际表决模型。关闭费用明细时模型为空 |
| blocks | section, part, sub, paragraph, table, footer, value | 已按开关和决议生成的三合一内容块。前六项为类型标记，value 为文本。section 是首部分标题，part 是后续部分标题 |
| table 类型块中的 rows | key, value | 每行的项目与内容 |

## 简洁版示例

```html
<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<style>@page{size:A4;margin:24mm}body{font:12pt/1.7 serif}h1{color:#23456a}</style></head>
<body><h1>{{heading}} · {{title}}</h1><p>{{number}}　{{date}}　{{stamp}}</p>
{{#if adopted}}<h2>执行范围</h2>{{/if}}
{{#if deferred}}<h2>重启条件</h2>{{/if}}
<p>{{resolution}}</p>
{{#each risks}}<p>{{level}}　{{reason}}</p>{{/each}}
<footer>{{decision}}　{{signature}}</footer></body></html>
```

```md
# {{title}}

{{number}} · {{stamp}}

{{#each advisors}}
- {{alias}} {{name}} {{#if cost}}{{model}}{{/if}}
{{/each}}

{{resolution}}

{{decision}} — {{signature}}
```

## GitHub 维护

将 templates 和 docs 一起纳入版本控制。建议创建独立分支，以模拟会议比较 HTML 打印分页与 Markdown 表格，再提交合并请求。发布时标记兼容的插件版本。可从 GitHub 下载原始文件后在设置页导入。插件不会执行远程模板或自动下载仓库内容。切勿上传 settings.json、个人片段、会话数据库、密钥、真实导出文书或原始日志。
