-- ============ Row level security ============
alter table public.shelf_profiles enable row level security;
alter table public.shelf_storage_usage enable row level security;
alter table public.shelf_folders enable row level security;
alter table public.shelf_files enable row level security;
alter table public.shelf_albums enable row level security;
alter table public.shelf_album_photos enable row level security;
alter table public.shelf_shares enable row level security;
alter table public.shelf_share_link_members enable row level security;
alter table public.shelf_file_thumbs enable row level security;
alter table public.shelf_search_index enable row level security;
alter table public.shelf_mcp_grants enable row level security;
alter table public.shelf_mcp_audit enable row level security;
alter table public.shelf_public_links enable row level security;
alter table public.shelf_user_settings enable row level security;
alter table public.shelf_owners enable row level security;
alter table public.shelf_banners enable row level security;
alter table public.shelf_banner_dismissals enable row level security;

create policy album_photos_delete on public.shelf_album_photos as permissive for delete to authenticated
  using ((COALESCE(public.shelf_album_perm(album_id), ''::text) = ANY (ARRAY['owner'::text, 'edit'::text])));
create policy album_photos_insert on public.shelf_album_photos as permissive for insert to authenticated
  with check (((COALESCE(public.shelf_album_perm(album_id), ''::text) = ANY (ARRAY['owner'::text, 'edit'::text])) AND (EXISTS ( SELECT 1
   FROM public.shelf_files f
  WHERE ((f.id = shelf_album_photos.file_id) AND (f.owner = ( SELECT auth.uid() AS uid)) AND (f.library = 'photos'::text))))));
create policy album_photos_no_oauth on public.shelf_album_photos as restrictive for all to authenticated
  using ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL))
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));
create policy album_photos_select on public.shelf_album_photos as permissive for select to authenticated
  using ((public.shelf_album_perm(album_id) IS NOT NULL));
create policy albums_delete on public.shelf_albums as permissive for delete to authenticated
  using ((owner = ( SELECT auth.uid() AS uid)));
create policy albums_insert on public.shelf_albums as permissive for insert to authenticated
  with check ((owner = ( SELECT auth.uid() AS uid)));
create policy albums_no_oauth on public.shelf_albums as restrictive for all to authenticated
  using ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL))
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));
create policy albums_select on public.shelf_albums as permissive for select to authenticated
  using (((owner = ( SELECT auth.uid() AS uid)) OR (public.shelf_album_perm(id) IS NOT NULL)));
create policy albums_update on public.shelf_albums as permissive for update to authenticated
  using (((owner = ( SELECT auth.uid() AS uid)) OR (public.shelf_album_perm(id) = 'edit'::text)))
  with check (((owner = ( SELECT auth.uid() AS uid)) OR (public.shelf_album_perm(id) = 'edit'::text)));
create policy file_thumbs_delete on public.shelf_file_thumbs as permissive for delete to authenticated
  using ((owner = ( SELECT auth.uid() AS uid)));
create policy file_thumbs_insert on public.shelf_file_thumbs as permissive for insert to authenticated
  with check (((owner = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM public.shelf_files f
  WHERE ((f.id = shelf_file_thumbs.file_id) AND (f.owner = ( SELECT auth.uid() AS uid)))))));
create policy file_thumbs_no_oauth on public.shelf_file_thumbs as restrictive for all to authenticated
  using ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL))
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));
create policy file_thumbs_select on public.shelf_file_thumbs as permissive for select to authenticated
  using (((owner = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM public.shelf_files f
  WHERE (f.id = shelf_file_thumbs.file_id)))));
create policy file_thumbs_update on public.shelf_file_thumbs as permissive for update to authenticated
  using ((owner = ( SELECT auth.uid() AS uid)))
  with check (((owner = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM public.shelf_files f
  WHERE ((f.id = shelf_file_thumbs.file_id) AND (f.owner = ( SELECT auth.uid() AS uid)))))));
create policy files_delete on public.shelf_files as permissive for delete to authenticated
  using ((owner = auth.uid()));
create policy files_insert on public.shelf_files as permissive for insert to authenticated
  with check ((((folder_id IS NULL) AND (owner = ( SELECT auth.uid() AS uid))) OR ((folder_id IS NOT NULL) AND (COALESCE(public.shelf_folder_perm(folder_id), ''::text) = ANY (ARRAY['owner'::text, 'edit'::text])))));
