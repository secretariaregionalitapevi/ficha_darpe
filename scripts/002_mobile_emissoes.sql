-- Complemento independente para sessões privadas, idempotência e PDFs do app mobile.
begin;
alter table public.darpe_inscricoes
    add column if not exists owner_session uuid,
    add column if not exists request_key uuid,
    add column if not exists payload_hash text,
    add column if not exists pdf_status text check (pdf_status in ('PROCESSING','READY','FAILED')),
    add column if not exists pdf_path text,
    add column if not exists pdf_sha256 text;
create unique index if not exists darpe_inscricoes_mobile_request
    on public.darpe_inscricoes (owner_session, request_key) where owner_session is not null;
create index if not exists darpe_inscricoes_mobile_history
    on public.darpe_inscricoes (owner_session, created_at desc) where owner_session is not null;

create or replace function public.darpe_inscricao_preservar_ficha()
returns trigger language plpgsql set search_path = public as $$
declare review_changed boolean; pdf_changed boolean;
begin
    if (to_jsonb(new) - array['status','observacao','reviewed_at','reviewed_by','reviewed_by_name','pdf_status','pdf_path','pdf_sha256'])
       is distinct from
       (to_jsonb(old) - array['status','observacao','reviewed_at','reviewed_by','reviewed_by_name','pdf_status','pdf_path','pdf_sha256']) then
        raise exception 'Os dados da ficha enviada são imutáveis.';
    end if;
    review_changed := row(new.status,new.observacao,new.reviewed_at,new.reviewed_by,new.reviewed_by_name)
        is distinct from row(old.status,old.observacao,old.reviewed_at,old.reviewed_by,old.reviewed_by_name);
    pdf_changed := row(new.pdf_status,new.pdf_path,new.pdf_sha256)
        is distinct from row(old.pdf_status,old.pdf_path,old.pdf_sha256);
    if review_changed and (old.status <> 'PENDENTE' or new.status = 'PENDENTE') then
        raise exception 'A ficha já foi conferida ou a nova situação é inválida.';
    end if;
    if pdf_changed then
        if old.pdf_status is null or new.pdf_status is null or not ((old.pdf_status = 'PROCESSING' and new.pdf_status in ('READY','FAILED'))
             or (old.pdf_status = 'FAILED' and new.pdf_status = 'PROCESSING')) then
            raise exception 'Transição de geração inválida.';
        end if;
        if new.pdf_status = 'READY' and
           (coalesce(new.pdf_path,'') <> new.owner_session::text || '/' || new.id::text || '.pdf'
            or coalesce(new.pdf_sha256,'') !~ '^[0-9a-f]{64}$') then
            raise exception 'PDF sem caminho privado ou integridade válida.';
        end if;
    end if;
    return new;
end;
$$;
revoke all on function public.darpe_inscricao_preservar_ficha() from public, anon, authenticated;

-- Bucket separado e privado; o aplicativo entrega o arquivo somente após conferir a sessão.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('fichas-darpe','fichas-darpe',false,2097152,array['application/pdf'])
on conflict(id) do update set public=false;
notify pgrst,'reload schema';
commit;
