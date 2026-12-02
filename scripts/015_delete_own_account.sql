-- Deleting your own account, without handing a server a service-role key.
--
-- The Settings page promises that an account can be removed, and the promise has
-- to be keepable by the deployment that made it. The straightforward
-- implementation — a route handler holding `SUPABASE_SERVICE_ROLE_KEY` and
-- calling `auth.admin.deleteUser` — puts the most powerful credential in the
-- product into the request path of a destructive endpoint. The narrow version is
-- a `SECURITY DEFINER` function that can only ever delete the caller's own row:
-- `auth.uid()` comes from the verified JWT, not from the request body, so the
-- function has no parameter to abuse.
--
-- Every table that holds learner data references `auth.users (id)` with
-- `ON DELETE CASCADE` (001, 003, 004, 006, 007, 011, 014), so removing the user
-- is the whole deletion. Nothing here touches `public.profiles` unless it too is
-- a cascading child; if a future table is added without the cascade, account
-- deletion fails loudly rather than leaving orphaned rows.

CREATE OR REPLACE FUNCTION public.delete_own_account()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  me UUID := auth.uid();
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not signed in' USING ERRCODE = '28000';
  END IF;

  DELETE FROM auth.users WHERE id = me;
  RETURN TRUE;
END;
$$;

COMMENT ON FUNCTION public.delete_own_account() IS
  'Deletes the calling user and, by cascade, every row they own. Service-role free: the identity is auth.uid().';

REVOKE ALL ON FUNCTION public.delete_own_account() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_own_account() TO authenticated;
