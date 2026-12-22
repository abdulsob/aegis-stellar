-- Supabase Storage buckets: reports + raw snapshots.
-- Private write (service role); public read only via published report paths.
insert into storage.buckets(id,name,public) values
 ('aegis-reports','aegis-reports',false),('aegis-snapshots','aegis-snapshots',false)
 on conflict(id) do nothing;
create policy "public read published aegis reports" on storage.objects for select
  using (bucket_id='aegis-reports' and (storage.foldername(name))[1]='published');
-- No public read on snapshots; no anon/authenticated writes (service role only).