create policy files_no_oauth on public.shelf_files as restrictive for all to authenticated
  using ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL))
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));
create policy files_select on public.shelf_files as permissive for select to authenticated
  using (((owner = ( SELECT auth.uid() AS uid)) OR ((folder_id IS NOT NULL) AND (public.shelf_folder_perm(folder_id) IS NOT NULL)) OR (public.shelf_file_perm(id) IS NOT NULL)));
create policy files_update on public.shelf_files as permissive for update to authenticated
  using (((owner = ( SELECT auth.uid() AS uid)) OR (COALESCE(public.shelf_file_perm(id), ''::text) = ANY (ARRAY['owner'::text, 'edit'::text]))))
  with check (((owner = ( SELECT auth.uid() AS uid)) OR ((folder_id IS NOT NULL) AND (COALESCE(public.shelf_folder_perm(folder_id), ''::text) = ANY (ARRAY['owner'::text, 'edit'::text]))) OR (COALESCE(public.shelf_file_perm(id), ''::text) = ANY (ARRAY['owner'::text, 'edit'::text]))));
create policy folders_delete on public.shelf_folders as permissive for delete to authenticated
  using ((owner = auth.uid()));
create policy folders_insert on public.shelf_folders as permissive for insert to authenticated
  with check ((((parent_id IS NULL) AND (owner = ( SELECT auth.uid() AS uid))) OR ((parent_id IS NOT NULL) AND (COALESCE(public.shelf_folder_perm(parent_id), ''::text) = ANY (ARRAY['owner'::text, 'edit'::text])))));
create policy folders_no_oauth on public.shelf_folders as restrictive for all to authenticated
  using ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL))
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));
create policy folders_select on public.shelf_folders as permissive for select to authenticated
  using (((owner = ( SELECT auth.uid() AS uid)) OR ((parent_id IS NOT NULL) AND (public.shelf_folder_perm(parent_id) IS NOT NULL)) OR (public.shelf_folder_perm(id) IS NOT NULL)));
create policy folders_update on public.shelf_folders as permissive for update to authenticated
  using (((owner = ( SELECT auth.uid() AS uid)) OR (COALESCE(public.shelf_folder_perm(id), ''::text) = ANY (ARRAY['owner'::text, 'edit'::text]))))
  with check (((owner = ( SELECT auth.uid() AS uid)) OR ((parent_id IS NOT NULL) AND (COALESCE(public.shelf_folder_perm(parent_id), ''::text) = ANY (ARRAY['owner'::text, 'edit'::text]))) OR (COALESCE(public.shelf_folder_perm(id), ''::text) = ANY (ARRAY['owner'::text, 'edit'::text]))));
create policy mcp_audit_no_oauth on public.shelf_mcp_audit as restrictive for all to authenticated
  using ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL))
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));
create policy mcp_audit_self_select on public.shelf_mcp_audit as permissive for select to authenticated
  using ((( SELECT auth.uid() AS uid) = user_id));
create policy mcp_grants_oauth_no_delete on public.shelf_mcp_grants as restrictive for delete to authenticated
  using ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));
create policy mcp_grants_oauth_no_insert on public.shelf_mcp_grants as restrictive for insert to authenticated
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));
create policy mcp_grants_oauth_no_update on public.shelf_mcp_grants as restrictive for update to authenticated
  using ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL))
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));
create policy mcp_grants_self_delete on public.shelf_mcp_grants as permissive for delete to authenticated
  using ((( SELECT auth.uid() AS uid) = user_id));
create policy mcp_grants_self_insert on public.shelf_mcp_grants as permissive for insert to authenticated
  with check ((( SELECT auth.uid() AS uid) = user_id));
create policy mcp_grants_self_select on public.shelf_mcp_grants as permissive for select to authenticated
  using ((( SELECT auth.uid() AS uid) = user_id));
create policy mcp_grants_self_update on public.shelf_mcp_grants as permissive for update to authenticated
  using ((( SELECT auth.uid() AS uid) = user_id))
  with check ((( SELECT auth.uid() AS uid) = user_id));
