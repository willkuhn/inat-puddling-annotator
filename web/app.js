import { ConflictError, DemoStore, SupabaseStore } from "./store.js";
import {
  distanceMeters, getObservations, nearbySameDay, observationUrl, parseObservationIds, photoUrl, searchTaxa,
} from "./inat.js";

const config = window.PUDDLING_CONFIG || {};
const app = document.getElementById("app");
const userBox = document.getElementById("user");
const PUDDLING_FIELD_IDS = [23279, 17428, 500];
const ITALIC_RANKS = new Set(["genus", "subgenus", "section", "subsection", "complex", "species", "hybrid", "subspecies", "variety", "form"]);
const SPECIES_RANKS = new Set(["species", "hybrid", "subspecies", "variety", "form"]);

let store;
let form;
let me;
let names = new Map();
let queueRows = [];
let navList = [];
let current = null;
const obsCache = new Map();
const filters = loadFilters();

// ---------- small helpers ----------

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "value") el.value = v;
    else if (k === "checked") el.checked = !!v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : String(kid));
  }
  return el;
}

// replaceChildren, skipping empty slots (the DOM would print null as text).
function fill(el, ...kids) {
  el.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false));
}

const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));

function fmtDate(value, withTime = false) {
  if (!value) return "—";
  const d = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  if (Number.isNaN(d.getTime())) return value;
  const opts = { day: "numeric", month: "short", year: "numeric" };
  if (withTime) Object.assign(opts, { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleString(undefined, opts);
}

const who = (id) => (id ? names.get(id) || "someone" : "—");

function loadFilters() {
  const base = { status: "not_started", source: "", search: "", sort: "id" };
  try {
    return { ...base, ...JSON.parse(sessionStorage.getItem("puddling-filters") || "{}") };
  } catch {
    return base;
  }
}

function saveFilters() {
  try {
    sessionStorage.setItem("puddling-filters", JSON.stringify(filters));
  } catch {
    /* not important */
  }
}

// Drop empty answers so "no answer" is always stored the same way.
function normalize(answers) {
  const out = {};
  for (const key of Object.keys(answers || {}).sort()) {
    const v = answers[key];
    if (v == null || v === "" || (Array.isArray(v) && v.length === 0)) continue;
    out[key] = v;
  }
  return out;
}

const sameAnswers = (a, b) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));

function fieldOptions(field) {
  if (field.options_from) return form.fields.find((f) => f.key === field.options_from).options;
  return field.options || [];
}

function isLep(taxon) {
  const lep = form.lepidoptera_taxon_id;
  return taxon.id === lep || (taxon.ancestor_ids || []).includes(lep);
}

function coordsOf(o) {
  const c = o.geojson?.coordinates;
  return c ? { latitude: c[1], longitude: c[0] } : { latitude: null, longitude: null };
}

function taxonName(name, rank) {
  return ITALIC_RANKS.has(rank) ? h("i", {}, name) : name;
}

function message(text, kind = "info") {
  return h("div", { class: `banner ${kind}` }, text);
}

// ---------- start-up and sign-in ----------

