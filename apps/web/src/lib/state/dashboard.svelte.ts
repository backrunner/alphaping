import { invalidate } from "$app/navigation";
import { MAX_DASHBOARD_TOPICS } from "@alphaping/contracts";
import { getContext, setContext, onMount } from "svelte";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import { watchDashboard, type Audience, type Reading } from "./dashboard-live.js";

const key = Symbol("dashboard");
export function dashboardContext() {
  return getContext<ReturnType<typeof useDashboard> | undefined>(key);
}

type DashboardTarget = "visible" | "service" | { machine: () => string };

export function useDashboard(
  workspace: () => string,
  audience: Audience,
  target: DashboardTarget = "visible",
) {
  const detail = typeof target === "object";
  const visible = new SvelteSet<string>();
  const readings = new SvelteMap<string, Reading>();
  let running = $state(false);
  let live = $state(false);
  const endpoint = $derived(
    (audience === "public" ? "/status/" : "/") + encodeURIComponent(workspace()) + "/live-ticket",
  );
  // Keep the key stable when only the history range or the saved projection changes.
  const selection = $derived.by(() => {
    if (target === "service") return "[]";
    if (target === "visible")
      return JSON.stringify([...visible].sort().slice(0, MAX_DASHBOARD_TOPICS));
    return JSON.stringify([target.machine()]);
  });

  function observe(node: Element, id: string) {
    let attached = true;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!attached) return;
        if (entry?.isIntersecting) visible.add(id);
        else visible.delete(id);
      },
      { rootMargin: "140px 0px" },
    );
    observer.observe(node);
    return () => {
      attached = false;
      observer.disconnect();
      visible.delete(id);
    };
  }

  $effect(() => {
    if (!running || selection === "[]") return;
    const ids = JSON.parse(selection) as string[];
    let stale: ReturnType<typeof setTimeout> | undefined;
    const stop = watchDashboard(
      endpoint,
      ids,
      audience,
      (id, frame) => {
        if ((readings.get(id)?.value.observedAt ?? 0) >= (frame.value.observedAt ?? 0)) return;
        readings.set(id, frame);
        live = true;
        clearTimeout(stale);
        stale = setTimeout(() => {
          live = false;
        }, 22_000);
      },
      detail ? "detail" : "visible",
    );
    return () => {
      stop();
      clearTimeout(stale);
      live = false;
      readings.clear();
    };
  });

  onMount(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let refreshing = false;
    let checked = Date.now();
    let parked = false;
    const period = detail ? 300_000 : 60_000;
    function schedule() {
      clearTimeout(timer);
      if (running) timer = setTimeout(() => void reconcile(), period + Math.random() * 3000);
    }
    async function reconcile() {
      if (!running || refreshing || document.visibilityState !== "visible" || !navigator.onLine)
        return;
      refreshing = true;
      try {
        await invalidate("alphaping:dashboard");
        checked = Date.now();
      } catch {
        // Keep the last saved projection if the network is temporarily unavailable.
      } finally {
        refreshing = false;
        schedule();
      }
    }
    function sync() {
      const active = !parked && document.visibilityState === "visible" && navigator.onLine;
      if (running === active) return;
      running = active;
      clearTimeout(timer);
      if (!active) return;
      if (Date.now() - checked >= period) void reconcile();
      else schedule();
    }
    const hide = () => {
      parked = true;
      sync();
    };
    const show = () => {
      parked = false;
      sync();
    };
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("offline", sync);
    window.addEventListener("online", sync);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", show);
    sync();
    return () => {
      running = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("offline", sync);
      window.removeEventListener("online", sync);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", show);
    };
  });

  return setContext(key, {
    detail,
    observe,
    get live() {
      return live;
    },
    read: (id: string) => readings.get(id),
  });
}
