// Le quita a la Data API de Supabase todo lo que hay en `public`.
//
// Supabase da por defecto TODOS los permisos (leer, escribir, borrar) a los
// roles `anon` y `authenticated` sobre cada tabla que se crea. En prod la Data
// API esta apagada en el panel; si alguien la encendiera, sin RLS, que aqui no
// hay, la clave `anon` bastaria para leer `users` o borrar `matches`. La app no pasa por ahi: entra como
// `postgres`, el dueno de las tablas, asi que no pierde nada.
//
// Lo llama el cron, no las pantallas: no hace falta en cada arranque, porque
// con los permisos por defecto quitados una tabla nueva nace ya cerrada.
// Repetirlo sirve por si alguien los vuelve a dar desde el panel.
//
// Detalle: ai_context/data_api_de_supabase_cerrada.md
import { sql } from './_sql.js';

// Algo de `public` que `anon` o `authenticated` puedan tocar. Mira el permiso
// efectivo, asi que tambien ve lo concedido a PUBLIC.
const ABIERTO = `EXISTS (
    SELECT 1 FROM pg_class c, unnest(ARRAY['anon', 'authenticated']) AS rol
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
      AND CASE WHEN c.relkind = 'S' THEN has_sequence_privilege(rol, c.oid, 'USAGE, SELECT, UPDATE')
        ELSE has_table_privilege(rol, c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
          OR has_any_column_privilege(rol, c.oid, 'SELECT, INSERT, UPDATE, REFERENCES') END
  )`;

// Solo escribe si hay algo abierto: un REVOKE toca la fila de cada tabla en el
// catalogo aunque no cambie nada. Si despues sigue abierto, falla a proposito.
//
// Los permisos por defecto que se quitan son los de `postgres`, que es quien
// crea las tablas. Los de `supabase_admin` no se pueden tocar desde aqui.
// En el Postgres local esos roles no existen y no hay nada que hacer.
export async function cerrarDataApi() {
  await sql.query(`
    DO $permisos$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN RETURN; END IF;
      PERFORM pg_advisory_xact_lock(104372325::bigint);
      IF EXISTS (
        SELECT 1 FROM pg_default_acl d, aclexplode(d.defaclacl) a
        WHERE d.defaclnamespace = 'public'::regnamespace AND d.defaclrole = current_user::regrole
          AND a.grantee IN ('anon'::regrole, 'authenticated'::regrole)
      ) THEN
        ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
      END IF;
      IF ${ABIERTO} THEN
        REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
        REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;
      END IF;
      IF EXISTS (
        SELECT 1 FROM pg_proc p
        WHERE p.pronamespace = 'public'::regnamespace AND has_function_privilege('anon', p.oid, 'EXECUTE')
      ) THEN
        REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;
      END IF;
      IF ${ABIERTO} THEN
        RAISE EXCEPTION 'la Data API sigue teniendo permisos en public';
      END IF;
    END;
    $permisos$`);
  return true;
}
