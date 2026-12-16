<script lang="ts">
  import "./public-theme.css";
  import { onNavigate } from "$app/navigation";
  import type { Snippet } from "svelte";
  import { normalizeSiteAppearance, type SiteAppearance } from "@alphaping/contracts";

  let {
    appearance,
    detail = false,
    children,
  }: {
    appearance?: SiteAppearance | undefined;
    detail?: boolean;
    children: Snippet;
  } = $props();
  const site = $derived(normalizeSiteAppearance(appearance));

  onNavigate(({ from, to, complete }) => {
    if (
      !from ||
      !to ||
      from.url.pathname === to.url.pathname ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const route = to.route.id;
    const opening =
      route === "/status/[workspace]/machines/[machineId]" ||
      route === "/status/[workspace]/services/[serviceSlug]";
    const returning =
      detail &&
      (route === "/" ||
        route === "/status/[workspace]" ||
        route === "/status/[workspace]/machines");
    if (!opening && !returning) return;

    if (!document.startViewTransition) {
      return () => {
        document.querySelector(".public-theme > main")?.animate(
          [
            { opacity: 0, transform: opening ? "translateY(8px)" : "translateY(-8px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 180, easing: "ease-out" },
        );
      };
    }
    // Let SvelteKit swap pages after the old view is captured, before the new snapshot.
    return new Promise<void>((resolve) => {
      const transition = document.startViewTransition(async () => {
        resolve();
        await complete;
      });
      void transition.finished.catch(() => resolve());
    });
  });
</script>

<div
  class="appearance-surface public-theme"
  data-palette={site.palette}
  data-mode={site.mode}
  data-density={site.density}
  data-detail={detail}
>
  {@render children()}
</div>