async function start() {
  try {
    form = await fetch("form.json", { cache: "no-cache" }).then((r) => r.json());
  } catch (err) {
    return showError(err);
  }
  const hashParams = new URLSearchParams(location.hash.replace(/^#\/?/, ""));
  const authError = hashParams.get("error_description");
  const isDemo = new URLSearchParams(location.search).has("demo");
  if (isDemo) store = new DemoStore(config);
  else if (config.supabaseUrl && config.supabaseKey) store = new SupabaseStore(config.supabaseUrl, config.supabaseKey);
  else return showNotConfigured();

  let init;
  try {
    init = await store.init();
  } catch (err) {
    return showError(err);
  }
  if (hashParams.has("access_token") || hashParams.has("error")) {
    history.replaceState(null, "", `${location.pathname}${location.search}#/`);
  }
  if (init.state === "signed-out") return showSignIn(authError);
  if (init.state === "not-annotator") return showNotAnnotator(init.email);
  me = init.user;
  names = store.names;
  renderUser();
  window.addEventListener("hashchange", route);
  window.addEventListener("beforeunload", (e) => {
    if (current?.dirty) e.preventDefault();
  });
  document.addEventListener("keydown", onKey);
  route();
}

function showNotConfigured() {
  app.replaceChildren(
    h("section", { class: "card narrow" },
      h("h1", {}, "Not set up yet"),
      h("p", {}, "This page needs its database address and publishable key in ", h("code", {}, "web/config.js"), ". See the README for the setup steps."),
      h("p", {}, h("a", { href: "?demo#/" }, "Try the demo"), ": it loads 30 recent GSMNP observations tagged with field 23279 and saves only in this browser."),
    ),
  );
}

function showSignIn(error) {
  const email = h("input", { type: "email", required: true, placeholder: "you@example.org", autocomplete: "email" });
  const status = h("p", { class: "muted" });
  const button = h("button", { type: "submit", class: "primary" }, "Email me a sign-in link");
  const submit = async (e) => {
    e.preventDefault();
    button.disabled = true;
    status.textContent = "Sending…";
    try {
      await store.signIn(email.value.trim());
      status.textContent = "Check your email and open the link in this browser.";
    } catch (err) {
      status.textContent = `Couldn't send the link: ${err.message}`;
      button.disabled = false;
    }
  };
  app.replaceChildren(
    h("form", { class: "card narrow", onsubmit: submit },
      h("h1", {}, "Sign in"),
      error && message(`Sign-in failed: ${error}`, "warn"),
      h("p", {}, "Only invited annotators can sign in."),
      h("label", { class: "stack" }, "Email", email),
      button,
      status,
    ),
  );
  email.focus();
}

function showNotAnnotator(email) {
  app.replaceChildren(
    h("section", { class: "card narrow" },
      h("h1", {}, "Not on the annotator list"),
      h("p", {}, `You're signed in as ${email}, but this account hasn't been added as an annotator yet.`),
      h("button", { onclick: async () => { await store.signOut(); location.reload(); } }, "Sign out"),
    ),
  );
}

function showError(err) {
  console.error(err);
  app.replaceChildren(h("section", { class: "card narrow" }, h("h1", {}, "Something went wrong"), h("p", {}, err.message || String(err))));
}

function renderUser() {
  const parts = [];
  if (store.demo) {
    const select = h("select", {
      "aria-label": "Demo user",
      onchange: () => { store.switchUser(select.value); location.reload(); },
    }, store.users.map((u) => h("option", { value: u.user_id, selected: u.user_id === me.id }, u.display_name)));
    parts.push(h("span", { class: "demo-tag" }, "Demo"), select,
      h("button", { class: "link", onclick: () => { if (confirm("Clear all demo data?")) { store.reset(); location.reload(); } } }, "Reset demo"));
  } else {
    parts.push(h("span", {}, me.name), h("button", { class: "link", onclick: async () => { await store.signOut(); location.reload(); } }, "Sign out"));
  }
  userBox.replaceChildren(...parts);
}

// ---------- routing and keys ----------

async function route() {
  const m = location.hash.match(/^#\/obs\/(\d+)/);
  const target = m ? Number(m[1]) : null;
  if (current?.dirty && target !== current.id) {
    if (!confirm("You have unsaved changes. Leave without saving?")) {
      history.replaceState(null, "", `#/obs/${current.id}`);
      return;
    }
  }
  try {
    if (target) await showObservation(target);
    else await showList();
  } catch (err) {
    showError(err);
  }
}

function onKey(e) {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  if (!current) return;
  if ((e.ctrlKey || e.metaKey) && e.key === "s") {
    e.preventDefault();
    save(false);
  } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    save(true);
  } else if (!typing && e.key === "]") {
    go(1);
  } else if (!typing && e.key === "[") {
    go(-1);
  }
}

function go(step) {
  const i = navList.indexOf(current.id);
  const next = navList[i + step];
  if (i >= 0 && next) location.hash = `#/obs/${next}`;
}

function hasNext() {
  const i = navList.indexOf(current.id);
  return i >= 0 && i < navList.length - 1;
}

// ---------- list ----------

const STATUS_FILTERS = [
  ["not_started", "To annotate"],
  ["annotated", "Annotated, not checked"],
  ["to_check", "For me to check"],
  ["checked", "Checked"],
  ["discussion", "Needs discussion"],
  ["covered", "Covered by an associated observation"],
  ["all", "All"],
];

// Not annotated itself, but listed as an associated observation in another observation's annotation.
const isCovered = (r) => !r.status && (r.covered_by || []).length > 0;

function applyFilters() {
  const q = filters.search.trim().toLowerCase();
  const rows = queueRows.filter((r) => {
    switch (filters.status) {
      case "not_started": if (r.status || isCovered(r)) return false; break;
      case "covered": if (!isCovered(r)) return false; break;
      case "annotated": if (r.status !== "annotated") return false; break;
      case "to_check": if (r.status !== "annotated" || r.annotated_by === me.id) return false; break;
      case "checked": if (r.status !== "checked") return false; break;
      case "discussion": if (!r.needs_discussion) return false; break;
    }
    if (filters.source && !(r.sources || []).includes(filters.source)) return false;
    if (q && !`${r.id} ${r.taxon_name || ""} ${r.user_login || ""}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const by = {
    id: (a, b) => a.id - b.id,
    observed: (a, b) => (a.observed_on || "").localeCompare(b.observed_on || "") || a.id - b.id,
    updated: (a, b) => (b.updated_at || "").localeCompare(a.updated_at || "") || a.id - b.id,
  }[filters.sort] || ((a, b) => a.id - b.id);
  return rows.sort(by);
}

function statusBadge(r) {
  if (isCovered(r)) {
    return h("span", { class: "badge covered", title: "Listed as an associated observation in another annotation" },
      `Covered by ${r.covered_by.join(", ")}`);
  }
  if (!r.status) return h("span", { class: "badge" }, "Not started");
  return h("span", { class: `badge ${r.status}` }, r.status === "checked" ? "Checked" : "Annotated");
}

async function showList() {
  current = null;
  document.title = "Puddling annotator";
  app.replaceChildren(h("p", { class: "muted pad" }, "Loading observations…"));
  queueRows = await store.queue();
  renderList();
}

function renderList() {
  const rows = applyFilters();
  navList = rows.map((r) => r.id);
  const count = (fn) => queueRows.filter(fn).length;
  const summary = [
    ["Observations", queueRows.length],
    ["To annotate", count((r) => !r.status && !isCovered(r))],
    ["Covered by an associated observation", count(isCovered)],
    ["Annotated, not checked", count((r) => r.status === "annotated")],
    ["Checked", count((r) => r.status === "checked")],
    ["Needs discussion", count((r) => r.needs_discussion)],
    ["For me to check", count((r) => r.status === "annotated" && r.annotated_by !== me.id)],
  ];
  const sources = [...new Set(queueRows.flatMap((r) => r.sources || []))].sort();
  const set = (key) => (e) => { filters[key] = e.target.value; saveFilters(); renderList(); };

  const search = h("input", { type: "search", placeholder: "Taxon, observer or ID", value: filters.search, "aria-label": "Search" });
  search.addEventListener("input", () => {
    filters.search = search.value;
    saveFilters();
    drawRows();
  });

  const tbody = h("tbody");
  const shown = h("span", { class: "muted" });
  const drawRows = () => {
    const list = applyFilters();
    navList = list.map((r) => r.id);
    shown.textContent = `${list.length} shown`;
    tbody.replaceChildren(...list.map((r) =>
      h("tr", { onclick: () => { location.hash = `#/obs/${r.id}`; } },
        h("td", { class: "thumb" }, r.thumb_url ? h("img", { src: photoUrl(r.thumb_url, "square"), alt: "", loading: "lazy" }) : ""),
        h("td", {}, h("a", { href: `#/obs/${r.id}` }, r.id), r.in_latest === false ? h("span", { class: "badge warn", title: "The latest snapshot no longer finds this observation" }, "gone") : ""),
        h("td", {}, r.taxon_name ? h("i", {}, r.taxon_name) : "—"),
        h("td", {}, fmtDate(r.observed_on)),
        h("td", {}, r.user_login || "—"),
        h("td", { class: "sources" }, (r.sources || []).map((s) => h("span", { class: "chip small" }, s))),
        h("td", {}, statusBadge(r), r.needs_discussion ? h("span", { class: "badge discuss" }, "Discuss") : ""),
        h("td", {}, r.annotated_by ? who(r.annotated_by) : ""),
        h("td", {}, r.checked_by ? who(r.checked_by) : ""),
        h("td", { class: "num" }, r.note_count ? String(r.note_count) : ""),
      )));
  };
  drawRows();

  app.replaceChildren(
    h("section", { class: "summary" }, summary.map(([label, n]) => h("div", { class: "stat" }, h("b", {}, n), h("span", {}, label)))),
    h("section", { class: "filters" },
      h("label", {}, "Show ", h("select", { onchange: set("status") }, STATUS_FILTERS.map(([v, l]) => h("option", { value: v, selected: filters.status === v }, l)))),
      h("label", {}, "Source ", h("select", { onchange: set("source") }, h("option", { value: "" }, "Any"), sources.map((s) => h("option", { value: s, selected: filters.source === s }, s)))),
      h("label", {}, "Sort ", h("select", { onchange: set("sort") },
        [["id", "Observation ID"], ["observed", "Date observed"], ["updated", "Recently changed"]].map(([v, l]) => h("option", { value: v, selected: filters.sort === v }, l)))),
      search,
      shown,
      h("button", { class: "link", onclick: () => showList() }, "Refresh"),
    ),
    h("div", { class: "table-wrap" },
      h("table", { class: "queue" },
        h("thead", {}, h("tr", {}, ["", "ID", "Taxon", "Observed", "Observer", "Sources", "Status", "Annotated by", "Checked by", "Notes"].map((t) => h("th", {}, t)))),
        tbody,
      ),
    ),
  );
}

// ---------- one observation ----------

async function showObservation(id, keepPhoto = false) {
  const photoIndex = keepPhoto && current?.id === id ? current.photoIndex : 0;
  if (!current || current.id !== id) app.replaceChildren(h("p", { class: "muted pad" }, "Loading…"));
  if (!queueRows.length) {
    queueRows = await store.queue();
  }
  if (!navList.length) navList = applyFilters().map((r) => r.id);
  const data = await store.observation(id);
  if (!data.observation) {
    current = null;
    app.replaceChildren(h("section", { class: "card narrow" }, h("h1", {}, "Not in the sample"), h("p", {}, `Observation ${id} isn't in the database.`), h("a", { href: "#/" }, "Back to the list")));
    return;
  }
  current = {
    id,
    ...data,
    answers: clone(data.annotation?.answers || {}),
    dirty: false,
    photoIndex,
    problem: null,
  };
  const t = data.observation.record.taxon;
  document.title = `${id}${t ? ` · ${t.name}` : ""} · Puddling annotator`;
  renderObservation();
}

function setAnswer(key, value) {
  if (value === undefined || value === null || value === "" || (Array.isArray(value) && !value.length)) delete current.answers[key];
  else current.answers[key] = value;
  refresh();
}

function renderObservation() {
  const rec = current.observation.record;
  const viewer = h("div", { class: "viewer" });
  current.drawViewer = () => drawViewer(viewer, rec);
  current.drawViewer();

  const left = h("div", { class: "obs-left" },
    viewer,
    current.observation.in_latest === false ? message("The latest snapshot no longer finds this observation: the tag was removed, or the observation was deleted or made private.", "warn") : null,
    factsBlock(rec, current.observation),
  );

  current.statusLine = h("div", { class: "status-line" });
  current.warnings = h("div", { class: "warnings" });
  current.actions = h("div", { class: "actions" });
  current.problemBox = h("div");

  const coveredBy = queueRows.find((r) => r.id === current.id)?.covered_by || [];
  const right = h("div", { class: "obs-right" },
    current.statusLine,
    coveredBy.length
      ? h("div", { class: "banner info" }, "Listed as an associated observation of ",
          coveredBy.map((id, i) => [i ? ", " : "", h("a", { href: `#/obs/${id}` }, id)]),
          ". It needs its own annotation only if it shows a different puddle.")
      : null,
    current.problemBox,
    h("form", { class: "annotation", onsubmit: (e) => { e.preventDefault(); save(false); } },
      form.fields.map((f) => fieldBlock(f, rec)),
    ),
    current.warnings,
    current.actions,
    notesBlock(),
    historyBlock(),
  );

  const i = navList.indexOf(current.id);
  app.replaceChildren(
    h("nav", { class: "obs-nav" },
      h("a", { href: "#/" }, "← List"),
      h("button", { disabled: i <= 0, onclick: () => go(-1), title: "Previous ( [ )" }, "‹ Previous"),
      h("span", { class: "muted" }, i >= 0 ? `${i + 1} of ${navList.length}` : "Not in the current list"),
      h("button", { disabled: i < 0 || i >= navList.length - 1, onclick: () => go(1), title: "Next ( ] )" }, "Next ›"),
      h("span", { class: "spacer" }),
      h("a", { href: observationUrl(current.id), target: "_blank", rel: "noopener" }, "Open on iNaturalist ↗"),
    ),
    h("div", { class: "obs" }, left, right),
  );
  refresh();
}

function drawViewer(viewer, rec) {
  const photos = rec.photos || [];
  if (!photos.length) {
    viewer.replaceChildren(h("div", { class: "no-photo" }, "No photos"));
    return;
  }
  const i = Math.min(current.photoIndex, photos.length - 1);
  const p = photos[i];
  const ticked = new Set(current.answers.puddling_photos || []);
  const img = h("img", { src: photoUrl(p.url, "large"), alt: `Photo ${i + 1}` });
  img.addEventListener("error", () => img.replaceWith(h("div", { class: "no-photo" }, "Photo not available (it may have been removed from iNaturalist)")));
  fill(viewer,
    h("a", { class: "main-photo", href: photoUrl(p.url, "original"), target: "_blank", rel: "noopener", title: "Open full size" }, img),
    h("div", { class: "photo-meta" },
      h("b", {}, `Photo ${i + 1} of ${photos.length}`),
      h("span", {}, p.attribution || ""),
    ),
    photos.length > 1
      ? h("div", { class: "thumbs" }, photos.map((ph, j) =>
          h("button", {
            type: "button",
            class: `thumb-btn${j === i ? " active" : ""}`,
            onclick: () => { current.photoIndex = j; current.drawViewer(); },
            title: `Photo ${j + 1}`,
          },
          h("img", { src: photoUrl(ph.url, "square"), alt: "" }),
          h("span", { class: "n" }, j + 1),
          ticked.has(j + 1) ? h("span", { class: "tick", title: "Shows puddling" }, "✓") : null)))
      : null,
  );
}

function factsBlock(rec, obs) {
  const t = rec.taxon;
  const puddlingValues = (rec.ofvs || []).filter((v) => PUDDLING_FIELD_IDS.includes(v.field_id));
  const tags = rec.tags || [];
  const taggerComments = tags.filter((t) => t.source === "comment");
  const manual = tags.filter((t) => t.source === "manual");
  const otherComments = (rec.comments || []).filter((c) => !taggerComments.some((t) => t.comment_id === c.id));
  const coords = rec.latitude != null
    ? `${rec.latitude.toFixed(5)}, ${rec.longitude.toFixed(5)}${rec.positional_accuracy ? ` ± ${rec.positional_accuracy} m` : ""}`
    : "—";
  return h("div", { class: "facts" },
    h("dl", {},
      h("dt", {}, "Taxon"),
      h("dd", {}, t ? [taxonName(t.name, t.rank), t.preferred_common_name ? ` (${t.preferred_common_name})` : "", h("span", { class: "muted" }, ` ${t.rank}`)] : "Unknown"),
      h("dt", {}, "Observed"),
      h("dd", {}, fmtDate(rec.time_observed_at || rec.observed_on, !!rec.time_observed_at)),
      h("dt", {}, "Observer"),
      h("dd", {}, h("a", { href: `https://www.inaturalist.org/people/${rec.user.login}`, target: "_blank", rel: "noopener" }, rec.user.login)),
      h("dt", {}, "Place"),
      h("dd", {}, rec.place_guess || "—"),
      h("dt", {}, "Location"),
      h("dd", {}, coords, rec.obscured ? h("span", { class: "badge warn" }, "obscured") : ""),
      h("dt", {}, "Quality"),
      h("dd", {}, (rec.quality_grade || "—").replace("_", " ")),
      h("dt", {}, "In sample via"),
      h("dd", {}, (obs.sources || []).map((s) => h("span", { class: "chip small" }, s))),
    ),
    puddlingValues.length
      ? h("div", { class: "subsection" }, h("h3", {}, "Puddling fields on iNat"),
          h("ul", {}, puddlingValues.map((v) => h("li", {}, h("b", {}, v.name), ` = ${v.value}`, v.user_login ? h("span", { class: "muted" }, ` (${v.user_login})`) : ""))))
      : null,
    taggerComments.length
      ? h("div", { class: "subsection" }, h("h3", {}, "Tagging comments"),
          taggerComments.map((c) => h("blockquote", {}, c.body, h("div", { class: "muted" }, `${c.by}, ${fmtDate(c.at)}`))))
      : null,
    manual.length
      ? h("div", { class: "subsection" }, h("h3", {}, "Added by hand"), manual.map((m) => h("p", {}, m.reason || "No reason given", m.by ? h("span", { class: "muted" }, ` (${m.by})`) : "")))
      : null,
    rec.description ? h("div", { class: "subsection" }, h("h3", {}, "Description"), h("p", { class: "pre" }, rec.description)) : null,
    otherComments.length
      ? h("details", { class: "subsection" }, h("summary", {}, `Comments (${otherComments.length})`),
          otherComments.map((c) => h("blockquote", {}, c.body, h("div", { class: "muted" }, `${c.user_login}, ${fmtDate(c.created_at)}`))))
      : null,
  );
}

// ---------- form fields ----------

function fieldBlock(f, rec) {
  const widget = {
    choice: () => (fieldOptions(f).length > 5 ? selectField(f) : choiceField(f)),
    multi: () => multiField(f),
    integer: () => integerField(f),
    boolean: () => booleanField(f),
    text: () => textField(f),
    taxa: () => taxaField(f, rec),
    observations: () => observationsField(f, rec),
    photos: () => photosField(f, rec),
  }[f.type];
  if (f.type === "boolean") {
    return h("div", { class: "field" }, widget(), f.help ? h("p", { class: "help" }, f.help) : null);
  }
  return h("div", { class: "field" },
    h("div", { class: "label" }, f.label),
    f.help ? h("p", { class: "help" }, f.help) : null,
    widget ? widget() : `Unknown field type ${f.type}`,
  );
}

function choiceField(f) {
  const wrap = h("div", { class: "seg", role: "group", "aria-label": f.label });
  const draw = () => wrap.replaceChildren(...fieldOptions(f).map((o) =>
    h("button", {
      type: "button",
      class: "seg-btn",
      "aria-pressed": String(current.answers[f.key] === o.value),
      onclick: () => { setAnswer(f.key, current.answers[f.key] === o.value ? undefined : o.value); draw(); },
    }, o.label)));
  draw();
  return wrap;
}

function selectField(f) {
  const select = h("select", { onchange: () => setAnswer(f.key, select.value || undefined) },
    h("option", { value: "" }, "—"),
    fieldOptions(f).map((o) => h("option", { value: o.value, selected: current.answers[f.key] === o.value }, o.label)));
  return select;
}

function multiField(f) {
  const chosen = () => new Set(current.answers[f.key] || []);
  return h("div", { class: "checks" }, fieldOptions(f).map((o) => {
    const box = h("input", { type: "checkbox", checked: chosen().has(o.value) });
    box.addEventListener("change", () => {
      const set = chosen();
      if (box.checked) set.add(o.value);
      else set.delete(o.value);
      setAnswer(f.key, fieldOptions(f).map((x) => x.value).filter((v) => set.has(v)));
    });
    return h("label", { class: "check-chip" }, box, o.label);
  }));
}

function integerField(f) {
  const input = h("input", { type: "number", min: 0, step: 1, inputmode: "numeric", value: current.answers[f.key] ?? "" });
  input.addEventListener("input", () => {
    const n = Number.parseInt(input.value, 10);
    setAnswer(f.key, Number.isFinite(n) && n >= 0 ? n : undefined);
  });
  return input;
}

function booleanField(f) {
  const box = h("input", { type: "checkbox", checked: !!current.answers[f.key] });
  box.addEventListener("change", () => setAnswer(f.key, box.checked || undefined));
  return h("label", { class: "check-line" }, box, f.label);
}

function textField(f) {
  const area = h("textarea", { rows: 2 });
  area.value = current.answers[f.key] || "";
  area.addEventListener("input", () => setAnswer(f.key, area.value.trim() ? area.value : undefined));
  return area;
}

function taxaField(f, rec) {
  const rows = h("div", { class: "taxa" });
  const list = () => current.answers[f.key] || [];
  const add = (t) => {
    if (list().some((x) => x.taxon_id === t.id)) return;
    setAnswer(f.key, [...list(), {
      taxon_id: t.id, name: t.name, rank: t.rank, common_name: t.preferred_common_name || null,
      is_lepidoptera: isLep(t), count: null,
    }]);
    draw();
  };
  const draw = () => {
    rows.replaceChildren(...list().map((t, i) => {
      const count = h("input", { type: "number", min: 1, step: 1, value: t.count ?? "", "aria-label": `Count of ${t.name}`, placeholder: "count" });
      count.addEventListener("input", () => {
        const n = Number.parseInt(count.value, 10);
        const next = clone(list());
        next[i].count = Number.isFinite(n) && n > 0 ? n : null;
        setAnswer(f.key, next);
      });
      return h("div", { class: "taxon-row" },
        h("span", { class: "taxon-label" }, taxonName(t.name, t.rank), t.common_name ? h("span", { class: "muted" }, ` ${t.common_name}`) : "",
          h("span", { class: "muted" }, ` · ${t.rank}`),
          t.from_observations?.length ? h("span", { class: "muted" }, ` · from ${t.from_observations.join(", ")}`) : ""),
        h("span", { class: `badge ${t.is_lepidoptera ? "" : "discuss"}` }, t.is_lepidoptera ? "Lep" : "non-Lep"),
        count,
        h("button", { type: "button", class: "link", onclick: () => { setAnswer(f.key, list().filter((_, j) => j !== i)); draw(); }, "aria-label": `Remove ${t.name}` }, "Remove"),
      );
    }));
    ownBtn.hidden = !rec.taxon || list().some((x) => x.taxon_id === rec.taxon.id);
  };
  current.redrawSpecies = draw;

  const input = h("input", { type: "search", placeholder: "Add a taxon: start typing a name", autocomplete: "off", "aria-label": "Search taxa" });
  const results = h("ul", { class: "ac", hidden: true });
  let options = [];
  let active = -1;
  let token = 0;
  let timer;
  const show = () => {
    results.hidden = !options.length;
    results.replaceChildren(...options.map((t, i) =>
      h("li", { class: i === active ? "active" : "", onmousedown: (e) => { e.preventDefault(); pick(i); } },
        taxonName(t.name, t.rank), t.preferred_common_name ? h("span", { class: "muted" }, ` ${t.preferred_common_name}`) : "",
        h("span", { class: "muted" }, ` · ${t.rank}`), isLep(t) ? "" : h("span", { class: "badge discuss" }, "non-Lep"))));
  };
  const pick = (i) => {
    if (!options[i]) return;
    add(options[i]);
    input.value = "";
    options = [];
    show();
    input.focus();
  };
  input.addEventListener("input", () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) { options = []; show(); return; }
    timer = setTimeout(async () => {
      const mine = ++token;
      try {
        const found = await searchTaxa(q);
        if (mine !== token) return;
        options = found;
        active = found.length ? 0 : -1;
        show();
      } catch (err) {
        results.hidden = false;
        results.replaceChildren(h("li", { class: "muted" }, `Lookup failed: ${err.message}`));
      }
    }, 300);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { active = Math.min(active + 1, options.length - 1); show(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { active = Math.max(active - 1, 0); show(); e.preventDefault(); }
    else if (e.key === "Enter") { e.preventDefault(); pick(active); }
    else if (e.key === "Escape") { options = []; show(); }
  });
  input.addEventListener("blur", () => setTimeout(() => { options = []; show(); }, 150));

  const ownBtn = h("button", { type: "button", class: "small", onclick: () => add(rec.taxon) },
    rec.taxon ? ["Add this observation's taxon (", taxonName(rec.taxon.name, rec.taxon.rank), ")"] : "");
  draw();
  return h("div", {}, rows, h("div", { class: "ac-wrap" }, input, results), ownBtn);
}

function observationsField(f, rec) {
  const chips = h("div", { class: "assoc" });
  const list = () => current.answers[f.key] || [];
  const note = h("p", { class: "help" });
  const nearby = h("div", { class: "nearby" });

  const distanceText = (o) => {
    const d = distanceMeters(rec, coordsOf(o));
    if (d == null) return "";
    return ` · ${Math.round(d)} m away${o.positional_accuracy ? ` (±${o.positional_accuracy} m)` : ""}`;
  };
  // One row: id link, thumbnail, description, action.
  const row = (id, o, action) => h("div", { class: "assoc-chip" },
    h("a", { href: observationUrl(id), target: "_blank", rel: "noopener" }, String(id)),
    o?.photos?.[0] ? h("img", { src: photoUrl(o.photos[0].url, "square"), alt: "" }) : h("span"),
    o
      ? h("span", {}, o.taxon ? taxonName(o.taxon.name, o.taxon.rank) : "Unknown",
          h("span", { class: "muted" }, ` · ${o.user?.login || ""} · ${fmtDate(o.time_observed_at || o.observed_on, !!o.time_observed_at)}${distanceText(o)}`),
          queueRows.some((r) => r.id === id) ? h("span", { class: "badge", title: "This observation is also in the sample" }, "in sample") : "")
      : h("span", { class: "muted" }, "…"),
    action,
  );

  const draw = () => {
    chips.replaceChildren(...list().map((id) => row(id, obsCache.get(id),
      h("button", { type: "button", class: "link", onclick: () => remove(id) }, "Remove"))));
  };

  // Each associated observation's taxon goes into Puddling species, noting where it came from.
  // The count is left for the annotator.
  const addSpeciesFrom = (ids) => {
    const species = clone(current.answers.species || []);
    const added = [];
    for (const id of ids) {
      const t = obsCache.get(id)?.taxon;
      if (!t) continue;
      const existing = species.find((s) => s.taxon_id === t.id);
      if (existing) {
        existing.from_observations = [...new Set([...(existing.from_observations || []), id])];
      } else {
        species.push({
          taxon_id: t.id, name: t.name, rank: t.rank, common_name: t.preferred_common_name || null,
          is_lepidoptera: isLep(t), count: null, from_observations: [id],
        });
        added.push(t.name);
      }
    }
    setAnswer("species", species);
    current.redrawSpecies?.();
    return added;
  };

  const addAssociations = (ids) => {
    setAnswer(f.key, [...list(), ...ids]);
    const added = addSpeciesFrom(ids);
    draw();
    return added.length ? `Added to Puddling species: ${added.join(", ")}.` : "";
  };

  // Removing an association leaves its taxon in the species list (it may still be right),
  // but drops the "from" link.
  const remove = (id) => {
    setAnswer(f.key, list().filter((x) => x !== id));
    const species = clone(current.answers.species || []);
    for (const s of species) {
      if (s.from_observations) s.from_observations = s.from_observations.filter((x) => x !== id);
      if (s.from_observations && !s.from_observations.length) delete s.from_observations;
    }
    setAnswer("species", species);
    current.redrawSpecies?.();
    note.textContent = "Association removed. Its taxon stays in Puddling species; remove it there if it no longer applies.";
    draw();
  };

  const fetchMissing = async (ids) => {
    const missing = ids.filter((id) => !obsCache.has(id));
    if (!missing.length) return [];
    const found = await getObservations(missing);
    for (const o of found) obsCache.set(o.id, o);
    return missing.filter((id) => !obsCache.has(id));
  };

  const input = h("input", { type: "text", placeholder: "Paste observation URLs or IDs", "aria-label": "Associated observation URLs or IDs" });
  const addFromInput = async () => {
    const ids = parseObservationIds(input.value).filter((id) => id !== rec.id && !list().includes(id));
    if (!ids.length) { note.textContent = "No new observation IDs found in that text."; return; }
    note.textContent = "Checking on iNaturalist…";
    try {
      const notFound = await fetchMissing(ids);
      const good = ids.filter((id) => !notFound.includes(id));
      const addedText = good.length ? addAssociations(good) : "";
      input.value = "";
      note.textContent = [notFound.length ? `Not found on iNaturalist: ${notFound.join(", ")}.` : "", addedText].filter(Boolean).join(" ");
    } catch (err) {
      note.textContent = `Couldn't check: ${err.message}`;
    }
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addFromInput(); } });

  const searchNearby = async () => {
    if (rec.latitude == null || !rec.observed_on) { nearby.replaceChildren(h("p", { class: "help" }, "This observation has no location or date.")); return; }
    nearby.replaceChildren(h("p", { class: "help" }, "Searching iNaturalist…"));
    const meters = Number(radius.value);
    try {
      const found = (await nearbySameDay(rec.latitude, rec.longitude, rec.observed_on, meters))
        .filter((o) => o.id !== rec.id)
        .sort((a, b) => (distanceMeters(rec, coordsOf(a)) ?? 1e9) - (distanceMeters(rec, coordsOf(b)) ?? 1e9));
      for (const o of found) obsCache.set(o.id, o);
      const drawNearby = () => fill(nearby,
        h("p", { class: "help" }, `${found.length} other observation${found.length === 1 ? "" : "s"} within ${meters} m on ${fmtDate(rec.observed_on)}, nearest first.`,
          rec.obscured ? " This observation's location is obscured, so the search area is only approximate." : ""),
        found.map((o) => row(o.id, o,
          list().includes(o.id)
            ? h("span", { class: "muted" }, "Added")
            : h("button", { type: "button", class: "small", onclick: () => { note.textContent = addAssociations([o.id]); drawNearby(); } }, "Add"))),
      );
      drawNearby();
    } catch (err) {
      nearby.replaceChildren(h("p", { class: "help" }, `Search failed: ${err.message}`));
    }
  };

  const radius = h("select", { "aria-label": "Search radius" },
    [50, 100, 250].map((m) => h("option", { value: m }, `${m} m`)));

  draw();
  fetchMissing(list()).then(() => { draw(); refresh(); }).catch(() => {});
  return h("div", {}, chips,
    h("div", { class: "inline" }, input, h("button", { type: "button", class: "small", onclick: addFromInput }, "Add")),
    note,
    h("div", { class: "inline-left" },
      h("button", { type: "button", class: "small", onclick: searchNearby }, "Find same-day observations within"),
      radius),
    nearby);
}

