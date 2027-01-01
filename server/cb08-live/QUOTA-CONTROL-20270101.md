# CB08 quota change, 2027-01-01

Executed in staging, then specifically approved and executed in production. No global storage cap increase: 128 uploads / 512 MiB unchanged. Per-owner cap 32 files / 256 MiB, single-file max unchanged 32 MiB. No data deletion or change to media, credentials or playlists. These statements are preserved for auditing; DO NOT reapply or rollback automatically. Existing table RLS and function ownership/ACL verified unchanged. Production 13 rows preserved. No broadcast gate changed.

## Stage executed
```sql
do $quota$
declare
  original text;
  revised text;
  marker constant text := 'own_count>=15 or own_size+sz>67108864';
  replacement constant text := 'own_count>=32 or own_size+sz>268435456';
  previous_acl aclitem[];
  previous_owner oid;
begin
  select pg_get_functiondef(p.oid),p.proacl,p.proowner into original,previous_acl,previous_owner
  from pg_proc p where p.oid='cb_chat_private.dj_upload_action(text,jsonb)'::regprocedure;
  if md5(original) <> 'a786ea3a6fcecb1c2380bf04fe73bf08'
     or (length(original)-length(replace(original,marker,'')))/length(marker)<>1
     or position('total_count>=128 or total_size+sz>536870912' in original)=0 then
    raise exception 'unexpected baseline; abort quota change';
  end if;
  revised:=replace(original,marker,replacement);
  if md5(revised)<>'01353d2e00b93ff13360f3e997c6fe3f' then raise exception 'unexpected candidate';end if;
  execute revised;
  if md5(pg_get_functiondef('cb_chat_private.dj_upload_action(text,jsonb)'::regprocedure))<>'01353d2e00b93ff13360f3e997c6fe3f'
    or exists(select 1 from pg_proc p where p.oid='cb_chat_private.dj_upload_action(text,jsonb)'::regprocedure and (p.proacl is distinct from previous_acl or p.proowner is distinct from previous_owner))
  then raise exception 'verification failed; rollback';end if;
end
$quota$;
```

## Production executed
```sql
do $quota$
declare
  original text;
  revised text;
  marker constant text := 'own_count>=15 or own_size+sz>67108864';
  replacement constant text := 'own_count>=32 or own_size+sz>268435456';
  previous_acl aclitem[];
  previous_owner oid;
begin
  select pg_get_functiondef(p.oid),p.proacl,p.proowner into original,previous_acl,previous_owner
  from pg_proc p where p.oid='cb_chat_private.dj_upload_action(text,jsonb)'::regprocedure;
  if md5(original) <> 'bde9971a254f35670ba575ad2a8f5b44'
     or (length(original)-length(replace(original,marker,'')))/length(marker)<>1
     or position('total_count>=128 or total_size+sz>536870912' in original)=0 then
    raise exception 'unexpected baseline; abort quota change';
  end if;
  revised:=replace(original,marker,replacement);
  if md5(revised)<>'97ba415aca7c167378297885fe6b669c' then raise exception 'unexpected candidate';end if;
  execute revised;
  if md5(pg_get_functiondef('cb_chat_private.dj_upload_action(text,jsonb)'::regprocedure))<>'97ba415aca7c167378297885fe6b669c'
    or exists(select 1 from pg_proc p where p.oid='cb_chat_private.dj_upload_action(text,jsonb)'::regprocedure and (p.proacl is distinct from previous_acl or p.proowner is distinct from previous_owner))
  then raise exception 'verification failed; rollback';end if;
end
$quota$;
```

## Exact production rollback (only if explicitly authorized)
Rollback returns the earlier admission cap without deleting existing files; it may deny new uploads until usage is under the prior cap. It is not a quota release or cleanup operation.
```sql
do $quota$
declare
  original text;
  revised text;
  marker constant text := 'own_count>=32 or own_size+sz>268435456';
  replacement constant text := 'own_count>=15 or own_size+sz>67108864';
  previous_acl aclitem[];
  previous_owner oid;
begin
  select pg_get_functiondef(p.oid),p.proacl,p.proowner into original,previous_acl,previous_owner
  from pg_proc p where p.oid='cb_chat_private.dj_upload_action(text,jsonb)'::regprocedure;
  if md5(original) <> '97ba415aca7c167378297885fe6b669c'
     or (length(original)-length(replace(original,marker,'')))/length(marker)<>1
     or position('total_count>=128 or total_size+sz>536870912' in original)=0 then
    raise exception 'unexpected baseline; abort quota change';
  end if;
  revised:=replace(original,marker,replacement);
  if md5(revised)<>'bde9971a254f35670ba575ad2a8f5b44' then raise exception 'unexpected candidate';end if;
  execute revised;
  if md5(pg_get_functiondef('cb_chat_private.dj_upload_action(text,jsonb)'::regprocedure))<>'bde9971a254f35670ba575ad2a8f5b44'
    or exists(select 1 from pg_proc p where p.oid='cb_chat_private.dj_upload_action(text,jsonb)'::regprocedure and (p.proacl is distinct from previous_acl or p.proowner is distinct from previous_owner))
  then raise exception 'verification failed; rollback';end if;
end
$quota$;
```
