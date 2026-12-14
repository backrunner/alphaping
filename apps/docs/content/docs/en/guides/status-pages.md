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
- A light or dark default, and comfortable or compact density.
- A navigation Logo image.

Use an HTTPS image on a public domain or a site-relative path for the logo. Avoid IP addresses, query strings, signatures and internal addresses. Transparent images are contained without cropping; loading failures fall back to the AlphaPing mark.

Visitors can save their own theme preferences in the browser and reset to site defaults. Personal preferences do not write to the database or change resource visibility.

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
