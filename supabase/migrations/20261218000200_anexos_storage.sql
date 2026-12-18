-- Anexos do ERP (fotos, PDFs, escopos) no Storage, bucket privado
insert into storage.buckets (id, name, public, file_size_limit)
values ('anexos', 'anexos', false, 52428800)
on conflict (id) do nothing;

create policy anexos_ler on storage.objects for select to authenticated
  using (bucket_id = 'anexos' and (select private.perfil_atual()) is not null);
create policy anexos_incluir on storage.objects for insert to authenticated
  with check (bucket_id = 'anexos' and (select private.perfil_atual()) is not null);
create policy anexos_alterar on storage.objects for update to authenticated
  using (bucket_id = 'anexos' and (select private.perfil_atual()) is not null)
  with check (bucket_id = 'anexos' and (select private.perfil_atual()) is not null);
create policy anexos_excluir on storage.objects for delete to authenticated
  using (bucket_id = 'anexos' and (select private.perfil_atual()) is not null);
