---
title: 用 WebMCP 操作控制台
description: 让浏览器中的 AI 助手查询工作区状态、定位故障并预填监控表单。
order: 6
---

用支持 [WebMCP](https://developer.chrome.com/docs/ai/webmcp) 的浏览器和 AI 助手登录 AlphaPing。在工作区选择页，助手可用 `alphaping_list_workspaces` 列出当前页可用的工作区，再用 `alphaping_open_workspace` 打开你指定的工作区。工具随当前页面和账号权限变化。无需配置独立的 MCP 服务器或向助手提供登录凭据。

浏览器可能需要开启实验功能。登录页、初始化页和公开状态页不提供这些工具。浏览器不支持时仍可手动使用控制台。

## 排查故障

> 找出当前工作区中故障的服务，打开第一个，告诉我最近一次检查时间和连续失败次数。

助手可以通过 `alphaping_workspace` 查看可用页面，调用 `alphaping_navigate` 打开 Services 并用 `status=down` 筛选，再从 `alphaping_list_services` 选择当前页中的资源 ID，通过 `alphaping_open_resource` 打开详情。进入新页面后需重新发现工具。

- 机器和服务列表沿用页面的搜索、筛选与分页。用 `alphaping_turn_page` 翻页。检查结果和事件只反映当前页面已加载的数据。
- 机器详情返回页面上显示的指标。时间戳为 Unix 毫秒，先检查采样时间再判断指标是否仍有参考价值。
- 管理员还可以查看通知渠道状态、路由数量和当前审计页的操作类型。

## 预填新监控

> 帮我为 https://example.com/health 预填一个名为 API Health 的 HTTP 监控，留给我确认。

管理员打开 Resources 后，助手可用 `alphaping_draft_machine` 预填空白机器表单，或用 `alphaping_draft_service` 预填使用默认 Cloudflare 执行器的 HTTP GET 服务表单。服务地址不接受凭据、查询参数和片段。提交前检查目标和检查频率，再手动点击创建按钮。工具不会自行提交、删除资源或下发 Agent 命令。

只使用可信的浏览器助手。它能读取当前账号可见的资源名称和状态。请勿在名称、搜索词或提示词中填写密钥。切换页面前请保存手动编辑的内容。