function photosField(f, rec) {
  const n = (rec.photos || []).length;
  if (!n) return h("p", { class: "help" }, "No photos.");
  const chosen = () => new Set(current.answers[f.key] || []);
  return h("div", { class: "checks" }, Array.from({ length: n }, (_, i) => {
    const box = h("input", { type: "checkbox", checked: chosen().has(i + 1) });
    box.addEventListener("change", () => {
      const set = chosen();
      if (box.checked) set.add(i + 1);
      else set.delete(i + 1);
      setAnswer(f.key, [...set].sort((a, b) => a - b));
      current.drawViewer();
    });
    return h("label", {
      class: "check-chip",
      onmouseenter: () => { current.photoIndex = i; current.drawViewer(); },
    }, box, `Photo ${i + 1}`);
  }));
}

// ---------- checks, status, actions ----------

function checks(a, rec) {
  const out = [];
  const species = a.species || [];
  if (a.substrate_primary && !(a.substrate || []).includes(a.substrate_primary)) {
    out.push("The main substrate isn't ticked under Puddling substrate.");
  }
  if (a.non_lep_present === "no" && species.some((t) => !t.is_lepidoptera)) {
    out.push("Non-Lepidoptera present is No, but the species list has a non-Lepidoptera taxon.");
  }
  const speciesLevel = new Set(species.filter((t) => SPECIES_RANKS.has(t.rank)).map((t) => t.taxon_id)).size;
  if (a.species_count != null && a.species_count < speciesLevel) {
    out.push(`Number of species (${a.species_count}) is lower than the ${speciesLevel} species-level taxa listed.`);
  }
  const counted = species.reduce((sum, t) => sum + (t.count || 0), 0);
  if (a.individuals != null && counted > a.individuals) {
    out.push(`The species counts add up to ${counted}, more than the number of individuals (${a.individuals}).`);
  }
  // An associated observation should be the same puddle: same day, close by.
  for (const id of a.associated_observations || []) {
    const o = obsCache.get(id);
    if (!o || !rec) continue;
    if (o.observed_on && rec.observed_on && o.observed_on !== rec.observed_on) {
      out.push(`Associated observation ${id} is from a different day (${fmtDate(o.observed_on)}).`);
    }
    const d = distanceMeters(rec, coordsOf(o));
    if (d != null && d > 250) {
      out.push(`Associated observation ${id} is ${d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d)} m`} away.`);
    }
  }
  return out;
}

function refresh() {
  if (!current?.actions) return;
  const ann = current.annotation;
  current.dirty = !sameAnswers(current.answers, ann?.answers || {});

  current.statusLine.replaceChildren(
    !ann ? h("span", { class: "badge" }, "Not started")
      : h("span", {}, h("span", { class: `badge ${ann.status}` }, ann.status === "checked" ? "Checked" : "Annotated"),
          ann.status === "checked"
            ? ` by ${who(ann.checked_by)}, ${fmtDate(ann.checked_at)} · annotated by ${who(ann.annotated_by)}, ${fmtDate(ann.annotated_at)}`
            : ` by ${who(ann.annotated_by)}, ${fmtDate(ann.annotated_at)}`,
          ann.needs_discussion ? h("span", { class: "badge discuss" }, "Needs discussion") : ""),
    ann && ann.form_version !== form.version ? h("span", { class: "badge warn" }, `form ${ann.form_version}`) : "",
    current.dirty ? h("span", { class: "unsaved" }, "Unsaved changes") : "",
  );

  const warnings = checks(current.answers, current.observation.record);
  current.warnings.replaceChildren(...warnings.map((w) => message(w, "warn")));

  current.problemBox.replaceChildren(current.problem
    ? h("div", { class: "banner error" }, current.problem.text, " ",
        current.problem.reload ? h("button", { class: "small", onclick: () => { current.dirty = false; showObservation(current.id, true); } }, "Load the saved version") : "")
    : "");

  const busy = current.busy;
  const mine = ann && ann.annotated_by === me.id;
  const buttons = [
    h("button", { class: "primary", disabled: busy || !current.dirty, onclick: () => save(false), title: "Ctrl+S" }, "Save"),
    h("button", { disabled: busy || !current.dirty, onclick: () => save(true), title: "Ctrl+Enter" }, "Save and next"),
    h("button", {
      disabled: busy || !hasNext(),
      onclick: () => go(1),
      title: "Go to the next observation without saving anything here",
    }, "Skip"),
  ];
  if (ann?.status === "annotated") {
    buttons.push(h("button", {
      disabled: busy || current.dirty || mine,
      title: mine ? "You can't check your own annotation" : current.dirty ? "Save or undo your changes first" : "You agree with this annotation as it stands",
      onclick: () => write(() => store.setStatus(current.id, "checked", ann.revision)),
    }, "Mark checked"));
  } else if (ann?.status === "checked") {
    buttons.push(h("button", { disabled: busy || current.dirty, onclick: () => write(() => store.setStatus(current.id, "annotated", ann.revision)) }, "Undo check"));
  }
  if (ann) {
    buttons.push(h("button", {
      disabled: busy || current.dirty,
      onclick: () => write(() => store.setDiscussion(current.id, !ann.needs_discussion, ann.revision)),
    }, ann.needs_discussion ? "Clear discussion flag" : "Flag for discussion"));
  }
  if (current.dirty) {
    buttons.push(h("button", { class: "link", disabled: busy, onclick: () => { current.answers = clone(ann?.answers || {}); renderObservation(); } }, "Undo changes"));
  }
  current.actions.replaceChildren(...buttons,
    h("p", { class: "help keys" }, "Skip leaves this observation as it is. Keys: Ctrl+S save · Ctrl+Enter save and next · ] skip · [ previous"));
}

async function write(fn, then) {
  current.busy = true;
  current.problem = null;
  refresh();
  try {
    await fn();
    const id = current.id;
    current.dirty = false;
    await refreshQueue(id);
    const i = navList.indexOf(id);
    if (then === "next" && navList[i + 1]) {
      location.hash = `#/obs/${navList[i + 1]}`;
    } else {
      await showObservation(id, true);
    }
  } catch (err) {
    current.busy = false;
    current.problem = err instanceof ConflictError
      ? { text: `${err.message} Your changes are not saved.`, reload: true }
      : { text: `Not saved: ${err.message}` };
    refresh();
  }
}

