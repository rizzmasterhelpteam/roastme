CREATE OR REPLACE FUNCTION public.create_ad_intent(p_user uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare intent uuid; n integer;
begin
 perform 1 from public.profiles where id=p_user for update;
 if not found then raise exception 'Account not found'; end if;
 select count(*) into n from public.ad_rewards where user_id=p_user and created_at>now()-interval '1 minute';
 if n>=2 then raise exception 'Please wait before requesting another ad.'; end if;
 insert into public.ad_rewards(user_id,ad_network,amount,verification_status,intent_expires_at) values(p_user,'admob',5,'pending',now()+interval '10 minutes') returning id into intent;
 return intent;
end; $function$;

CREATE OR REPLACE FUNCTION public.grant_verified_ad(p_user uuid, p_intent uuid, p_event text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare reward public.ad_rewards;
begin
 perform public.reset_daily_credits(p_user);
 perform 1 from public.profiles where id=p_user for update;
 if not found then raise exception 'Account not found'; end if;
 select * into reward from public.ad_rewards where id=p_intent and user_id=p_user and ad_network='admob' for update;
 if not found then raise exception 'Unknown intent'; end if;
 if reward.verification_status='verified' and reward.provider_event_id=p_event then return; end if;
 if reward.verification_status<>'pending' or reward.intent_expires_at<now() then raise exception 'Invalid or expired intent'; end if;
 update public.ad_rewards set verification_status='verified',provider_event_id=p_event where id=p_intent;
 update public.profiles set credits_balance=credits_balance+5 where id=p_user;
 insert into public.credit_transactions(user_id,type,amount,reference) values(p_user,'ad_reward',5,'ad:'||p_event);
end; $function$;
