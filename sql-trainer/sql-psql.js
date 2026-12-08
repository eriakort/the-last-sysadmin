// SQL Sysadmin — a small subset of psql backslash meta-commands.
// psql meta-commands are client features, so the browser console translates
// the supported ones into catalog queries. Anything else is refused clearly
// instead of being guessed at.
(function (global) {
  'use strict';

  const lit = s => "'" + String(s).replace(/'/g, "''") + "'";

  const HELP = [
    'Supported psql meta-commands in this simulator:',
    '  \\dt            list tables',
    '  \\d NAME        describe a table (columns, types, nullability, indexes)',
    '  \\di            list indexes',
    '  \\dn            list schemas',
    '  \\du            list roles',
    '  \\dp [NAME]     show table access privileges',
    '  \\l             list databases',
    '  \\conninfo      show connection information',
    '  \\?             this help',
    'SQL statements end with a semicolon. Use EXPLAIN to see query plans.'
  ].join('\n');

  const SUPPORTED = ['\\dt', '\\d', '\\di', '\\dn', '\\du', '\\dp', '\\z', '\\l', '\\conninfo', '\\?'];

  // Returns one of: { sql, title }, { text }, { multi: [{ sql, title }] }, { error }.
  function translate(input) {
    const line = String(input || '').trim().replace(/;+\s*$/, '');
    const [cmdRaw, ...rest] = line.split(/\s+/);
    const cmd = cmdRaw.replace(/\+$/, '');
    const arg = rest.join(' ').trim();

    switch (cmd) {
      case '\\?':
        return { text: HELP };
      case '\\dt':
        return { title: 'List of tables', sql: `SELECT n.nspname AS "Schema", c.relname AS "Name", 'table' AS "Type", pg_get_userbyid(c.relowner) AS "Owner"
          FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE c.relkind IN ('r','p') AND n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname !~ '^pg_toast'
         ${arg ? 'AND c.relname = ' + lit(arg) : ''} ORDER BY 1, 2` };
      case '\\di':
        return { title: 'List of indexes', sql: `SELECT n.nspname AS "Schema", i.relname AS "Name", t.relname AS "Table", pg_get_indexdef(i.oid) AS "Definition"
          FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid JOIN pg_class t ON t.oid = x.indrelid JOIN pg_namespace n ON n.oid = i.relnamespace
         WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname !~ '^pg_toast' ORDER BY 1, 3, 2` };
      case '\\dn':
        return { title: 'List of schemas', sql: `SELECT nspname AS "Name", pg_get_userbyid(nspowner) AS "Owner" FROM pg_namespace
         WHERE nspname !~ '^pg_' AND nspname <> 'information_schema' ORDER BY 1` };
      case '\\du':
        return { title: 'List of roles', sql: `SELECT rolname AS "Role name",
           concat_ws(', ', CASE WHEN rolsuper THEN 'Superuser' END, CASE WHEN rolcreaterole THEN 'Create role' END,
             CASE WHEN rolcreatedb THEN 'Create DB' END, CASE WHEN NOT rolcanlogin THEN 'Cannot login' END) AS "Attributes"
          FROM pg_roles WHERE rolname !~ '^pg_' ORDER BY 1` };
      case '\\dp':
      case '\\z':
        return { title: 'Access privileges', sql: `SELECT n.nspname AS "Schema", c.relname AS "Name",
           coalesce(array_to_string(c.relacl, E'\\n'), '') AS "Access privileges",
           coalesce((SELECT string_agg(a.attname || ':' || array_to_string(a.attacl, ' '), E'\\n' ORDER BY a.attnum)
                       FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attacl IS NOT NULL), '') AS "Column privileges"
          FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE c.relkind IN ('r','v','m','p') AND n.nspname = 'public' ${arg ? 'AND c.relname = ' + lit(arg) : ''} ORDER BY 2` };
      case '\\l':
        return { title: 'List of databases', sql: `SELECT datname AS "Name", pg_get_userbyid(datdba) AS "Owner", pg_encoding_to_char(encoding) AS "Encoding" FROM pg_database WHERE NOT datistemplate ORDER BY 1` };
      case '\\conninfo':
        return { title: 'Connection', sql: `SELECT current_database() AS "Database", current_user AS "User", 'in-browser (PGlite, single connection)' AS "Connection", current_setting('server_version') AS "Server version"` };
      case '\\d':
        if (!arg) return { alias: '\\dt' , ...translate('\\dt') };
        return {
          multi: [
            { title: `Table "public.${arg}"`, sql: `SELECT a.attname AS "Column", format_type(a.atttypid, a.atttypmod) AS "Type",
                CASE WHEN a.attnotnull THEN 'not null' ELSE '' END AS "Nullable", coalesce(pg_get_expr(d.adbin, d.adrelid), '') AS "Default"
               FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
               LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
              WHERE n.nspname = 'public' AND c.relname = ${lit(arg)} AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum`,
              empty: `Did not find any relation named "${arg}".` },
            { title: 'Indexes and constraints', sql: `SELECT conname AS "Name", pg_get_constraintdef(con.oid) AS "Definition"
               FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE n.nspname = 'public' AND c.relname = ${lit(arg)}
              UNION ALL
             SELECT i.relname, pg_get_indexdef(i.oid) FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid JOIN pg_class t ON t.oid = x.indrelid
              JOIN pg_namespace n ON n.oid = t.relnamespace
              WHERE n.nspname = 'public' AND t.relname = ${lit(arg)} AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conindid = x.indexrelid)`, optional: true }
          ]
        };
      default:
        return { error: `${cmd}: this psql meta-command is not available in the SQL Sysadmin simulator. Type \\? for the supported list.` };
    }
  }

  const api = { translate, HELP, SUPPORTED };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SQLPsql = api;
})(typeof window !== 'undefined' ? window : globalThis);