// Re-read the list after a save. When working through "To annotate", drop observations that the
// save just covered (listed as associated), so Next and Skip pass over them.
async function refreshQueue(keepId) {
  queueRows = await store.queue();
  if (filters.status !== "not_started") return;
  const covered = new Set(queueRows.filter(isCovered).map((r) => r.id));
  navList = navList.filter((id) => id === keepId || !covered.has(id));
}

async function patchQueueRow(id) {
  const data = await store.observation(id);
  const row = queueRows.find((r) => r.id === id);
  const a = data.annotation;
  if (row && a) {
    Object.assign(row, {
      status: a.status, needs_discussion: a.needs_discussion, annotated_by: a.annotated_by, annotated_at: a.annotated_at,
      checked_by: a.checked_by, checked_at: a.checked_at, revision: a.revision, updated_at: a.updated_at,
      note_count: data.notes.length,
    });
  }
}

function save(andNext) {
  if (!current || current.busy) return;
  if (!current.dirty) {
    if (andNext) go(1);
    return;
  }
  const answers = normalize(current.answers);
  write(() => store.save(current.id, answers, form.version, current.annotation?.revision ?? null), andNext ? "next" : null);
}

// ---------- notes and history ----------

function notesBlock() {
  const area = h("textarea", { rows: 2, placeholder: "Add a note for the other annotators" });
  const button = h("button", { class: "small", type: "button" }, "Add note");
  button.addEventListener("click", async () => {
    const body = area.value.trim();
    if (!body) return;
    button.disabled = true;
    try {
      await store.addNote(current.id, body);
      area.value = "";
      patchQueueRow(current.id);
      const keep = clone(current.answers);
      const wasDirty = current.dirty;
      await showObservation(current.id, true);
      if (wasDirty) { current.answers = keep; renderObservation(); }
    } catch (err) {
      button.disabled = false;
      alert(`Note not saved: ${err.message}`);
    }
  });
  return h("section", { class: "notes" },
    h("h3", {}, `Notes (${current.notes.length})`),
    current.notes.map((n) => h("div", { class: "note" }, h("div", { class: "muted" }, `${who(n.author)}, ${fmtDate(n.created_at, true)}`), h("p", { class: "pre" }, n.body))),
    area,
    button,
  );
}