create policy profiles_no_oauth on public.shelf_profiles as restrictive for all to authenticated
  using ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL))
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));
create policy profiles_select on public.shelf_profiles as permissive for select to authenticated
  using (((id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM public.shelf_shares s
  WHERE ((s.owner = shelf_profiles.id) AND (((s.kind = 'person'::text) AND ((s.grantee_id = auth.uid()) OR (lower(s.grantee_email) = public.shelf_my_email()))) OR ((s.kind = 'link'::text) AND public.shelf_is_link_member(s.id)))))) OR (EXISTS ( SELECT 1
   FROM public.shelf_shares s
  WHERE ((s.owner = auth.uid()) AND (s.kind = 'person'::text) AND (s.grantee_id = shelf_profiles.id))))));
create policy profiles_update on public.shelf_profiles as permissive for update to authenticated
  using ((id = auth.uid()))
  with check ((id = auth.uid()));
create policy search_index_delete on public.shelf_search_index as permissive for delete to authenticated
  using ((owner = ( SELECT auth.uid() AS uid)));
create policy search_index_insert on public.shelf_search_index as permissive for insert to authenticated
  with check (((owner = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM public.shelf_files f
  WHERE ((f.id = shelf_search_index.file_id) AND (f.owner = ( SELECT auth.uid() AS uid)))))));
create policy search_index_no_oauth on public.shelf_search_index as restrictive for all to authenticated
  using ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL))
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));
create policy search_index_select on public.shelf_search_index as permissive for select to authenticated
  using (((owner = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM public.shelf_files f
  WHERE (f.id = shelf_search_index.file_id)))));
create policy search_index_update on public.shelf_search_index as permissive for update to authenticated
  using ((owner = ( SELECT auth.uid() AS uid)))
  with check (((owner = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM public.shelf_files f
  WHERE ((f.id = shelf_search_index.file_id) AND (f.owner = ( SELECT auth.uid() AS uid)))))));
create policy share_link_members_no_oauth on public.shelf_share_link_members as restrictive for all to authenticated
  using ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL))
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));
create policy slm_delete on public.shelf_share_link_members as permissive for delete to authenticated
  using (((user_id = auth.uid()) OR public.shelf_owns_share(share_id)));
create policy slm_select on public.shelf_share_link_members as permissive for select to authenticated
  using (((user_id = auth.uid()) OR public.shelf_owns_share(share_id)));
create policy shares_delete on public.shelf_shares as permissive for delete to authenticated
  using (((owner = auth.uid()) OR ((kind = 'person'::text) AND ((grantee_id = auth.uid()) OR (lower(grantee_email) = public.shelf_my_email())))));
create policy shares_insert on public.shelf_shares as permissive for insert to authenticated
  with check (((owner = ( SELECT auth.uid() AS uid)) AND (((file_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.shelf_files f
  WHERE ((f.id = shelf_shares.file_id) AND (f.owner = ( SELECT auth.uid() AS uid)))))) OR ((folder_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.shelf_folders f
  WHERE ((f.id = shelf_shares.folder_id) AND (f.owner = ( SELECT auth.uid() AS uid)))))) OR ((album_id IS NOT NULL) AND (kind = 'person'::text) AND (EXISTS ( SELECT 1
   FROM public.shelf_albums a
  WHERE ((a.id = shelf_shares.album_id) AND (a.owner = ( SELECT auth.uid() AS uid)))))))));
create policy shares_no_oauth on public.shelf_shares as restrictive for all to authenticated
  using ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL))
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));
create policy shares_select on public.shelf_shares as permissive for select to authenticated
  using (((owner = auth.uid()) OR ((kind = 'person'::text) AND ((grantee_id = auth.uid()) OR (lower(grantee_email) = public.shelf_my_email()))) OR ((kind = 'link'::text) AND public.shelf_is_link_member(id))));
create policy shares_update on public.shelf_shares as permissive for update to authenticated
  using ((owner = auth.uid()))
  with check ((owner = auth.uid()));
create policy storage_usage_no_oauth on public.shelf_storage_usage as restrictive for all to authenticated
  using ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL))
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));
create policy usage_select on public.shelf_storage_usage as permissive for select to authenticated
  using ((user_id = auth.uid()));
create policy user_settings_insert on public.shelf_user_settings as permissive for insert to authenticated
  with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy user_settings_no_oauth on public.shelf_user_settings as restrictive for all to authenticated
  using ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL))
  with check ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL));
create policy user_settings_select on public.shelf_user_settings as permissive for select to authenticated
  using ((user_id = ( SELECT auth.uid() AS uid)));
