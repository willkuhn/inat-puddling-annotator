// Test supabase/schema.sql in PGlite with a minimal stand-in for Supabase's auth schema and roles.
// Setup (once, not committed):  npm install --no-save @electric-sql/pglite@0.5.16
// Run:  node tests/test_schema.mjs node_modules/@electric-sql/pglite/dist/index.js supabase/schema.sql
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const [pglitePath, schemaPath, mode] = process.argv.slice(2);
const strict = mode === "strict"; // no default table privileges, like projects that don't expose new tables
const { PGlite } = await import(pathToFileURL(pglitePath).href);
const schema = readFileSync(schemaPath, "utf8");
const db = await PGlite.create();

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const C = "00000000-0000-0000-0000-00000000000c";

await db.exec(`
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  ${strict ? "" : `
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`}
  insert into auth.users values ('${A}', 'a@x'), ('${B}', 'b@x'), ('${C}', 'c@x');
`);

await db.exec(schema);
await db.exec(`
  insert into public.annotators (user_id, display_name) values ('${A}', 'Ann A'), ('${B}', 'Ben B');
  insert into public.snapshots (id, retrieved_at, manifest) values ('S1', now(), '{}');
  insert into public.observations (id, sources, record, first_snapshot, last_snapshot)
    values (1, '{23279=yes}', '{"photos":[{"url":"u"}]}', 'S1', 'S1'),
           (2, '{comment}', '{}', 'S1', 'S1');
`);

