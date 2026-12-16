import { useEffect, useState, type MouseEvent } from "react";

export const modulePaths = {
  records: "/records",
  patients: "/patients",
  profile: "/profile",
  scores: "/uas7",
  administration: "/admin",
  recovery: "/recovery",
  signup: "/signup",
  notifications: "/notifications",
  templates: "/templates",
} as const;

const clinicalSections = ["exam", "visits", "prescriptions", "labs", "answers", "lesions", "attachments"] as const;
export type ClinicalSection = (typeof clinicalSections)[number];

export type ModuleRoute =
  | { module: "records"; id?: string; section: ClinicalSection; visitId?: string; home?: boolean }
  | { module: "patients" | "scores"; id?: string }
  | { module: "profile" | "administration" | "recovery" | "signup" | "notifications" | "templates" | "missing" };

function readModule(): ModuleRoute {
  const path = location.pathname.replace(/^\/modules(?=\/)/, "").replace(/\/$/, "") || "/";
  if (path === "/" || path === modulePaths.records) return { module: "records", section: "exam", home: path === "/" };
  if (path === modulePaths.patients) return { module: "patients" };
  for (const module of ["profile", "scores", "administration", "recovery", "signup", "notifications", "templates"] as const) {
    if (path === modulePaths[module]) return { module };
  }
  const patient = /^\/patients\/([1-9]\d*)$/.exec(path);
  if (patient) return { module: "patients", id: patient[1] };
  const scores = /^\/uas7\/([1-9]\d*)$/.exec(path);
  if (scores) return { module: "scores", id: scores[1] };
  const record = /^\/records\/([1-9]\d*)(?:\/(exam|visits|prescriptions|labs|answers|lesions|attachments))?$/.exec(path);
  if (record) {
    const visit = new URLSearchParams(location.search).get("visit");
    return { module: "records", id: record[1], section: (record[2] as ClinicalSection | undefined) ?? "exam",
      visitId: visit && /^[1-9]\d*$/.test(visit) ? visit : undefined };
  }
  return { module: "missing" };
}

export function useJavaModule() {
  const [route, setRoute] = useState(readModule);
  useEffect(() => {
    const onPopState = () => setRoute(readModule());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  function navigate(path: string, replace = false) {
    if (location.pathname + location.search === path) return;
    if (replace) window.history.replaceState(null, "", path);
    else window.history.pushState(null, "", path);
    setRoute(readModule());
  }

  function follow(event: MouseEvent<HTMLAnchorElement>, path: string) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(path);
  }

  return { route, navigate, follow };
}
