---
title: Public status pages
description: Choose what visitors see and share service availability and incident updates under your own brand.
order: 3
---

## Choose what is public

Guests can only view explicitly public dashboards, status pages and resource projections. Check public policies and resource-level overrides before adding resources to a public page.

Both summary and detailed views omit machine IPs, probe targets, Agent and container identifiers, request contents and internal diagnostics. Machine and service links use random identifiers. Public views label containers by number and exclude incidents involving private resources and unpublished updates.

The page hides or replaces names, descriptions, announcements, incident text and branding that resemble addresses, hostnames or credentials. Choose public labels and descriptions. Keep logs, keys and operational configuration out of public copy.

## Customize appearance

Administrators can open **Admin → Appearance** to set:

- The site title and introduction.
- One of five palettes: Iris, Ocean, Mint, Sunset or Rose.
- Light mode, dark mode or the device setting, and a card grid or compact rows.
- A navigation Logo image.

Use an HTTPS image on a public domain or a site-relative path for the logo. Avoid IP addresses, query strings, signatures and internal addresses. Transparent images are contained without cropping; loading failures fall back to the AlphaPing mark.

All public pages use the appearance saved by the administrator. Changing the appearance does not change resource visibility.

## Choose search visibility

Open **Admin → Appearance → Search engines**, choose a scope and save. Existing sites default to **No pages**. Direct links to public pages still work. **Status overview only** allows indexing of the first overview page, including visible names and metrics. **Overview and public resource pages** also allows indexing of published lists, machine details and service details.

Review your site title, introduction and resource names before enabling indexing. Search descriptions and link previews use public text. Indexing does not change access permissions. Existing search results can remain until a crawler revisits the page. To restrict access, revoke the public policy.

On a `status` domain, the overview lives at `/`. Older overview links redirect there and preserve service pagination. When indexing is enabled, `/robots.txt` advertises `/sitemap.xml` for eligible pages in this workspace only.

## Compare machines and inspect history

Select the issue count to focus on affected machines. Choose **View all** to sort by CPU, memory or storage utilization, download speed or upload speed.

Open a machine published in detailed mode to see the last 1, 6 or 24 hours in five-minute intervals, or 7 or 30 days in hourly intervals. The default is six hours. Headline values come from the latest report. Charts show average CPU and memory use, peak storage use and network traffic per completed interval. The overview and machine list follow visible machines. Opening a machine switches live updates to that machine alone. Network headlines show current rates. Download, upload and combined traffic totals cover the selected window. Missing intervals leave gaps and are excluded from totals. The chart indicates partial coverage. Summary pages omit machine history.

Hover, tap or focus a chart and use the arrow keys to inspect the same UTC time across charts. Service details show availability and response time over the last 24 hours.

## Read the status timeline

Each capsule represents a fixed time bucket: healthy, degraded, down, maintenance or no data. Hover or use keyboard focus to inspect the time range, availability and latency.

No data does not mean healthy. Displayed availability and state depend on actual check results.

## Incidents and announcements

Set an incident's affected services, severity, start time and current status, then append progress updates to its timeline. Updates retain an audit trail; history cannot be silently overwritten.

Announcements have start and expiry times. Expired announcements disappear from query results immediately, with physical cleanup following later. Scheduled maintenance appears separately in the status timeline.

## Custom domains

Use the Web Worker's `DOMAIN_ROUTES_JSON` configuration to separate public status pages from the authenticated management console:

- `status`: renders the configured workspace's public status page directly at `/` and rejects `/login`, `/setup`, and management routes with `404`.
- `admin`: routes `/` to the configured workspace console while keeping login and all administrative paths available.
- `machine` / `service`: serves a single published machine or service status page at `/` using its public slug.

Public status pages use edge Cache API snapshots. During brief D1 disruptions, they fall back to snapshots at most five minutes old with an explicit stale indicator rather than masking outages with hours-old data.

See the [domain routing guide](https://github.com/BackRunner/alphaping/blob/main/docs/domain-routing.md) for configuration and examples.

## Live updates

Public pages and the workspace overview share one WebSocket per page for up to 12 machines near the viewport. Live indicates recent readings, normally every ten seconds. A public summary only updates the observation time. Detailed views also update published usage and rates. Health, services and incidents refresh about once per minute. Machine detail history refreshes every five minutes. Updates pause when the tab is hidden or offline and resume automatically.