function formatAnswer(f, v) {
  if (v == null || v === "" || (Array.isArray(v) && !v.length)) return "—";
  const label = (x) => fieldOptions(f).find((o) => o.value === x)?.label ?? x;
  switch (f?.type) {
    case "choice": return label(v);
    case "multi": return v.map(label).join(", ");
    case "boolean": return v ? "yes" : "no";
    case "taxa": return v.map((t) => `${t.name}${t.count ? ` ×${t.count}` : ""}`).join(", ");
    case "observations": return v.join(", ");
    case "photos": return v.map((n) => `#${n}`).join(", ");
    default: return String(v);
  }
}

function historyBlock() {
  const items = current.history.slice().reverse().map((ev) => {
    const before = ev.old_row || {};
    const after = ev.new_row || {};
    const lines = [];
    const keys = new Set([...Object.keys(before.answers || {}), ...Object.keys(after.answers || {})]);
    for (const f of form.fields) {
      if (!keys.has(f.key)) continue;
      const a = before.answers?.[f.key];
      const b = after.answers?.[f.key];
      if (JSON.stringify(a) !== JSON.stringify(b)) lines.push(`${f.label}: ${formatAnswer(f, a)} → ${formatAnswer(f, b)}`);
    }
    for (const k of keys) if (!form.fields.some((f) => f.key === k) && JSON.stringify(before.answers?.[k]) !== JSON.stringify(after.answers?.[k])) lines.push(`${k}: changed`);
    if (before.status && before.status !== after.status) lines.push(`Status: ${before.status} → ${after.status}`);
    if (!!before.needs_discussion !== !!after.needs_discussion && ev.action === "update") lines.push(after.needs_discussion ? "Flagged for discussion" : "Discussion flag cleared");
    if (before.form_version && before.form_version !== after.form_version) lines.push(`Form version: ${before.form_version} → ${after.form_version}`);
    return h("li", {},
      h("div", {}, h("b", {}, ev.action === "insert" ? "First saved" : `Revision ${ev.revision}`), ` · ${who(ev.changed_by)} · ${fmtDate(ev.changed_at, true)}`),
      lines.length ? h("ul", {}, lines.map((l) => h("li", {}, l))) : null);
  });
  return h("details", { class: "history" }, h("summary", {}, `History (${current.history.length})`), items.length ? h("ol", {}, items) : h("p", { class: "muted" }, "No saves yet."));
}

start();
