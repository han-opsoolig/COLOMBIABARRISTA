-- Execute only after integrator installs greetings-schema-v2.staging.sql in isolated staging.
-- All synthetic records/changes ROLLBACK. No actual audio or R2 calls.
begin;
select set_config('request.jwt.claims','{"role":"service_role"}',true);
do $$
declare u uuid:=gen_random_uuid(); other_user uuid:=gen_random_uuid(); dj uuid:=gen_random_uuid(); alt uuid:=gen_random_uuid();
 su uuid:=gen_random_uuid(); so uuid:=gen_random_uuid(); sd uuid:=gen_random_uuid(); sa uuid:=gen_random_uuid();
 id1 uuid:=gen_random_uuid();id2 uuid:=gen_random_uuid();id3 uuid:=gen_random_uuid();lease uuid:=gen_random_uuid();r jsonb; x jsonb;rev uuid;claim uuid;
 hash1 text:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 hash2 text:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 hash3 text:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 args jsonb;
begin
 insert into auth.users(id,aud,role,email,is_anonymous,email_confirmed_at,created_at,updated_at)
 select v,'authenticated','authenticated','cb08-fixture-'||v||'@example.invalid',false,now(),now(),now() from unnest(array[u,other_user,dj,alt]) v;
 insert into auth.sessions(id,user_id,created_at,updated_at) values(su,u,now(),now()),(so,other_user,now(),now()),(sd,dj,now(),now()),(sa,alt,now(),now());
 insert into public.cb_radio_djs(user_id) values(dj);
 args:=jsonb_build_object('id',id1,'sha256',hash1,'bytes',8044,'durationMs',250,'consentVersion','CB08-GREETING-1','recorded',true,'send',true,'publicBroadcast',true);
 r:=public.cb08_greeting_rpc('reserve_listener',u,su,args);if r->>'id' is distinct from id1::text or r->>'key' is distinct from ('cb08-private/greetings/'||id1||'.wav') then raise exception 'reserve %',r;end if;rev:=(r->>'revision')::uuid;
 x:=public.cb08_greeting_rpc('reserve_listener',u,su,args||jsonb_build_object('id',id2,'sha256',hash2));if x->>'error' is distinct from 'greeting_pending' then raise exception 'not blocked %',x;end if;
 r:=public.cb08_greeting_rpc('storage_confirm',u,su,jsonb_build_object('id',id1,'revision',rev));if r->>'status' is distinct from 'received' then raise exception 'confirm %',r;end if;
 r:=public.cb08_greeting_rpc('reserve_listener',u,su,args||jsonb_build_object('id',id2));if r->>'duplicate' is distinct from 'true' or r->>'id' is distinct from id1::text then raise exception 'dedup %',r;end if;
 r:=public.cb08_greeting_rpc('reserve_listener',other_user,so,args||jsonb_build_object('id',id3));if r->>'error' is distinct from 'duplicate_content' then raise exception 'cross owner dedup %',r;end if;
 r:=public.cb08_greeting_rpc('list',u,su,'{}');if r->>'error' is distinct from 'dj_required' then raise exception 'role bypass %',r;end if;
 r:=public.cb08_greeting_rpc('prepare_audio',dj,sd,jsonb_build_object('id',id1));rev:=(r->>'revision')::uuid;
 r:=public.cb08_greeting_rpc('decide',dj,sd,jsonb_build_object('id',id1,'revision',rev,'decision','approve','reviewed',true));if r->>'error' is distinct from 'private_preview_required' then raise exception 'preview bypass %',r;end if;
 r:=public.cb08_greeting_rpc('finish_preview',dj,sd,jsonb_build_object('id',id1,'revision',rev));if r->>'status' is distinct from 'ok' then raise exception 'preview %',r;end if;
 r:=public.cb08_greeting_rpc('decide',dj,sd,jsonb_build_object('id',id1,'revision',rev,'decision','approve','reviewed',true));if r->>'state' is distinct from 'approved' or r ? 'owner_id' or r ? 'key' or coalesce(r->>'deviceLabel','')!~'^Hincha [A-F0-9]{12}$' then raise exception 'approve/projection %',r;end if;
 x:=public.cb08_greeting_rpc('assign',dj,sd,jsonb_build_object('id',id1,'slot',1,'revision',rev));if x->>'error' is distinct from 'slot_conflict' then raise exception 'assign stale CAS %',x;end if;rev:=(r->>'revision')::uuid;
 r:=public.cb08_greeting_rpc('assign',dj,sd,jsonb_build_object('id',id1,'slot',1,'revision',rev));if r->>'state' is distinct from 'assigned' then raise exception 'assign %',r;end if;
 r:=public.cb08_greeting_rpc('listener_status',u,su,'{}');if r->>'canSend' is distinct from 'true' or r->'pending' is distinct from 'null'::jsonb then raise exception 'waiting release %',r;end if;
 r:=public.cb08_greeting_rpc('reserve_listener',u,su,args||jsonb_build_object('id',id2,'sha256',hash2));rev:=(r->>'revision')::uuid;
 r:=public.cb08_greeting_rpc('storage_confirm',u,su,jsonb_build_object('id',id2,'revision',rev));if r->>'status' is distinct from 'received' then raise exception 'second reservation %',r;end if;
 r:=public.cb08_greeting_rpc('claim',dj,sd,jsonb_build_object('slot',1,'leaseId',lease,'leaseVerified',false));if r->>'error' is distinct from 'current_live_owner_required' then raise exception 'lease bypass %',r;end if;
 r:=public.cb08_greeting_rpc('claim',dj,sd,jsonb_build_object('slot',1,'leaseId',lease,'leaseVerified',true));claim:=(r->>'claimId')::uuid;if claim is null then raise exception 'claim %',r;end if;
 r:=public.cb08_greeting_rpc('validate_claim',dj,sd,jsonb_build_object('id',id1,'claimId',claim,'leaseId',lease));if r->>'valid' is distinct from 'true' then raise exception 'claim not valid %',r;end if;
 r:=public.cb08_greeting_rpc('clear',dj,sd,jsonb_build_object('slot',1));if r->>'error' is distinct from 'claim_active' then raise exception 'clear claimed %',r;end if;
 r:=public.cb08_greeting_rpc('revoke_listener',other_user,so,jsonb_build_object('id',id1));if r->>'error' is distinct from 'greeting_unavailable' then raise exception 'owner bypass %',r;end if;
 r:=public.cb08_greeting_rpc('revoke_listener',u,su,jsonb_build_object('id',id1));if r->>'status' is distinct from 'revoked' then raise exception 'revoke %',r;end if;rev:=(r->'_release'->0->>'revision')::uuid;
 x:=public.cb08_greeting_rpc('validate_claim',dj,sd,jsonb_build_object('id',id1,'claimId',claim,'leaseId',lease));if x->>'valid' is distinct from 'false' then raise exception 'revocation bypass %',x;end if;
 x:=public.cb08_greeting_rpc('prepare_release',null,null,jsonb_build_object('id',id1,'revision',gen_random_uuid()));if x->>'error' is distinct from 'release_conflict' then raise exception 'release wrong CAS %',x;end if;
 x:=public.cb08_greeting_rpc('prepare_release',null,null,jsonb_build_object('id',id1,'revision',rev));if x->>'key' is distinct from ('cb08-private/greetings/'||id1||'.wav') then raise exception 'release wrong exact key %',x;end if;
 -- No R2 access. Simulate confirmed absence only in this isolated rolled-back fixture.
 r:=public.cb08_greeting_rpc('confirm_release',null,null,jsonb_build_object('id',id1,'revision',x->>'revision'));if r->>'status' is distinct from 'released' then raise exception 'release confirm %',r;end if;
 update cb08_greeting_private.queue q set expires_at=now()-interval '1 second' where q.id=id2;
 r:=public.cb08_greeting_rpc('listener_status',u,su,'{}');if r->>'canSend' is distinct from 'true' then raise exception 'expiry waiting %',r;end if;
 r:=public.cb08_greeting_rpc('reserve_listener',u,su,args||jsonb_build_object('id',id3,'sha256',hash3));rev:=(r->>'revision')::uuid;
 r:=public.cb08_greeting_rpc('storage_uncertain',u,su,jsonb_build_object('id',id3,'revision',rev));if r->>'status' is distinct from 'storage_unconfirmed' then raise exception 'uncertain %',r;end if;
 update cb08_greeting_private.queue set storage_updated_at=now()-interval '3 minutes' where id=id3;select revision into rev from cb08_greeting_private.queue where id=id3;
 r:=public.cb08_greeting_rpc('reconcile_storage',null,null,jsonb_build_object('id',id3,'revision',rev,'objectState','absent'));if r->>'status' is distinct from 'released' then raise exception 'reconcile absent %',r;end if;
 update public.cb_radio_djs x set user_id=alt where x.user_id=dj;
 r:=public.cb08_greeting_rpc('list',dj,sd,'{}');if r->>'error' is distinct from 'dj_required' then raise exception 'revoked role bypass %',r;end if;
 update auth.sessions s set not_after=now()-interval '1 second' where s.id=sa;
 r:=public.cb08_greeting_rpc('list',alt,sa,'{}');if r->>'error' is distinct from 'dj_required' then raise exception 'expired session bypass %',r;end if;
 if has_function_privilege('authenticated','public.cb08_greeting_rpc(text,uuid,uuid,jsonb)','execute') or has_function_privilege('anon','public.cb08_greeting_rpc(text,uuid,uuid,jsonb)','execute') then raise exception 'RPC grants too broad';end if;
 if has_table_privilege('authenticated','cb08_greeting_private.queue','select') or has_table_privilege('anon','cb08_greeting_private.queue','insert') then raise exception 'table grants too broad';end if;
 raise notice 'PASS synthetic transaction: reserve, pending, dedup, role, preview CAS, lease, owner revoke, exact release, expiry, reconcile, revoked role/session, grants; no R2';
end $$;
rollback;

