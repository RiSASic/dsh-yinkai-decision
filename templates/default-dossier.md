# {{heading}} · 决策文书

{{number}}　归档日期 {{date}}　会议级别 {{tier}}　{{mode}}　**{{stamp}}**

---
{{#each blocks}}
{{#if section}}## {{value}}{{/if}}{{#if part}}## {{value}}{{/if}}{{#if sub}}### {{value}}{{/if}}{{#if paragraph}}{{value}}{{/if}}{{#if footer}}{{value}}{{/if}}{{#if table}}| 项目 | 内容 |
|---|---|
{{#each rows}}| {{key}} | {{value}} |
{{/each}}{{/if}}
{{/each}}