let failures = 0;
const results = [];
function check(name, ok, detail = "") {
  results.push(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  if (!ok) failures++;
}

async function as(role, user, fn) {
  await db.exec(`reset role; set request.jwt.claim.sub = '${user || ""}'; set role ${role};`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role; set request.jwt.claim.sub = '';");
  }
}

async function attempt(role, user, sql, params) {
  try {
    const r = await as(role, user, () => db.query(sql, params));
    return { rows: r.rows, affected: r.affectedRows };
  } catch (err) {
    return { error: err.message };
  }
}

const ann = async () => (await db.query("select * from public.annotations where observation_id = 1")).rows[0];

// Signed-out visitors
let r = await attempt("anon", null, "select * from public.observations");
check("anon can't read observations", !!r.error, r.error);
r = await attempt("anon", null, "select * from public.queue");
check("anon can't read the queue", !!r.error, r.error);

// Signed in but not an annotator
r = await attempt("authenticated", C, "select * from public.observations");
check("non-annotator sees no observations", !r.error && r.rows.length === 0, JSON.stringify(r));
r = await attempt("authenticated", C, "insert into public.annotations (observation_id, form_version, answers) values (1, '0.1', '{}')");
check("non-annotator can't annotate", !!r.error, r.error);

// Annotator A saves, trying to claim B did it
r = await attempt("authenticated", A,
  `insert into public.annotations (observation_id, form_version, answers, annotated_by, status, checked_by, revision)
   values (1, '0.1', '{"puddling":"yes"}', '${B}', 'checked', '${B}', 7) returning *`);
check("A can insert", !r.error, r.error);
let a = await ann();
check("annotated_by comes from the signed-in user", a.annotated_by === A, a.annotated_by);
check("insert can't set checked or revision", a.status === "annotated" && a.checked_by === null && a.revision === 1, JSON.stringify([a.status, a.checked_by, a.revision]));

// A can't check their own
r = await attempt("authenticated", A, "update public.annotations set status = 'checked' where observation_id = 1 and revision = 1");
check("A can't check own annotation", !!r.error && /own annotation/.test(r.error), r.error);

// B checks
r = await attempt("authenticated", B, "update public.annotations set status = 'checked' where observation_id = 1 and revision = 1 returning *");
a = await ann();
check("B can check A's annotation", !r.error && a.status === "checked" && a.checked_by === B && a.revision === 2, r.error || JSON.stringify([a.status, a.checked_by, a.revision]));

// Stale write (revision 1) changes nothing
r = await attempt("authenticated", A, "update public.annotations set answers = '{\"puddling\":\"no\"}' where observation_id = 1 and revision = 1 returning *");
check("stale revision updates no rows", !r.error && r.rows.length === 0, JSON.stringify(r));

// Flag for discussion: keeps status
r = await attempt("authenticated", A, "update public.annotations set needs_discussion = true where observation_id = 1 and revision = 2 returning *");
a = await ann();
check("discussion flag keeps the check", !r.error && a.needs_discussion && a.status === "checked" && a.revision === 3, r.error || JSON.stringify(a));

// A edits values: check undone, A becomes annotator
r = await attempt("authenticated", A, "update public.annotations set answers = '{\"puddling\":\"maybe\"}' where observation_id = 1 and revision = 3 returning *");
a = await ann();
check("editing values undoes the check", !r.error && a.status === "annotated" && a.checked_by === null && a.annotated_by === A && a.revision === 4, r.error || JSON.stringify(a));

// Can't spoof checked_by in an update
r = await attempt("authenticated", B, `update public.annotations set status = 'checked', checked_by = '${A}' where observation_id = 1 and revision = 4 returning *`);
a = await ann();
check("checked_by can't be spoofed", !r.error && a.checked_by === B, r.error || a.checked_by);

// Undo check
r = await attempt("authenticated", B, "update public.annotations set status = 'annotated' where observation_id = 1 and revision = 5 returning *");
a = await ann();
check("undo check clears checker", !r.error && a.status === "annotated" && a.checked_by === null, r.error || JSON.stringify(a));

// No deletes, no history tampering
r = await attempt("authenticated", A, "delete from public.annotations where observation_id = 1");
check("annotators can't delete annotations", !!r.error || r.affected === 0, r.error || `affected ${r.affected}`);
r = await attempt("authenticated", A, "insert into public.annotation_history (observation_id, action) values (1, 'fake')");
check("annotators can't write history", !!r.error, r.error);
r = await attempt("authenticated", A, "update public.annotation_history set action = 'x'");
check("annotators can't edit history", !!r.error || r.affected === 0, r.error || `affected ${r.affected}`);

// History content
const hist = (await db.query("select action, revision, changed_by, old_row, new_row from public.annotation_history order by id")).rows;
check("history has one row per successful write", hist.length === 6, `got ${hist.length}`);
check("history records who", hist.map((h) => h.changed_by).join() === [A, B, A, A, B, B].join(), hist.map((h) => h.changed_by).join());
check("history keeps old and new values", hist[3].old_row.answers.puddling === "yes" && hist[3].new_row.answers.puddling === "maybe");

// Notes
r = await attempt("authenticated", A, `insert into public.notes (observation_id, body, author) values (1, 'hi', '${B}')`);
check("can't post a note as someone else", !!r.error, r.error);
r = await attempt("authenticated", A, "insert into public.notes (observation_id, body) values (1, 'Is that a bee?') returning author");
check("A can add a note", !r.error && r.rows[0].author === A, r.error);
r = await attempt("authenticated", A, "update public.notes set body = 'edited'");
check("notes can't be edited", !!r.error || r.affected === 0, r.error || `affected ${r.affected}`);
r = await attempt("authenticated", C, "insert into public.notes (observation_id, body) values (1, 'x')");
check("non-annotator can't add notes", !!r.error, r.error);

// Annotators can't change iNat data
r = await attempt("authenticated", A, "update public.observations set sources = '{}'");
check("annotators can't edit observations", !!r.error || r.affected === 0, r.error || `affected ${r.affected}`);

// Queue view
r = await attempt("authenticated", A, "select id, status, note_count, thumb_url from public.queue order by id");
check("queue shows both observations to A", !r.error && r.rows.length === 2, r.error || JSON.stringify(r.rows));
check("queue row has status, notes and thumbnail", r.rows?.[0]?.status === "annotated" && Number(r.rows[0].note_count) === 1 && r.rows[0].thumb_url === "u", JSON.stringify(r.rows?.[0]));
r = await attempt("authenticated", C, "select * from public.queue");
check("queue is empty for a non-annotator", !r.error && r.rows.length === 0, r.error || r.rows.length);

// The secret key (service_role) can load snapshots and read everything for the export
r = await attempt("service_role", null, `insert into public.snapshots (id, retrieved_at, manifest) values ('S2', now(), '{}')
  on conflict (id) do update set manifest = excluded.manifest`);
check("service role can upsert snapshots", !r.error, r.error);
r = await attempt("service_role", null, "update public.observations set in_latest = false where id = 2");
check("service role can update observations", !r.error && r.affected === 1, r.error || `affected ${r.affected}`);
for (const table of ["annotators", "annotations", "annotation_history", "notes"]) {
  r = await attempt("service_role", null, `select count(*) from public.${table}`);
  check(`service role can read ${table}`, !r.error, r.error);
}

// Re-running the schema keeps data
try {
  await db.exec(schema);
  const n = (await db.query("select count(*)::int as n from public.annotation_history")).rows[0].n;
  check("schema re-runs cleanly and keeps data", n === 6, `history rows ${n}`);
} catch (err) {
  check("schema re-runs cleanly and keeps data", false, err.message);
}

console.log(`Mode: ${strict ? "strict (no default privileges)" : "Supabase defaults"}`);
console.log(results.join("\n"));
console.log(failures ? `\n${failures} failed` : "\nAll passed");
process.exit(failures ? 1 : 0);
