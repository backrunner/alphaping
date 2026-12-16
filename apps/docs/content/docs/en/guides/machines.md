---
title: Machines and containers
description: Start with current metrics, then inspect history, probes and container state when you need more detail.
order: 1
---

## Read the machine list

Machine cards show identity, status, CPU, memory, the primary storage volume, upload and download rates, and cumulative traffic. Search and filters remain in the URL so you can refresh or share the same view.

| State       | Meaning                                                                                 |
| ----------- | --------------------------------------------------------------------------------------- |
| Online      | A report arrived within the offline threshold and metrics remain below alert thresholds |
| Degraded    | The machine is online, but a resource or probe has reached a warning threshold          |
| Fault       | The machine can still communicate, but a critical threshold or key probe has failed     |
| Offline     | No durable report arrived within the offline threshold                                  |
| Maintenance | The machine is in a manual maintenance window                                           |
| Unknown     | No successful report yet, or insufficient data to determine state                       |

State is shown with text and icons. Machines that have never reported show a waiting state, with placeholders for missing metrics.

Resource usage affects health only after you enable a **Resource threshold** route under **Admin → Notifications**. Offline detection continues independently.

## Show a country flag

When adding a machine or editing **Config**, search **Country flag** by country, region or two-letter code such as `SG`. Select a match and set **Flag position** to **Before name** or **After name**. Check the preview and save. To hide the flag, click **Remove flag** and save again.

Flags are off by default. Visitors can see the selected flag on public machine cards and detail pages. Selecting a flag leaves the machine name and visibility unchanged.

## Track renewals and traffic

Expand **Billing and traffic** when creating a machine or open **Billing** on an existing machine. Only administrators and members with `manage` access to that machine can view or edit these settings. They stay out of Agent configuration and public status pages.

- Record the price per cycle in the original currency, the billing cycle and the next renewal date. Enter 0 for a free plan. Sort the machine list by **Renewal date** to find overdue machines and renewals due within seven days.
- After renewing with your provider, enter the new date or use **Advance renewal** to preview the next date. Confirm it with **Save billing**. AlphaPing displays reminders in the console. It does not charge your account or send renewal notifications.
- Set a traffic limit and unit, then count uploads, downloads or both. For an annual plan with a monthly allowance, choose a monthly reset and enter the day of the month. To follow the billing cycle, set a recurring cycle and a renewal date. Resets occur at 00:00 UTC, using the last day of shorter months when needed. The recorded renewal date stays unchanged.

**Billing** uses completed hourly and five-minute summaries to estimate usage, show the remaining allowance or overage and indicate how recent the data is. Select **Refresh** to update the estimate. Sampling, gaps, retention and provider accounting can affect the totals. Check your provider's bill for actual charges. Exceeding the limit does not throttle traffic. **Clear billing** removes billing and quota settings while keeping monitoring history.

## Inspect details and history

Open a machine to inspect current metrics, configuration sync state and recent events. History charts start collapsed and load the selected time range only when expanded.

If the live connection drops, the page shows the last update time and falls back to durable data. **A lost live connection does not mean the machine is offline**: offline state depends on durable reports and the configured offline threshold.

## Investigate host contention

The Dashboard card shows steal under CPU and balloon memory when usage is above zero. Expand **Host contention** in machine details to inspect the readings. Linux Agents collect these signals when the kernel exposes them.

- **CPU steal** measures the share of time virtual CPUs involuntarily waited for the host. The Agent needs at least three readings spanning two minutes in the last five minutes. A median of 5% flags contention and 10% flags high contention. For even sample counts the Agent takes the lower middle value.
- **CPU pressure** shows the share of time at least one task waited for CPU over ten seconds. Check it alongside user time, system time and I/O wait to investigate workload demand. These metrics do not affect the oversubscription hint.
- **VirtIO balloon** shows whether a device is bound. **Balloon memory** shows the amount held by the balloon according to the kernel. A bound device can hold zero bytes. Normal dynamic memory management can also inflate a balloon.

A steal median of at least 5% alongside nonzero balloon memory displays **Possible oversubscription**. Expand History to compare average steal and peak balloon memory during busy and quiet periods. If both recur under light load, share the times and readings with the provider. Guest measurements alone cannot establish oversubscription or its ratio.

Missing readings are excluded. Assessment pauses when the machine goes offline or readings reach five minutes old. These hints require machine view access and do not affect health or alerts.

## Monitor containers

Containers belong to a machine rather than a separate top-level module. When container monitoring is enabled, you can inspect the runtime, image, running and health state, restart count, and available resource and port summaries; disabling container monitoring hides stale container inventory cleanly.

The Agent does not read container environment variables, secrets, mount contents or log bodies by default. An inaccessible runtime appears as a permission or connection error, not as an empty container list.

System services have a different environment from the signed-in user. With Colima or user-level Docker sockets, verify the Agent service account's actual access.

## Local spool and remote updates

During network outages, the Agent buffers unacknowledged reports in its local SQLite spool with exponential retry backoff and multi-tier compaction (70% / 85% / 95% capacity thresholds) so reporting recovers cleanly once connectivity returns.

When a signed release source is configured, administrators can trigger remote Agent updates from the machine detail page, or let the Agent poll signed TUF metadata on its schedule and upgrade atomically.

## Machine probes

Configure ICMP, TCP or HTTP tasks under the machine's probes. You can also choose another enrolled Agent as the executor. Configuration is distributed by revision; check both the desired revision and the revision applied by the Agent. Each machine can also define a public slug for [public status pages](/docs/guides/status-pages) and dedicated custom domains.

See [Service checks](/docs/guides/services) for guidance on choosing an execution location.
