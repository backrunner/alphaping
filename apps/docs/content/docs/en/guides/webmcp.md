---
title: Use WebMCP in the console
description: Check workspace health, investigate failures and prepare new monitors with a browser assistant.
order: 6
---

Sign in to AlphaPing in a browser with an assistant that supports [WebMCP](https://developer.chrome.com/docs/ai/webmcp). On the workspace picker, the assistant can list active workspaces on the current page with `alphaping_list_workspaces` and open the one you choose with `alphaping_open_workspace`. Available tools depend on your current page and permissions. You don't need a separate MCP server or credentials for the assistant.

Your browser may require an experimental feature flag. The sign-in, setup and public status pages expose no tools. The console also works without WebMCP.

## Investigate an outage

> Find services that are down, open the first one and report the last check time and consecutive failures.

The assistant can discover available sections with `alphaping_workspace`, open Services with `alphaping_navigate` and the filter `status=down`, then select a visible ID from `alphaping_list_services` and open it with `alphaping_open_resource`. Discover tools again after navigating.

- Machine and service lists follow the console's search, filters and pagination. Use `alphaping_turn_page` to move between pages. Check results and incidents cover the data loaded on the current page.
- Machine details return the displayed metrics. Check the observation time before relying on them. Timestamps are Unix milliseconds.
- Administrators can also check notification channel status, route counts and action types on the current audit page.

## Prepare a monitor

> Prepare an HTTP monitor named API Health for https://example.com/health and leave it for me to review.

In Resources, administrators can ask the assistant to fill an untouched machine form with `alphaping_draft_machine`. For an HTTP GET service using the default Cloudflare executor, use `alphaping_draft_service`. Service URLs must omit credentials, query strings and fragments. Review the target and interval before clicking Create. Tools cannot submit forms, delete resources or issue Agent commands.

Use an assistant you trust. It can read resource names and status available to your account. Keep secrets out of names, searches and prompts. Save manual edits before navigating away.
