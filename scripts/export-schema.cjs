/* Exports schema metadata only. No patient data or secrets are written. */
const fs = require("node:fs");
const path = require("node:path");
const pool = require("../backend/dist/config/database").default;
(async () => {
  const tables = (
    await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name",
    )
  ).rows;
  let graph =
    'digraph ERD { graph [rankdir=LR, bgcolor="white",nodesep=.3,ranksep=.8]; node [shape=record,fontname="DejaVu Sans",fontsize=9,style=filled,fillcolor="#f0f7f4",color="#95b6a8"]; edge [color="#578c77",arrowsize=.55];\n';
  for (const t of tables) {
    const cols = (
      await pool.query(
        "SELECT column_name,data_type FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position",
        [t.table_name],
      )
    ).rows;
    graph += `"${t.table_name}" [label="{${t.table_name}|${cols.map((c) => c.column_name + " : " + c.data_type).join("\\l")}\\l}"];\n`;
  }
  const keys = (
    await pool.query(
      "SELECT a.relname AS source,b.relname AS target FROM pg_constraint c JOIN pg_class a ON a.oid=c.conrelid JOIN pg_class b ON b.oid=c.confrelid JOIN pg_namespace n ON n.oid=a.relnamespace WHERE c.contype='f' AND n.nspname='public'",
    )
  ).rows;
  for (const k of keys) graph += `"${k.source}" -> "${k.target}";\n`;
  graph += "}\n";
  const file = path.resolve(__dirname, "../docs/diagrams/database-erd.dot");
  fs.writeFileSync(file, graph);
  console.log("Schema metadata exported for " + tables.length + " tables");
})()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