create policy user_settings_update on public.shelf_user_settings as permissive for update to authenticated
  using ((user_id = ( SELECT auth.uid() AS uid)))
  with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy shelf_avatars_delete on storage.objects as permissive for delete to authenticated
  using (((((bucket_id = 'shelf-avatars'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text))) AND public.shelf_is_member()));
create policy shelf_avatars_insert on storage.objects as permissive for insert to authenticated
  with check (((((bucket_id = 'shelf-avatars'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text))) AND public.shelf_is_member()));
create policy shelf_avatars_read on storage.objects as permissive for select to authenticated
  using (((((bucket_id = 'shelf-avatars'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text))) AND public.shelf_is_member()));
create policy shelf_avatars_update on storage.objects as permissive for update to authenticated
  using (((((bucket_id = 'shelf-avatars'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text))) AND public.shelf_is_member()))
  with check (((((bucket_id = 'shelf-avatars'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text))) AND public.shelf_is_member()));
create policy shelf_files_delete on storage.objects as permissive for delete to authenticated
  using (((((bucket_id = 'shelf-files'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text))) AND public.shelf_is_member()));
create policy shelf_files_oauth_no_delete on storage.objects as restrictive for delete to authenticated
  using (((bucket_id <> ALL (ARRAY['shelf-files'::text, 'shelf-thumbs'::text, 'shelf-avatars'::text])) OR ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL) OR ((bucket_id = 'shelf-files'::text) AND public.shelf_mcp_client_can('delete'::text) AND public.shelf_mcp_orphan_object(name)))));
create policy shelf_files_oauth_no_insert on storage.objects as restrictive for insert to authenticated
  with check (((bucket_id <> ALL (ARRAY['shelf-files'::text, 'shelf-thumbs'::text, 'shelf-avatars'::text])) OR ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL) OR ((bucket_id = 'shelf-files'::text) AND public.shelf_mcp_client_can('write'::text) AND public.shelf_mcp_pending_upload(name)))));
