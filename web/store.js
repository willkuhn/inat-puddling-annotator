// Where annotations live. SupabaseStore is the real one; DemoStore keeps everything in this browser
// so the page can be tried before the database is set up. Both follow the same rules, which the
// database enforces for real (supabase/schema.sql).

import { inatGet, trimObservation } from "./inat.js";

export class ConflictError extends Error {
  constructor() {
    super("Someone else saved this observation after you opened it.");
  }
}

const PAGE = 1000;

// covered_by: the observations whose annotation lists this one as an associated observation.
// puddling: the saved verdict (the list leaves Maybes out of checking).
function withCoverage(rows, links) {
  const coveredBy = new Map();
  const verdict = new Map();
  for (const { observation_id: by, associated, puddling } of links) {
    verdict.set(by, puddling ?? null);
    for (const id of associated || []) {
      if (id === by) continue;
      if (!coveredBy.has(id)) coveredBy.set(id, []);
      coveredBy.get(id).push(by);
    }
  }
  return rows.map((r) => ({
    ...r, puddling: verdict.get(r.id) ?? null, covered_by: (coveredBy.get(r.id) || []).sort((a, b) => a - b),
  }));
}

export class SupabaseStore {
  constructor(url, key) {
    this.demo = false;
    this.sb = window.supabase.createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" },
    });
  }

  async init() {
    const { data, error } = await this.sb.auth.getSession();
    if (error) throw error;
    const session = data.session;
    if (!session) return { state: "signed-out" };
    this.userId = session.user.id;
    this.email = session.user.email;
    const names = await this.annotators();
    if (!names.has(this.userId)) return { state: "not-annotator", email: this.email };
    return { state: "ready", user: { id: this.userId, name: names.get(this.userId) } };
  }

  async signIn(email) {
    const { error } = await this.sb.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname },
    });
    if (error) throw error;
  }

  async verifyCode(email, token) {
    const { error } = await this.sb.auth.verifyOtp({ email, token, type: "email" });
    if (error) throw error;
  }

  async signOut() {
    await this.sb.auth.signOut();
  }

  async annotators() {
    const { data, error } = await this.sb.from("annotators").select("user_id, display_name");
    if (error) throw error;
    this.names = new Map(data.map((a) => [a.user_id, a.display_name]));
    return this.names;
  }

  async #all(table, select, order) {
    const rows = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await this.sb.from(table).select(select).order(order).range(from, from + PAGE - 1);
      if (error) throw error;
      rows.push(...data);
      if (data.length < PAGE) return rows;
    }
  }

  async queue() {
    const [rows, links] = await Promise.all([
      this.#all("queue", "*", "id"),
      this.#all("annotations", "observation_id, associated:answers->associated_observations, puddling:answers->>puddling", "observation_id"),
    ]);
    return withCoverage(rows, links);
  }

  async observation(id) {
    const [o, a, n, h] = await Promise.all([
      this.sb.from("observations").select("*").eq("id", id).maybeSingle(),
      this.sb.from("annotations").select("*").eq("observation_id", id).maybeSingle(),
      this.sb.from("notes").select("*").eq("observation_id", id).order("id"),
      this.sb.from("annotation_history").select("*").eq("observation_id", id).order("id"),
    ]);
    for (const r of [o, a, n, h]) if (r.error) throw r.error;
    return { observation: o.data, annotation: a.data, notes: n.data, history: h.data };
  }

  async save(id, answers, formVersion, revision) {
    if (revision == null) {
      const { data, error } = await this.sb
        .from("annotations")
        .insert({ observation_id: id, answers, form_version: formVersion })
        .select()
        .single();
      if (error?.code === "23505") throw new ConflictError();
      if (error) throw error;
      return data;
    }
    return this.#update(id, revision, { answers, form_version: formVersion });
  }

  setStatus(id, status, revision) {
    return this.#update(id, revision, { status });
  }

  setDiscussion(id, flag, revision) {
    return this.#update(id, revision, { needs_discussion: flag });
  }

  async #update(id, revision, patch) {
    const { data, error } = await this.sb
      .from("annotations")
      .update(patch)
      .eq("observation_id", id)
      .eq("revision", revision)
      .select();
    if (error) throw error;
    if (!data.length) throw new ConflictError();
    return data[0];
  }

  async addNote(id, body) {
    const { data, error } = await this.sb.from("notes").insert({ observation_id: id, body }).select().single();
    if (error) throw error;
    return data;
  }
}

// ---------------------------------------------------------------------------------------------

const DEMO_KEY = "puddling-demo-v1";
const DEMO_USERS = [
  { user_id: "demo-a", display_name: "Demo annotator A" },
  { user_id: "demo-b", display_name: "Demo annotator B" },
];

function readDemo() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEMO_KEY) || "null");
    if (saved) return saved;
  } catch {
    /* storage blocked or corrupt: start fresh */
  }
  return { user: "demo-a", observations: null, annotations: {}, history: [], notes: [] };
}

export class DemoStore {
  constructor(config) {
    this.demo = true;
    this.config = config;
    this.data = readDemo();
    this.users = DEMO_USERS;
  }

  persist() {
    try {
      localStorage.setItem(DEMO_KEY, JSON.stringify(this.data));
    } catch {
      /* demo only: losing it is fine */
    }
  }

  get userId() {
    return this.data.user;
  }

