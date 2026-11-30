-- ============================================================
--  Mise à jour : paiement Mobile Money (CinetPay) en plus de Stripe
--  À coller dans Supabase > SQL Editor > New query > Run (une seule fois).
--  Sans effet sur les achats Stripe existants.
-- ============================================================

-- 1. Prix en francs CFA choisi par l'enseignant (facultatif).
--    Vide = conversion automatique du prix en euros (taux fixe 655,957).
alter table public.courses
  add column if not exists price_fcfa integer check (price_fcfa is null or (price_fcfa > 0 and price_fcfa % 5 = 0));

-- 2. Achats : prestataire de paiement, référence de transaction, statuts "en attente" et "échoué"
alter table public.purchases add column if not exists provider text not null default 'stripe';
alter table public.purchases add column if not exists provider_tx text unique;
alter table public.purchases add column if not exists payer_phone text;
alter table public.purchases add column if not exists payment_method text;   -- ex : OM, MOMO, WAVE (renvoyé par CinetPay)
alter table public.purchases add column if not exists updated_at timestamptz not null default now();

alter table public.purchases drop constraint if exists purchases_status_check;
alter table public.purchases add constraint purchases_status_check
  check (status in ('pending', 'paid', 'failed', 'refunded'));
alter table public.purchases drop constraint if exists purchases_provider_check;
alter table public.purchases add constraint purchases_provider_check
  check (provider in ('stripe', 'cinetpay'));

drop trigger if exists purchases_touch on public.purchases;
create trigger purchases_touch before update on public.purchases
  for each row execute function public.touch_updated_at();

-- 3. Inscriptions : nouvelle origine "mobile"
alter table public.enrollments drop constraint if exists enrollments_source_check;
alter table public.enrollments add constraint enrollments_source_check
  check (source in ('stripe', 'mobile', 'free', 'manual'));
