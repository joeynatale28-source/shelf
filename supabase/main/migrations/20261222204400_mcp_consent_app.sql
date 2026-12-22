-- Which app an AI-access request is for. Daylight, Shelf and Letter share one Supabase project, and Supabase has a single consent
-- address for all of them (<Site URL>/oauth/consent). The request itself names the MCP server it wants (the OAuth "resource"), but
-- getAuthorizationDetails() does not return it, so the consent address could not tell the apps apart.
-- The caller must already hold the request's unguessable authorization_id. Anyone holding it learns the app; only the signed-in
-- person the request belongs to (or nobody yet) also gets the requesting client, which the consent popups need when Supabase
-- approves a known client by itself and returns only a redirect.
create or replace function public.mcp_consent_app(p_authorization_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('app',
      case substring(a.resource from '^https://[^/?#]+/functions/v1/([a-z0-9-]+)/?$')
        when 'mcp' then 'daylight' when 'shelf-mcp' then 'shelf' when 'mail-mcp' then 'letter' end)
    || case when auth.uid() is not null and (a.user_id is null or a.user_id = auth.uid())
         then jsonb_build_object('client_id', a.client_id, 'client_name', c.client_name, 'redirect_uri', a.redirect_uri)
         else '{}'::jsonb end
  from auth.oauth_authorizations a
  left join auth.oauth_clients c on c.id = a.client_id
  where a.authorization_id = p_authorization_id and a.expires_at > now()
$$;
revoke all on function public.mcp_consent_app(text) from public;
grant execute on function public.mcp_consent_app(text) to anon, authenticated;