  switchUser(userId) {
    this.data.user = userId;
    this.persist();
  }

  reset() {
    try {
      localStorage.removeItem(DEMO_KEY);
    } catch {
      /* ignore */
    }
    this.data = readDemo();
  }

  async init() {
    if (!this.data.observations) {
      const fieldIds = [23279, 17428, 500];
      const page = await inatGet("/observations", {
        place_id: this.config.demoPlaceId,
        [`field:${this.config.demoFieldName}`]: "",
        per_page: 30,
        order_by: "id",
        order: "desc",
      });
      this.data.observations = page.results.map((raw) => {
        const record = trimObservation(raw);
        const sources = [
          ...new Set(record.ofvs.filter((v) => fieldIds.includes(v.field_id)).map((v) => `${v.field_id}=${v.value}`)),
        ].sort();
        // Like the real intake: tagged not puddling stays out of the annotation list.
        const verdicts = record.ofvs.filter((v) => v.field_id === 23279).map((v) => String(v.value).toLowerCase());
        const leftOut = verdicts.length > 0 && verdicts.every((v) => ["no", "can't be determined"].includes(v));
        return {
          id: record.id, sources, record, observed_on: record.observed_on,
          taxon_name: record.taxon?.name, user_login: record.user.login, in_latest: !leftOut,
        };
      });
      this.persist();
    }
    await this.annotators();
    return { state: "ready", user: { id: this.userId, name: this.names.get(this.userId) } };
  }

  async annotators() {
    this.names = new Map(this.users.map((u) => [u.user_id, u.display_name]));
    return this.names;
  }

  async signOut() {}

  async queue() {
    const links = Object.values(this.data.annotations).map((a) => ({
      observation_id: a.observation_id, associated: a.answers?.associated_observations, puddling: a.answers?.puddling,
    }));
    return withCoverage(this.#rows(), links);
  }

  #rows() {
    return this.data.observations.map((o) => {
      const a = this.data.annotations[o.id];
      return {
        id: o.id, observed_on: o.observed_on, taxon_name: o.taxon_name, user_login: o.user_login,
        sources: o.sources, in_latest: o.in_latest, thumb_url: o.record.photos[0]?.url,
        status: a?.status ?? null, needs_discussion: a?.needs_discussion ?? null,
        annotated_by: a?.annotated_by ?? null, annotated_at: a?.annotated_at ?? null,
        checked_by: a?.checked_by ?? null, checked_at: a?.checked_at ?? null,
        revision: a?.revision ?? null, updated_at: a?.updated_at ?? null,
        note_count: this.data.notes.filter((n) => n.observation_id === o.id).length,
      };
    });
  }

  async observation(id) {
    return {
      observation: this.data.observations.find((o) => o.id === id) || null,
      annotation: this.data.annotations[id] || null,
      notes: this.data.notes.filter((n) => n.observation_id === id),
      history: this.data.history.filter((h) => h.observation_id === id),
    };
  }

  // Mirrors the database trigger annotations_before_write.
  #write(id, revision, patch) {
    const old = this.data.annotations[id] || null;
    const me = this.userId;
    const now = new Date().toISOString();
    let row;
    if (!old) {
      if (revision != null) throw new ConflictError();
      row = {
        observation_id: id, form_version: patch.form_version, answers: patch.answers || {},
        status: "annotated", needs_discussion: !!patch.needs_discussion,
        annotated_by: me, annotated_at: now, checked_by: null, checked_at: null, revision: 1,
      };
    } else {
      if (revision !== old.revision) throw new ConflictError();
      row = { ...old, ...patch, revision: old.revision + 1 };
      row.annotated_by = old.annotated_by;
      row.annotated_at = old.annotated_at;
      row.checked_by = old.checked_by;
      row.checked_at = old.checked_at;
      const changed =
        JSON.stringify(row.answers) !== JSON.stringify(old.answers) || row.form_version !== old.form_version;
      if (changed) {
        Object.assign(row, { annotated_by: me, annotated_at: now, status: "annotated", checked_by: null, checked_at: null });
      } else if (row.status === "checked" && old.status !== "checked") {
        if (me === old.annotated_by) throw new Error("You can't check your own annotation.");
        Object.assign(row, { checked_by: me, checked_at: now });
      } else if (row.status === "annotated" && old.status === "checked") {
        Object.assign(row, { checked_by: null, checked_at: null });
      }
    }
    row.updated_by = me;
    row.updated_at = now;
    this.data.annotations[id] = row;
    this.data.history.push({
      id: this.data.history.length + 1, observation_id: id, revision: row.revision,
      action: old ? "update" : "insert", changed_by: me, changed_at: now, old_row: old, new_row: row,
    });
    this.persist();
    return structuredClone(row);
  }

  async save(id, answers, formVersion, revision) {
    return this.#write(id, revision, { answers, form_version: formVersion });
  }

  async setStatus(id, status, revision) {
    return this.#write(id, revision, { status });
  }

  async setDiscussion(id, flag, revision) {
    return this.#write(id, revision, { needs_discussion: flag });
  }

  async addNote(id, body) {
    const note = {
      id: this.data.notes.length + 1, observation_id: id, author: this.userId,
      created_at: new Date().toISOString(), body,
    };
    this.data.notes.push(note);
    this.persist();
    return note;
  }
}