create policy shelf_files_oauth_no_update on storage.objects as restrictive for update to authenticated
  using (((bucket_id <> ALL (ARRAY['shelf-files'::text, 'shelf-thumbs'::text, 'shelf-avatars'::text])) OR (( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL)))
  with check (((bucket_id <> ALL (ARRAY['shelf-files'::text, 'shelf-thumbs'::text, 'shelf-avatars'::text])) OR (( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL)));
create policy shelf_files_oauth_read on storage.objects as restrictive for select to authenticated
  using (((bucket_id <> ALL (ARRAY['shelf-files'::text, 'shelf-thumbs'::text, 'shelf-avatars'::text])) OR ((( SELECT (auth.jwt() ->> 'client_id'::text)) IS NULL) OR ((bucket_id = 'shelf-files'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND public.shelf_mcp_client_can('read'::text)))));
create policy shelf_files_oauth_upload on storage.objects as permissive for insert to authenticated
  with check (((((bucket_id = 'shelf-files'::text) AND (( SELECT (auth.jwt() ->> 'client_id'::text)) IS NOT NULL) AND public.shelf_mcp_client_can('write'::text) AND public.shelf_mcp_pending_upload(name))) AND public.shelf_is_member()));
create policy shelf_files_read on storage.objects as permissive for select to authenticated
  using (((((bucket_id = 'shelf-files'::text) AND (((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) OR (EXISTS ( SELECT 1
   FROM public.shelf_files f
  WHERE ((f.storage_path = objects.name) AND (public.shelf_file_perm(f.id) IS NOT NULL))))))) AND public.shelf_is_member()));
create policy shelf_files_upload on storage.objects as permissive for insert to authenticated
  with check (((((bucket_id = 'shelf-files'::text) AND (EXISTS ( SELECT 1
   FROM public.shelf_files f
  WHERE ((f.storage_path = objects.name) AND (NOT f.ready) AND (COALESCE(public.shelf_file_perm(f.id), ''::text) = ANY (ARRAY['owner'::text, 'edit'::text]))))))) AND public.shelf_is_member()));
create policy shelf_thumbs_delete on storage.objects as permissive for delete to authenticated
  using (((((bucket_id = 'shelf-thumbs'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text))) AND public.shelf_is_member()));
create policy shelf_thumbs_insert on storage.objects as permissive for insert to authenticated
  with check (((((bucket_id = 'shelf-thumbs'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND (EXISTS ( SELECT 1
   FROM public.shelf_files f
  WHERE ((f.id = public.shelf_thumb_file_id(objects.name)) AND (f.owner = ( SELECT auth.uid() AS uid))))))) AND public.shelf_is_member()));
create policy shelf_thumbs_read on storage.objects as permissive for select to authenticated
  using (((((bucket_id = 'shelf-thumbs'::text) AND (((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) OR (public.shelf_file_perm(public.shelf_thumb_file_id(name)) IS NOT NULL)))) AND public.shelf_is_member()));
create policy shelf_thumbs_update on storage.objects as permissive for update to authenticated
  using (((((bucket_id = 'shelf-thumbs'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text))) AND public.shelf_is_member()))
  with check (((((bucket_id = 'shelf-thumbs'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND (EXISTS ( SELECT 1
   FROM public.shelf_files f
  WHERE ((f.id = public.shelf_thumb_file_id(objects.name)) AND (f.owner = ( SELECT auth.uid() AS uid))))))) AND public.shelf_is_member()));

create policy shelf_storage_usage_members_only on public.shelf_storage_usage as restrictive for all to authenticated using (public.shelf_is_member()) with check (public.shelf_is_member());
create policy shelf_folders_members_only on public.shelf_folders as restrictive for all to authenticated using (public.shelf_is_member()) with check (public.shelf_is_member());
create policy shelf_files_members_only on public.shelf_files as restrictive for all to authenticated using (public.shelf_is_member()) with check (public.shelf_is_member());
create policy shelf_albums_members_only on public.shelf_albums as restrictive for all to authenticated using (public.shelf_is_member()) with check (public.shelf_is_member());
create policy shelf_album_photos_members_only on public.shelf_album_photos as restrictive for all to authenticated using (public.shelf_is_member()) with check (public.shelf_is_member());
create policy shelf_shares_members_only on public.shelf_shares as restrictive for all to authenticated using (public.shelf_is_member()) with check (public.shelf_is_member());
create policy shelf_share_link_members_members_only on public.shelf_share_link_members as restrictive for all to authenticated using (public.shelf_is_member()) with check (public.shelf_is_member());
create policy shelf_file_thumbs_members_only on public.shelf_file_thumbs as restrictive for all to authenticated using (public.shelf_is_member()) with check (public.shelf_is_member());
create policy shelf_search_index_members_only on public.shelf_search_index as restrictive for all to authenticated using (public.shelf_is_member()) with check (public.shelf_is_member());
create policy shelf_mcp_grants_members_only on public.shelf_mcp_grants as restrictive for all to authenticated using (public.shelf_is_member()) with check (public.shelf_is_member());
create policy shelf_mcp_audit_members_only on public.shelf_mcp_audit as restrictive for all to authenticated using (public.shelf_is_member()) with check (public.shelf_is_member());
create policy shelf_public_links_members_only on public.shelf_public_links as restrictive for all to authenticated using (public.shelf_is_member()) with check (public.shelf_is_member());
create policy shelf_user_settings_members_only on public.shelf_user_settings as restrictive for all to authenticated using (public.shelf_is_member()) with check (public.shelf_is_member());

-- ============ Grants ============
revoke all on public.shelf_profiles, public.shelf_storage_usage, public.shelf_folders, public.shelf_files, public.shelf_albums,
  public.shelf_album_photos, public.shelf_shares, public.shelf_share_link_members, public.shelf_file_thumbs, public.shelf_search_index,
  public.shelf_mcp_grants, public.shelf_mcp_audit, public.shelf_public_links, public.shelf_user_settings, public.shelf_owners,
  public.shelf_banners, public.shelf_banner_dismissals from public, anon, authenticated;
grant all on public.shelf_profiles, public.shelf_storage_usage, public.shelf_folders, public.shelf_files, public.shelf_albums,
  public.shelf_album_photos, public.shelf_shares, public.shelf_share_link_members, public.shelf_file_thumbs, public.shelf_search_index,
  public.shelf_mcp_grants, public.shelf_mcp_audit, public.shelf_public_links, public.shelf_user_settings, public.shelf_owners,
  public.shelf_banners, public.shelf_banner_dismissals to service_role;
grant select, update on public.shelf_profiles to authenticated;
grant select on public.shelf_storage_usage to authenticated;
grant select, insert, update, delete on public.shelf_folders, public.shelf_files, public.shelf_albums, public.shelf_album_photos,
  public.shelf_shares, public.shelf_file_thumbs, public.shelf_search_index to authenticated;
grant select, delete on public.shelf_share_link_members to authenticated;
grant select on public.shelf_mcp_grants to authenticated;
grant insert (user_id, client_id, client_name, can_read, can_write, can_delete, granted_at, revoked_at) on public.shelf_mcp_grants to authenticated;
grant update (user_id, client_id, client_name, can_read, can_write, can_delete, granted_at, revoked_at) on public.shelf_mcp_grants to authenticated;
grant delete on public.shelf_mcp_grants to authenticated;
grant select on public.shelf_mcp_audit to authenticated;
grant select, insert, update on public.shelf_user_settings to authenticated;

-- functions: nobody by default; then exactly the roles that had EXECUTE on the old project
revoke all on function public.shelf_album_perm(aid uuid) from public, anon, authenticated, service_role;
grant execute on function public.shelf_album_perm(aid uuid) to authenticated;
revoke all on function public.shelf_album_photos_photos_only() from public, anon, authenticated, service_role;
revoke all on function public.shelf_albums_before_update() from public, anon, authenticated, service_role;
revoke all on function public.shelf_file_perm(fid uuid) from public, anon, authenticated, service_role;
grant execute on function public.shelf_file_perm(fid uuid) to authenticated;
revoke all on function public.shelf_files_before_insert() from public, anon, authenticated, service_role;
revoke all on function public.shelf_files_before_update() from public, anon, authenticated, service_role;
revoke all on function public.shelf_files_library_guard() from public, anon, authenticated, service_role;
revoke all on function public.shelf_files_usage() from public, anon, authenticated, service_role;
revoke all on function public.shelf_folder_perm(fid uuid) from public, anon, authenticated, service_role;
grant execute on function public.shelf_folder_perm(fid uuid) to authenticated;
revoke all on function public.shelf_folders_before_insert() from public, anon, authenticated, service_role;
revoke all on function public.shelf_folders_before_update() from public, anon, authenticated, service_role;
revoke all on function public.shelf_is_link_member(sid uuid) from public, anon, authenticated, service_role;
grant execute on function public.shelf_is_link_member(sid uuid) to authenticated;
revoke all on function public.shelf_mcp_client_can(p_perm text) from public, anon, authenticated, service_role;
grant execute on function public.shelf_mcp_client_can(p_perm text) to authenticated;
revoke all on function public.shelf_mcp_drive_tool(p_tool text, p_args jsonb) from public, anon, authenticated, service_role;
grant execute on function public.shelf_mcp_drive_tool(p_tool text, p_args jsonb) to authenticated;
revoke all on function public.shelf_mcp_folder_path(p_folder uuid) from public, anon, authenticated, service_role;
revoke all on function public.shelf_mcp_item_path(p_id uuid) from public, anon, authenticated, service_role;
revoke all on function public.shelf_mcp_orphan_object(p_name text) from public, anon, authenticated, service_role;
grant execute on function public.shelf_mcp_orphan_object(p_name text) to authenticated;
revoke all on function public.shelf_mcp_pending_upload(p_name text) from public, anon, authenticated, service_role;
grant execute on function public.shelf_mcp_pending_upload(p_name text) to authenticated;
revoke all on function public.shelf_mcp_try_uuid(p text) from public, anon, authenticated, service_role;
revoke all on function public.shelf_mcp_upload_size_ok(p_size bigint) from public, anon, authenticated, service_role;
revoke all on function public.shelf_my_email() from public, anon, authenticated, service_role;
grant execute on function public.shelf_my_email() to authenticated;
revoke all on function public.shelf_owns_share(sid uuid) from public, anon, authenticated, service_role;
grant execute on function public.shelf_owns_share(sid uuid) to authenticated;
revoke all on function public.shelf_pl_actor() from public, anon, authenticated, service_role;
revoke all on function public.shelf_pl_album_cover(aid uuid) from public, anon, authenticated, service_role;
revoke all on function public.shelf_pl_album_items(aid uuid) from public, anon, authenticated, service_role;
revoke all on function public.shelf_pl_folder_within(f uuid, root uuid) from public, anon, authenticated, service_role;
revoke all on function public.shelf_pl_is_companion(f public.shelf_files) from public, anon, authenticated, service_role;
revoke all on function public.shelf_pl_live(p_token text) from public, anon, authenticated, service_role;
revoke all on function public.shelf_pl_new_token() from public, anon, authenticated, service_role;
revoke all on function public.shelf_profiles_guard() from public, anon, authenticated, service_role;
revoke all on function public.shelf_public_link_create(p_type text, p_id uuid, p_kind text, p_expires_at timestamp with time zone) from public, anon, authenticated, service_role;
grant execute on function public.shelf_public_link_create(p_type text, p_id uuid, p_kind text, p_expires_at timestamp with time zone) to authenticated;
revoke all on function public.shelf_public_link_file(p_token text, p_file uuid) from public, anon, authenticated, service_role;
grant execute on function public.shelf_public_link_file(p_token text, p_file uuid) to service_role;
revoke all on function public.shelf_public_link_list() from public, anon, authenticated, service_role;
grant execute on function public.shelf_public_link_list() to authenticated;
revoke all on function public.shelf_public_link_open(p_token text, p_folder uuid) from public, anon, authenticated, service_role;
grant execute on function public.shelf_public_link_open(p_token text, p_folder uuid) to service_role;
revoke all on function public.shelf_public_link_preview(p_token text) from public, anon, authenticated, service_role;
grant execute on function public.shelf_public_link_preview(p_token text) to service_role;
revoke all on function public.shelf_public_link_revoke(p_id uuid) from public, anon, authenticated, service_role;
grant execute on function public.shelf_public_link_revoke(p_id uuid) to authenticated;
revoke all on function public.shelf_public_link_update(p_id uuid, p_patch jsonb) from public, anon, authenticated, service_role;
grant execute on function public.shelf_public_link_update(p_id uuid, p_patch jsonb) to authenticated;
revoke all on function public.shelf_redeem_share_link(p_token text) from public, anon, authenticated, service_role;
grant execute on function public.shelf_redeem_share_link(p_token text) to authenticated;
revoke all on function public.shelf_refresh_usage(uid uuid) from public, anon, authenticated, service_role;
revoke all on function public.shelf_share_people() from public, anon, authenticated, service_role;
grant execute on function public.shelf_share_people() to authenticated;
revoke all on function public.shelf_shared_with_me() from public, anon, authenticated, service_role;
grant execute on function public.shelf_shared_with_me() to authenticated;
revoke all on function public.shelf_shares_before_insert() from public, anon, authenticated, service_role;
revoke all on function public.shelf_shares_before_update() from public, anon, authenticated, service_role;
revoke all on function public.shelf_admin_banner() from public, anon, authenticated, service_role;
grant execute on function public.shelf_admin_banner() to authenticated;
revoke all on function public.shelf_current_banner() from public, anon, authenticated, service_role;
grant execute on function public.shelf_current_banner() to authenticated;
revoke all on function public.shelf_dismiss_banner(p_id uuid) from public, anon, authenticated, service_role;
grant execute on function public.shelf_dismiss_banner(p_id uuid) to authenticated;
revoke all on function public.shelf_is_owner() from public, anon, authenticated, service_role;
grant execute on function public.shelf_is_owner() to authenticated;
revoke all on function public.shelf_set_banner(p_body text, p_link text) from public, anon, authenticated, service_role;
grant execute on function public.shelf_set_banner(p_body text, p_link text) to authenticated;
revoke all on function public.shelf_smart_search(p_q text, p_vec extensions.vector, p_min real, p_limit integer) from public, anon, authenticated, service_role;
grant execute on function public.shelf_smart_search(p_q text, p_vec extensions.vector, p_min real, p_limit integer) to authenticated;
revoke all on function public.shelf_starred_owner_only() from public, anon, authenticated, service_role;
revoke all on function public.shelf_thumb_file_id(p_name text) from public, anon, authenticated, service_role;
grant execute on function public.shelf_thumb_file_id(p_name text) to authenticated;
revoke all on function public.shelf_user_settings_touch() from public, anon, authenticated, service_role;
revoke all on function public.shelf_is_member() from public, anon;
grant execute on function public.shelf_is_member() to authenticated, service_role;

-- ============ Realtime: Drive changes show up live (as on the old project) ============
alter publication supabase_realtime add table public.shelf_folders, public.shelf_files;

-- ============ Storage: three private buckets (signed URLs only), same limits as the old project ============
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('shelf-files', 'shelf-files', false, null, null),
  ('shelf-thumbs', 'shelf-thumbs', false, 1048576, array['image/webp', 'image/jpeg', 'image/png']),
  ('shelf-avatars', 'shelf-avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']);
